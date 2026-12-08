import { App } from 'aws-cdk-lib';
import { AccountStack } from '../lib/account-stack';
import { EnvironmentStack } from '../lib/environment-stack';
import { GithubOidcStack } from '../lib/github-oidc-stack';

const app = new App();

// The account comes from whoever is deploying, so no account ID is committed.
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-southeast-2' };

// Deployed once by hand. The pipeline never deploys it, so the pipeline's own
// trust policy only changes when a person runs the command.
new GithubOidcStack(app, 'CtsGithubOidc', { env, terminationProtection: true });

new AccountStack(app, 'CtsAccount', { env, terminationProtection: true });
new EnvironmentStack(app, 'CtsDev', { env, stage: 'dev' });
new EnvironmentStack(app, 'CtsProd', { env, stage: 'prod' });
