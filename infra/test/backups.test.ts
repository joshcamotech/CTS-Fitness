import { test } from 'node:test';
import { App, Stack } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { Backups } from '../lib/backups';

const synth = () => {
  const stack = new Stack(new App(), 'T', {
    env: { account: '111111111111', region: 'ap-southeast-2' },
  });
  new Backups(stack, 'Backups', { stage: 'dev', alertEmail: 'alerts@example.com' });
  return Template.fromStack(stack);
};

test('the bucket is private, versioned, uses our key and is kept', () => {
  const template = synth();
  template.hasResource('AWS::S3::Bucket', {
    DeletionPolicy: 'Retain',
    Properties: Match.objectLike({
      VersioningConfiguration: { Status: 'Enabled' },
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
      BucketEncryption: {
        ServerSideEncryptionConfiguration: [
          Match.objectLike({
            ServerSideEncryptionByDefault: Match.objectLike({ SSEAlgorithm: 'aws:kms' }),
          }),
        ],
      },
    }),
  });
  template.hasResource('AWS::KMS::Key', {
    DeletionPolicy: 'Retain',
    Properties: Match.objectLike({ EnableKeyRotation: true }),
  });
});

test('backups are gone within the 35 days the privacy policy promises', () => {
  synth().hasResourceProperties('AWS::S3::Bucket', {
    LifecycleConfiguration: {
      Rules: [
        Match.objectLike({
          ExpirationInDays: 30,
          NoncurrentVersionExpiration: { NoncurrentDays: 1 },
        }),
      ],
    },
  });
});

test('the function cannot read or delete backups', () => {
  const policies = JSON.stringify(synth().findResources('AWS::IAM::Policy'));
  for (const forbidden of ['s3:GetObject', 's3:DeleteObject', 's3:*']) {
    if (policies.includes(forbidden)) throw new Error(`policy grants ${forbidden}`);
  }
});

test('runs nightly', () => {
  synth().hasResourceProperties('AWS::Scheduler::Schedule', {
    ScheduleExpression: 'cron(0 3 * * ? *)',
    ScheduleExpressionTimezone: 'Australia/Sydney',
  });
});

test('alerts by email when there is no success for 26 hours', () => {
  const template = synth();
  template.hasResourceProperties('AWS::CloudWatch::Alarm', {
    Namespace: 'CTS/Backup',
    MetricName: 'Success',
    Period: 3600,
    EvaluationPeriods: 26,
    TreatMissingData: 'breaching',
  });
  template.hasResourceProperties('AWS::SNS::Subscription', { Protocol: 'email' });
});
