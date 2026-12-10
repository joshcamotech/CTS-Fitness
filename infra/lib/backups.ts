import * as path from 'node:path';
import { Duration, RemovalPolicy, Stack, TimeZone } from 'aws-cdk-lib';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as actions from 'aws-cdk-lib/aws-cloudwatch-actions';
import { Platform } from 'aws-cdk-lib/aws-ecr-assets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as scheduler from 'aws-cdk-lib/aws-scheduler';
import * as targets from 'aws-cdk-lib/aws-scheduler-targets';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import { Construct } from 'constructs';
import { Stage } from './stage';

// Compiled to infra/dist/lib, so infra/ is two levels up.
const IMAGE_DIR = path.join(__dirname, '..', '..', 'backup');

// With the extra day for old versions, a copy is gone within 31 days. The
// privacy policy promises 35.
const KEEP_DAYS = 30;

export interface BackupsProps {
  stage: Stage;
  alertEmail: string;
}

/** Nightly pg_dump of the Supabase database into an encrypted bucket. */
export class Backups extends Construct {
  constructor(scope: Construct, id: string, props: BackupsProps) {
    super(scope, id);
    const { stage } = props;
    const stack = Stack.of(this);

    // Dumps hold emails and password hashes, so they get their own key. Both
    // the key and the bucket outlive the stack.
    const key = new kms.Key(this, 'Key', {
      description: `CTS Fitness ${stage} database backups`,
      enableKeyRotation: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const bucket = new s3.Bucket(this, 'Bucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.KMS,
      encryptionKey: key,
      bucketKeyEnabled: true,
      enforceSSL: true,
      versioned: true,
      removalPolicy: RemovalPolicy.RETAIN,
      lifecycleRules: [
        {
          expiration: Duration.days(KEEP_DAYS),
          noncurrentVersionExpiration: Duration.days(1),
          abortIncompleteMultipartUploadAfter: Duration.days(1),
        },
      ],
    });

    // Typed into Parameter Store by hand; see infra/README.md.
    const databaseUrl = `/cts/${stage}/backup/database-url`;
    const caCertificate = `/cts/${stage}/backup/ca-cert`;

    const fn = new lambda.DockerImageFunction(this, 'Function', {
      functionName: `cts-backup-${stage}`,
      description: 'Dumps the database to S3',
      code: lambda.DockerImageCode.fromImageAsset(IMAGE_DIR, { platform: Platform.LINUX_AMD64 }),
      architecture: lambda.Architecture.X86_64,
      memorySize: 512,
      timeout: Duration.minutes(5),
      environment: {
        STAGE: stage,
        BACKUP_BUCKET: bucket.bucketName,
        DATABASE_URL_PARAMETER: databaseUrl,
        CA_CERT_PARAMETER: caCertificate,
      },
      logGroup: new logs.LogGroup(this, 'Logs', {
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });

    // Write only: the function cannot read old backups back.
    bucket.grantPut(fn);
    fn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['ssm:GetParameter'],
        resources: [databaseUrl, caCertificate].map((name) =>
          stack.formatArn({ service: 'ssm', resource: 'parameter', resourceName: name.slice(1) }),
        ),
      }),
    );

    new scheduler.Schedule(this, 'Nightly', {
      description: 'Nightly database backup',
      schedule: scheduler.ScheduleExpression.cron({
        hour: '3',
        minute: '0',
        timeZone: TimeZone.AUSTRALIA_SYDNEY,
      }),
      target: new targets.LambdaInvoke(fn, { retryAttempts: 2 }),
    });

    const topic = new sns.Topic(this, 'Alerts', { enforceSSL: true });
    topic.addSubscription(new subscriptions.EmailSubscription(props.alertEmail));

    // Alarms on the absence of success, so it also catches a schedule that
    // never fires. 26 hours allows for a slow or retried run.
    const alarm = new cloudwatch.Alarm(this, 'NoRecentBackup', {
      alarmDescription: `No successful ${stage} database backup in 26 hours`,
      metric: new cloudwatch.Metric({
        namespace: 'CTS/Backup',
        metricName: 'Success',
        dimensionsMap: { Stage: stage },
        statistic: 'Sum',
        period: Duration.hours(1),
      }),
      evaluationPeriods: 26,
      threshold: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.BREACHING,
    });
    alarm.addAlarmAction(new actions.SnsAction(topic));
    alarm.addOkAction(new actions.SnsAction(topic));
  }
}
