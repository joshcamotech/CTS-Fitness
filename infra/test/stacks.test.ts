import assert from 'node:assert/strict';
import { test } from 'node:test';
import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { AccountStack } from '../lib/account-stack';
import { EnvironmentStack } from '../lib/environment-stack';
import { GithubOidcStack, SUBJECT_PREFIX } from '../lib/github-oidc-stack';

const env = { account: '111111111111', region: 'ap-southeast-2' };

test('each deploy role trusts only its own GitHub environment', () => {
  const template = Template.fromStack(new GithubOidcStack(new App(), 'T', { env }));
  const roles = Object.values(template.findResources('AWS::IAM::Role'));
  assert.equal(roles.length, 2);

  const subjects = roles.map((role) => {
    const [statement, ...others] = role.Properties.AssumeRolePolicyDocument.Statement;
    assert.equal(others.length, 0);
    // StringEquals only: a StringLike wildcard would widen who can deploy.
    assert.deepEqual(Object.keys(statement.Condition), ['StringEquals']);
    assert.equal(
      statement.Condition.StringEquals['token.actions.githubusercontent.com:aud'],
      'sts.amazonaws.com',
    );
    return statement.Condition.StringEquals['token.actions.githubusercontent.com:sub'];
  });

  assert.deepEqual(subjects.sort(), [
    `${SUBJECT_PREFIX}:environment:dev`,
    `${SUBJECT_PREFIX}:environment:prod`,
  ]);
});

test('deploy roles can only assume CDK bootstrap roles', () => {
  const template = Template.fromStack(new GithubOidcStack(new App(), 'T', { env }));
  for (const policy of Object.values(template.findResources('AWS::IAM::Policy'))) {
    for (const statement of policy.Properties.PolicyDocument.Statement) {
      assert.equal(statement.Action, 'sts:AssumeRole');
      assert.doesNotMatch(JSON.stringify(statement.Resource), /\*/);
    }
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
