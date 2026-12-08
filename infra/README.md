# Infrastructure (AWS CDK)

Phase 0 of [AWS_MIGRATION.md](../AWS_MIGRATION.md). Region: `ap-southeast-2`.
This repository is public: never commit account IDs, ARNs, emails or keys.

| Stack | Contents | Deployed by |
|---|---|---|
| `CtsGithubOidc` | GitHub OIDC provider and two deploy roles | You, once |
| `CtsAccount` | US$5 and US$20 budget alerts, CloudTrail | Pipeline (prod) |
| `CtsDev` | Dev resources | Pipeline (on merge) |
| `CtsProd` | Prod resources | Pipeline (after approval) |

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

### 1. Account

1. Create the AWS account for CamoTech and choose the **Paid plan**.
2. Turn on MFA for the root user. Do not create root access keys.
3. As root, enable **IAM access to billing information** (Account settings).
4. In `ap-southeast-2`, enable **IAM Identity Center**. Create a user for
   yourself with MFA and assign it the `AdministratorAccess` permission set.
5. Sign out of root and use the Identity Center user from now on.

### 2. Connect this machine

Creates temporary credentials; no access keys are stored. Name the profile
`cts`.

```powershell
aws configure sso --profile cts
```

### 3. Bootstrap, then create the pipeline roles

Run from `infra/`, after merging, on an up-to-date `main`.

```powershell
npx cdk bootstrap --profile cts
```

```powershell
npx cdk deploy CtsGithubOidc --profile cts
```

The second command prints two role ARNs.

### 4. GitHub settings

Under **Settings → Environments**, create `dev` and `prod`. For **both**, set
*Deployment branches* to `main` only. This matters: without it, a workflow on
any branch could take the AWS role. For `prod`, also add yourself as a
**required reviewer**.

| Where | Name | Value |
|---|---|---|
| `dev` secret | `AWS_DEPLOY_ROLE_ARN` | the dev role ARN |
| `prod` secret | `AWS_DEPLOY_ROLE_ARN` | the prod role ARN |
| `prod` secret | `ALERT_EMAIL` | where budget alerts go |
| Repository variable | `AWS_DEPLOY_ENABLED` | `true` (set this last) |

### 5. First deploy

**Actions → Infrastructure deploy → Run workflow**, then approve `prod`.

### 6. Verify

- Billing → Budgets shows both budgets.
- CloudTrail shows the trail as logging.
- Billing → Cost Anomaly Detection has a monitor with your email subscribed.
  This is set by hand: AWS may already have created the one monitor allowed for
  services.
- IAM shows no users and no access keys.

## Known limits

- **dev and prod share one account.** Both roles can assume the same CDK
  bootstrap roles, so they are not a security boundary between environments.
  The real controls are review before merge, the `main`-only rule and the
  `prod` approval. Separate accounts would fix this; revisit before prod holds
  user data (phase 1 backups).
- CloudFormation deploys with `AdministratorAccess`, the CDK default. Narrow it
  once the set of services is settled.
- Required reviewers are not available on private repositories on GitHub's free
  plan. Keep the repository public, or replace the `prod` gate first.
