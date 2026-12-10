# Infrastructure (AWS CDK)

Phases 0 and 1 of [AWS_MIGRATION.md](../AWS_MIGRATION.md): foundations, the
website and database backups. Region: `ap-southeast-2`.
This repository is public: never commit account IDs, ARNs, emails or keys.

## Accounts

| AWS account | Holds | Who deploys |
|---|---|---|
| Management | Organization, billing, sign-in. No app resources | You, by hand |
| Dev (CLI profile `cts-dev`) | Dev stacks | Pipeline, on merge |
| Prod (CLI profile `cts-prod`) | Prod stacks | Pipeline, after approval |

Each of dev and prod gets these stacks. Every command needs `-c stage=dev` or
`-c stage=prod` with credentials for that account.

| Stack | Contents |
|---|---|
| `CtsGithubOidc` | GitHub OIDC provider and one deploy role (you, once) |
| `CtsAccount` | US$5 and US$20 budget alerts, CloudTrail |
| `CtsDev` / `CtsProd` | The website and database backups |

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

**Done for this project on 2026-12-09.** Kept for rebuilding, or for adding an
account. Type passwords, card details and codes only into AWS and GitHub, never
into a chat or a file.

### 1. Management account and organization

Skip this if the organization already exists, as it did here.

1. Create the AWS account, turn on MFA for the root user and create no root
   access keys.
2. Create an **AWS Organization**. This moves a Free plan account to the Paid
   plan and ends its Free Tier credits.
3. Set up a sign-in for yourself with MFA, and stop using root.

### 2. Dev and prod accounts

1. In **AWS Organizations**, create an organizational unit for this app.
2. **Add an AWS account** twice, for dev and prod, and move both into the unit.
3. Give your sign-in administrator access to both. Do not set root passwords on
   them.

### 3. Check the organization's policies

Organization policies override anything these stacks ask for. Before
bootstrapping, read the service and resource control policies the new accounts
inherit. In this organization:

- `ap-southeast-2` is the only region open for general use.
- `us-east-1` allows some global services, including ACM and IAM, but **not
  CloudFormation or S3 bucket creation**. CDK cannot bootstrap or deploy there.
- A resource policy denies several services to AWS identities from outside the
  organization. GitHub's OIDC sign-in is not affected.

### 4. Connect this machine

Open a console session for the account, then run `aws login` and pick that
session. It stores temporary credentials, not access keys. Enter
`ap-southeast-2` if asked for a region.

```powershell
aws login --profile cts-dev
```

```powershell
aws login --profile cts-prod
```

If it offers to configure AWS skills or the AWS MCP Server for coding agents,
answer `n`. This setup needs neither, and it would give agents on this machine
a route to your AWS sign-ins.

Confirm each profile points at the account you expect:

```powershell
aws sts get-caller-identity --profile cts-dev
```

```powershell
aws sts get-caller-identity --profile cts-prod
```

### 5. Bootstrap, then create the pipeline roles

Run from `infra/`, on an up-to-date `main`, after `npm ci`. Running from
anywhere else fails with "Specify an environment name". Check that the stage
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

### 6. GitHub settings

Under **Settings → Environments**, create `dev` and `prod`. For **both**, set
*Deployment branches* to `main` only. This matters: without it, a workflow on
any branch could take the AWS role. For `prod`, also add yourself as a
**required reviewer**.

| Where | Name | Value |
|---|---|---|
| `dev` secret | `AWS_DEPLOY_ROLE_ARN` | the dev role ARN |
| `dev` secret | `ALERT_EMAIL` | where budget and backup alerts go |
| `prod` secret | `AWS_DEPLOY_ROLE_ARN` | the prod role ARN |
| `prod` secret | `ALERT_EMAIL` | where budget and backup alerts go |
| `prod` secret | `WEBSITE_CERT_ARN` | the website certificate; see [Website](#website) |
| Repository variable | `AWS_DEPLOY_ENABLED` | `true` (set this last) |

### 7. First deploy

**Actions → Infrastructure deploy → Run workflow**, then approve `prod`.

### 8. Verify

- In dev and prod: Budgets shows both budgets, and CloudTrail shows
  the trail as logging.
- In the management account, by hand: add a US$20 monthly budget and check Cost
  Anomaly Detection has a monitor with your email subscribed. These cover all
  three accounts.
- No account has IAM users or access keys.

## Website

The pages in `docs/` are served from a private S3 bucket through CloudFront.
Merging a change to `docs/` deploys it to dev, then to prod after approval.
The real domain moved from GitHub Pages to AWS on 2026-12-10.

### Moving the domain to AWS

Done for this project. The steps are kept for rebuilding it. Do them in order;
nothing visible changes until step 6.

1. **Check dev.** The deploy log prints a `CloudFrontDomain` ending in
   `cloudfront.net`. Open `/`, `/privacy.html`, `/terms.html` and
   `/confirmed.html` there.
2. **Let Amazon issue certificates for the domain.** While `ctsfitness` is a
   CNAME to GitHub Pages, it inherits GitHub's CAA records, which do not list
   Amazon, and the certificate fails with a CAA error. In Cloudflare, edit that
   record into an **A** record and add three more, all **DNS only**:
   `185.199.108.153`, `185.199.109.153`, `185.199.110.153`,
   `185.199.111.153`. The site stays on GitHub Pages. Wait five minutes.
3. **Certificate.** In the prod account's console, switch the region to
   **US East (N. Virginia)**. In Certificate Manager, request a public
   certificate for `ctsfitness.camotechsolutions.com.au` with DNS validation.
   Add the CNAME record it shows to Cloudflare as **DNS only**. Wait for
   *Issued*, and leave that record in place so renewal keeps working. A failed
   certificate cannot be retried: delete it and request another.
4. **Secret.** Add the certificate ARN as `WEBSITE_CERT_ARN` in the GitHub
   `prod` environment.
5. **Deploy prod** (Actions → Infrastructure deploy), then test the domain
   against CloudFront before touching DNS, using the prod `CloudFrontDomain`:

   ```powershell
   curl.exe -I --connect-to "ctsfitness.camotechsolutions.com.au:443:YOUR_ID.cloudfront.net:443" https://ctsfitness.camotechsolutions.com.au/privacy.html
   ```

   Expect `200` and a `strict-transport-security` header.
6. **Switch DNS.** In Cloudflare, delete three of the `ctsfitness` A records,
   then edit the last one into a **CNAME** to the prod `cloudfront.net` name.
   Keep it **DNS only**.
7. **Verify** all four pages on the real domain. Your computer may use the old
   address for a few minutes.

**Rollback:** edit the CNAME back into an A record for `185.199.108.153`, DNS
only. Leave GitHub Pages enabled until 2026-12-24.

## Known limits

- CloudFormation deploys with `AdministratorAccess`, the CDK default, within
  each account. Narrow it once the set of services is settled.
- The management account is secured and monitored by hand. The pipeline has no
  access to it, and there are no service control policies yet.
- There is no preview of prod changes before approval, because the dev role
  cannot read prod. Review the infrastructure diff in the pull request.
- Required reviewers are not available on private repositories on GitHub's free
  plan. Keep the repository public, or replace the `prod` gate first.

## Backups

Every night at 3am Sydney time, `cts-backup-<stage>` runs `pg_dump` on the
`public` and `auth` schemas and writes the file to a private bucket encrypted
with its own KMS key. Files are deleted after 30 days. If no backup succeeds
for 26 hours, you get an email.

Backups have been running in dev and prod since 2026-12-10. **A restore has
never been tested.** The steps are under [Restoring](#restoring).

### Switching them on

Do dev first, against a separate Supabase project that holds no real data. Then
repeat for prod. Everything in AWS is in the Sydney region.

1. **Dev only:** create a second Supabase project, for example
   `cts-fitness-dev`. Any region will do.
2. **Confirm the alert email.** After the first deploy, AWS emails a
   subscription link to the `ALERT_EMAIL` address. Click it, or alarms go
   nowhere. An alarm email before step 6 is expected.
3. **Create a database user for backups.** In the Supabase SQL editor, with a
   long password of letters and numbers only:

   ```sql
   create role cts_backup with login bypassrls password 'CHOOSE_A_PASSWORD';
   grant pg_read_all_data to cts_backup;
   ```

   If Supabase refuses either line, use the `postgres` user and its password
   instead. That user can change data, not only read it, so note which one you
   used.
4. **Get the connection string.** In Supabase, click **Connect** and copy the
   **Session pooler** string. Replace the user's `postgres` prefix with
   `cts_backup` (keep the `.projectref` after it) and fill in the password.
5. **Store two values** in AWS Systems Manager → Parameter Store:

   | Name | Type | Value |
   |---|---|---|
   | `/cts/<stage>/backup/database-url` | **SecureString** | The connection string |
   | `/cts/<stage>/backup/ca-cert` | String | The whole certificate file from Supabase → Database settings → SSL configuration |

   Never paste either into a file, a chat or GitHub.
6. **Run it once.** In Lambda, open `cts-backup-<stage>` → **Test**, with the
   event `{}`. A success returns the file's name and size. A failure shows the
   reason there and in the function's logs.
7. **Check the file** is in the backup bucket under `database/`.

The alarm clears itself within about an hour of a successful run.

### Restoring

**These steps have never been run.** Expect to fix something along the way. They
rebuild the database in a **new** Supabase project, so the damaged one is left
untouched. Never restore real data into dev.

1. **Install the PostgreSQL 17 tools:**

   ```powershell
   winget install PostgreSQL.PostgreSQL.17
   ```

2. **Download the backup.** In the prod account, open S3 → the bucket with
   `backups` in its name → `database/`, and pick the newest file from before the
   problem. Files are only kept for 30 days. It holds emails and password
   hashes: keep it off shared drives.
3. **Create a new Supabase project.** On the free plan you may need to pause dev
   first. Download its certificate (Database settings → SSL configuration) into
   the same folder as the backup, named `ca.crt`.
4. In the new project's SQL editor:

   ```sql
   create extension if not exists pg_trgm with schema extensions;
   ```

5. **Restore**, in PowerShell from that folder. Take the host and project ID
   from the new project's **Session pooler** string. Each command asks for the
   new database password. Users go first because everything else refers to them.

   ```powershell
   $restore = "C:\Program Files\PostgreSQL\17\bin\pg_restore.exe"
   $db = "host=POOLER_HOST port=5432 user=postgres.PROJECT_ID dbname=postgres sslmode=verify-full sslrootcert=ca.crt"
   & $restore -d $db -W --no-owner --data-only --schema=auth --table=users BACKUP.dump
   & $restore -d $db -W --no-owner --data-only --schema=auth --table=identities BACKUP.dump
   & $restore -d $db -W --no-owner --schema=public BACKUP.dump
   ```

   The last command will probably report that schema `public` already exists,
   or that it may not change default privileges. Those are harmless. Read any
   other error.
6. **Recreate the sign-up trigger**, which lives outside the restored schema:

   ```sql
   create trigger trg_create_profile
   after insert on auth.users
   for each row execute function public.handle_new_user();
   ```

7. **Check the data:**

   ```sql
   select
     (select count(*) from auth.users) as users,
     (select count(*) from public.profiles) as profiles,
     (select count(*) from public.exercises) as exercises,
     (select count(*) from public.exercise_sets) as sets;
   ```

   `users` and `profiles` should match, and none should be zero.
8. **Remove deleted accounts.** Anyone who deleted their account after the
   backup was made is back. Delete them again before reopening the app; the
   privacy policy promises deletion.
9. **Point the app at the new project:**
   - Deploy the `generate-workout` function and set its `GEMINI_API_KEY` and
     `GEMINI_MODEL` secrets.
   - Copy the sign-in settings: email sender, email templates and redirect URLs.
   - Update `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in
     the GitHub variables and the EAS `production` environment, then publish an
     update. Everyone has to sign in again, with the same password.
10. **Resume backups:** repeat [Switching them on](#switching-them-on) from step
    3 for the new project.
11. **Delete the downloaded file.**

