# Infrastructure (AWS CDK)

Phase 0 of [AWS_MIGRATION.md](../AWS_MIGRATION.md). Region: `ap-southeast-2`.
This repository is public: never commit account IDs, ARNs, emails or keys.

## Accounts

| AWS account | Holds | Who deploys |
|---|---|---|
| Management | Organization, billing, sign-in. No app resources | You, by hand |
| `cts-dev` | Dev stacks | Pipeline, on merge |
| `cts-prod` | Prod stacks | Pipeline, after approval |

Each of dev and prod gets these stacks. Every command needs `-c stage=dev` or
`-c stage=prod` with credentials for that account.

| Stack | Contents |
|---|---|
| `CtsGithubOidc` | GitHub OIDC provider and one deploy role (you, once) |
| `CtsAccount` | US$5 and US$20 budget alerts, CloudTrail |
| `CtsDev` / `CtsProd` | App resources |

## Check locally (no AWS account needed)

```powershell
npm ci
```

```powershell
npm run lint
```

```powershell
npm test
```

```powershell
npm run synth
```

## One-off setup

Do these in order. Type passwords, card details and codes only into AWS and
GitHub, never into a chat or a file.

**Free credits:** creating an Organization moves a Free plan account to the
Paid plan and ends its Free Tier credits. That is accepted here: at the
expected spend the credits are worth little next to real isolation.

### 1. Management account

1. Create the AWS account for CamoTech.
2. Turn on MFA for the root user. Do not create root access keys.
3. As root, enable **IAM access to billing information** (Account settings).
4. Create an **AWS Organization**.
5. In `ap-southeast-2`, enable **IAM Identity Center** for the organization.
   Create a user for yourself with MFA.

### 2. Dev and prod accounts

1. **Organizations → Add an AWS account**: create `cts-dev` and `cts-prod`.
   Each needs its own email address.
2. In Identity Center, give your user the `AdministratorAccess` permission set
   on all three accounts.
3. Do not set root passwords on the two new accounts.
4. Sign out of root and use the Identity Center user from now on.

### 3. Connect this machine

Creates temporary credentials; no access keys are stored. Name the profiles
`cts-dev` and `cts-prod`, choosing the matching account each time.

```powershell
aws configure sso --profile cts-dev
```

```powershell
aws configure sso --profile cts-prod
```

### 4. Bootstrap, then create the pipeline roles

Run from `infra/`, after merging, on an up-to-date `main`. Check that the stage
and profile match on every line.

```powershell
npx cdk bootstrap -c stage=dev --profile cts-dev
```

```powershell
npx cdk deploy CtsGithubOidc -c stage=dev --profile cts-dev
```

```powershell
npx cdk bootstrap -c stage=prod --profile cts-prod
```

```powershell
npx cdk deploy CtsGithubOidc -c stage=prod --profile cts-prod
```

Each deploy prints that account's role ARN.

### 5. GitHub settings

Under **Settings → Environments**, create `dev` and `prod`. For **both**, set
*Deployment branches* to `main` only. This matters: without it, a workflow on
any branch could take the AWS role. For `prod`, also add yourself as a
**required reviewer**.

| Where | Name | Value |
|---|---|---|
| `dev` secret | `AWS_DEPLOY_ROLE_ARN` | the dev role ARN |
| `dev` secret | `ALERT_EMAIL` | where budget alerts go |
| `prod` secret | `AWS_DEPLOY_ROLE_ARN` | the prod role ARN |
| `prod` secret | `ALERT_EMAIL` | where budget alerts go |
| Repository variable | `AWS_DEPLOY_ENABLED` | `true` (set this last) |

### 6. First deploy

**Actions → Infrastructure deploy → Run workflow**, then approve `prod`.

### 7. Verify

- In `cts-dev` and `cts-prod`: Budgets shows both budgets, and CloudTrail shows
  the trail as logging.
- In the management account, by hand: add a US$20 monthly budget and check Cost
  Anomaly Detection has a monitor with your email subscribed. These cover all
  three accounts.
- No account has IAM users or access keys.

## Known limits

- CloudFormation deploys with `AdministratorAccess`, the CDK default, within
  each account. Narrow it once the set of services is settled.
- The management account is secured and monitored by hand. The pipeline has no
  access to it, and there are no service control policies yet.
- There is no preview of prod changes before approval, because the dev role
  cannot read prod. Review the infrastructure diff in the pull request.
- Required reviewers are not available on private repositories on GitHub's free
  plan. Keep the repository public, or replace the `prod` gate first.
