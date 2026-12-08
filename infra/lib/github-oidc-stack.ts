import { CfnOutput, Stack, StackProps } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';

// This repository uses GitHub's immutable subject claims, which carry the
// numeric owner and repository IDs. The older "repo:owner/name" form would not
// match. Check with:
//   gh api repos/joshcamotech/CTS-Fitness/actions/oidc/customization/sub
export const SUBJECT_PREFIX = 'repo:joshcamotech@293818040/CTS-Fitness@1249054758';

const GITHUB_HOST = 'token.actions.githubusercontent.com';
// Default qualifier used by `cdk bootstrap`.
const CDK_QUALIFIER = 'hnb659fds';

export class GithubOidcStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const provider = new iam.CfnOIDCProvider(this, 'GithubProvider', {
      url: `https://${GITHUB_HOST}`,
      clientIdList: ['sts.amazonaws.com'],
    });

    for (const stage of ['dev', 'prod']) {
      const role = new iam.Role(this, `DeployRole-${stage}`, {
        roleName: `cts-github-deploy-${stage}`,
        assumedBy: new iam.WebIdentityPrincipal(provider.attrArn, {
          StringEquals: {
            [`${GITHUB_HOST}:aud`]: 'sts.amazonaws.com',
            [`${GITHUB_HOST}:sub`]: `${SUBJECT_PREFIX}:environment:${stage}`,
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

      new CfnOutput(this, `DeployRoleArn${stage}`, { value: role.roleArn });
    }
  }
}
