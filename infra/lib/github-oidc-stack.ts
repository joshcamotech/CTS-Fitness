import { CfnOutput, Stack, StackProps } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';
import { Stage } from './stage';

// This repository uses GitHub's immutable subject claims, which carry the
// numeric owner and repository IDs. The older "repo:owner/name" form would not
// match. Check with:
//   gh api repos/joshcamotech/CTS-Fitness/actions/oidc/customization/sub
export const SUBJECT_PREFIX = 'repo:joshcamotech@293818040/CTS-Fitness@1249054758';

const GITHUB_HOST = 'token.actions.githubusercontent.com';
// Default qualifier used by `cdk bootstrap`.
const CDK_QUALIFIER = 'hnb659fds';

export interface GithubOidcStackProps extends StackProps {
  stage: Stage;
}

/**
 * Lets GitHub Actions deploy into this account, and only from the GitHub
 * environment of the same name. The account boundary is what keeps the dev
 * role away from prod.
 */
export class GithubOidcStack extends Stack {
  constructor(scope: Construct, id: string, props: GithubOidcStackProps) {
    super(scope, id, props);

    const provider = new iam.CfnOIDCProvider(this, 'GithubProvider', {
      url: `https://${GITHUB_HOST}`,
      clientIdList: ['sts.amazonaws.com'],
    });

    const role = new iam.Role(this, 'DeployRole', {
      roleName: `cts-github-deploy-${props.stage}`,
      assumedBy: new iam.WebIdentityPrincipal(provider.attrArn, {
        StringEquals: {
          [`${GITHUB_HOST}:aud`]: 'sts.amazonaws.com',
          [`${GITHUB_HOST}:sub`]: `${SUBJECT_PREFIX}:environment:${props.stage}`,
        },
      }),
    });

    // The role can do nothing except hand over to the CDK bootstrap roles.
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['sts:AssumeRole'],
        resources: ['deploy', 'file-publishing', 'image-publishing', 'lookup'].map(
          (purpose) =>
            `arn:${this.partition}:iam::${this.account}:role/` +
            `cdk-${CDK_QUALIFIER}-${purpose}-role-${this.account}-${this.region}`,
        ),
      }),
    );

    new CfnOutput(this, 'DeployRoleArn', { value: role.roleArn });
  }
}
