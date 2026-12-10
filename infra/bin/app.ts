import { App } from 'aws-cdk-lib';
import { AccountStack } from '../lib/account-stack';
import { EnvironmentStack } from '../lib/environment-stack';
import { GithubOidcStack } from '../lib/github-oidc-stack';
import { parseStage } from '../lib/stage';

const app = new App();

// dev and prod are separate AWS accounts. One run targets one of them, chosen
// with `-c stage=dev|prod` plus credentials for that account.
const stage = parseStage(app.node.tryGetContext('stage'));

// The account comes from whoever is deploying, so no account ID is committed.
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-southeast-2' };

// Deployed once by hand in each account. The pipeline never deploys it, so the
// pipeline's own trust policy only changes when a person runs the command.
new GithubOidcStack(app, 'CtsGithubOidc', { env, stage, terminationProtection: true });

new AccountStack(app, 'CtsAccount', { env, terminationProtection: true });
// Only prod gets the real domain. An empty value means no certificate yet.
const websiteCertificateArn =
  stage === 'prod' ? app.node.tryGetContext('websiteCertificateArn') || undefined : undefined;

new EnvironmentStack(app, stage === 'dev' ? 'CtsDev' : 'CtsProd', {
  env,
  stage,
  websiteCertificateArn,
});
