import assert from 'node:assert/strict';
import { test } from 'node:test';
import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { AccountStack } from '../lib/account-stack';
import { EnvironmentStack } from '../lib/environment-stack';
import { GithubOidcStack, SUBJECT_PREFIX } from '../lib/github-oidc-stack';
import { parseStage, Stage } from '../lib/stage';

const env = { account: '111111111111', region: 'ap-southeast-2' };

const oidcTemplate = (stage: Stage) =>
  Template.fromStack(new GithubOidcStack(new App(), 'T', { env, stage }));

test('each account has one deploy role, trusting only its own GitHub environment', () => {
  for (const stage of ['dev', 'prod'] as const) {
    const roles = Object.values(oidcTemplate(stage).findResources('AWS::IAM::Role'));
    assert.equal(roles.length, 1);

    const [statement, ...others] = roles[0].Properties.AssumeRolePolicyDocument.Statement;
    assert.equal(others.length, 0);
    // StringEquals only: a StringLike wildcard would widen who can deploy.
    assert.deepEqual(statement.Condition, {
      StringEquals: {
        'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
        'token.actions.githubusercontent.com:sub': `${SUBJECT_PREFIX}:environment:${stage}`,
      },
    });
  }
});

test('deploy roles can only assume CDK bootstrap roles in their own account', () => {
  const policies = Object.values(oidcTemplate('dev').findResources('AWS::IAM::Policy'));
  assert.equal(policies.length, 1);
  for (const statement of policies[0].Properties.PolicyDocument.Statement) {
    assert.equal(statement.Action, 'sts:AssumeRole');
    const resources = JSON.stringify(statement.Resource);
    assert.doesNotMatch(resources, /\*/);
    assert.match(resources, new RegExp(env.account));
  }
});

test('the stage must be named explicitly', () => {
  assert.equal(parseStage('dev'), 'dev');
  assert.equal(parseStage('prod'), 'prod');
  for (const bad of [undefined, '', 'production']) {
    assert.throws(() => parseStage(bad), /stage/);
  }
});

test('account guardrails: budgets, private audit bucket, multi-region trail', () => {
  const template = Template.fromStack(new AccountStack(new App(), 'T', { env }));
  template.resourceCountIs('AWS::Budgets::Budget', 2);
  template.allResourcesProperties('AWS::Budgets::Budget', {
    Budget: Match.objectLike({ CostTypes: { IncludeCredit: false, IncludeRefund: false } }),
  });
  template.hasResourceProperties('AWS::S3::Bucket', {
    PublicAccessBlockConfiguration: {
      BlockPublicAcls: true,
      BlockPublicPolicy: true,
      IgnorePublicAcls: true,
      RestrictPublicBuckets: true,
    },
  });
  template.hasResourceProperties('AWS::CloudTrail::Trail', {
    IsMultiRegionTrail: true,
    EnableLogFileValidation: true,
  });
});

test('each stage writes its own parameter', () => {
  for (const stage of ['dev', 'prod'] as const) {
    const stack = new EnvironmentStack(new App(), 'T', { env, stage });
    Template.fromStack(stack).hasResourceProperties('AWS::SSM::Parameter', {
      Name: `/cts/${stage}/stage`,
    });
  }
});
