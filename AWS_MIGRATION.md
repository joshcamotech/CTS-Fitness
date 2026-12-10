# AWS migration plan (hybrid: AWS + Supabase database)

**Status: phases 0 and 1 are complete (2026-12-10). Phases 2–4 are not
built.**

This repository is public. Never add account IDs, ARNs, secrets or user details
to this file.

## Start here (next: phase 2)

**Running on AWS now,** in separate dev and prod accounts, deployed by merging
to `main`:

- The website, on S3 and CloudFront, at the real domain.
- Nightly database backups, with an email alarm. Restore is untested.

Setup, operation and restore steps are in `infra/README.md`.

**Before building phase 2:**

1. The dev Supabase project has no app tables; it was created to test backups.
   Run `supabase/schema.sql`, then `supabase/migrations/` in order, in its SQL
   editor. This has not been tried on this project.
2. In each AWS account, check which Bedrock models can be invoked from Sydney.
3. Read the phase 2 section below, and agree a plan before writing code.

Remember that any merge touching `mobile/` publishes an OTA update to users.

**Loose ends from phase 1:**

- After 2026-12-24, GitHub Pages can be turned off. Keep the repository public.
- Not confirmed: that budgets and CloudTrail show correctly in dev and prod, and
  that the management account has its own budget and anomaly alert
  (`infra/README.md`, step 8).

## Goal and constraints

- Move as much as sensible to AWS, for hands-on experience that can be shown.
- **Postgres stays on Supabase.** No database cold start, no ~US$70/month
  always-on Aurora.
- 12 users today; the design must scale without a rewrite.
- The app is live on the App Store (1.2.0), so every phase needs a rollback.

## Impact on users

The app should stay usable through phases 0–3. Phase 4 is the only planned
disruption.

| Phase | What users notice | Main risk |
|---|---|---|
| 0 | Nothing | None to the app |
| 1 | Nothing | Legal and support pages go offline if the DNS switch is wrong |
| 2 | New AI disclosure wording; suggestions may differ | A bad OTA update reaches everyone |
| 3 | Nothing | Very low |
| 4 | Signed out; one password reset | Some users cannot sign in or see an empty history |

## Target architecture

| Concern | Today | Target |
|---|---|---|
| Database, row-level security, SQL functions, data API | Supabase | **Unchanged** |
| AI workout generator | Edge Function + Gemini | API Gateway (HTTP API) + Lambda + Bedrock |
| Sign-in | Supabase Auth | Cognito user pool, trusted by Supabase as third-party auth |
| Account email | Resend | SES |
| Legal and support pages | GitHub Pages | Private S3 bucket + CloudFront + ACM |
| Database backups | None (Free plan) | EventBridge Scheduler + Lambda + S3 |
| Content report alerts | None | API Gateway + Lambda + SNS |
| Secrets | Supabase / GitHub | SSM Parameter Store (SecureString) |
| Infrastructure | Dashboards | AWS CDK (TypeScript), deployed by GitHub Actions |

Stays where it is: EAS Build and Update, App Store Connect, GitHub, Cloudflare
DNS.

**Region:** `ap-southeast-2` (Sydney). Organization policy limits other
regions. The CloudFront certificate must be in `us-east-1`, where ACM is
allowed but CloudFormation is not, so it is created by hand.

## Ground rules for every phase

- One CDK app in `infra/`. `dev` and `prod` are **separate AWS accounts** in an
  AWS Organization, so the dev deploy role cannot touch prod. A management
  account holds billing and sign-in only. `dev` uses a second Supabase project,
  never production data.
- GitHub Actions authenticates with OIDC. No long-lived AWS keys anywhere. The
  trust policy is limited to this repository and a named GitHub environment.
- Because the repository is public, pull requests from forks get no AWS role.
- Merging to `main` deploys `dev`. `prod` needs a manual approval.
- One least-privilege IAM role per Lambda.
- Log retention 30 days. Never log tokens, emails or prompt text.
- No service-role key in AWS unless a phase says so. None currently does.

## Phase 0: Foundations (deployed 2026-12-09)

1. Add the `dev` and `prod` accounts to the existing CamoTech Organization, in
   their own organizational unit. Sign in to the CLI with `aws login`.
2. Budget alerts at US$5 and US$20 in each account, and Cost Anomaly Detection.
3. CloudTrail trail to a locked-down bucket in each account.
4. In each of `dev` and `prod`, run `cdk bootstrap` and create the GitHub OIDC
   provider and deploy role. This is manual; everything after it goes through
   the pipeline. Steps are in `infra/README.md`.
5. Add `infra/` lint, typecheck, tests and `cdk synth` to `checks.yml`.

**Done when:** a merge deploys an empty `dev` stack with no stored credentials.

## Phase 1: Website and backups

### Website (live 2026-12-10)

1. Create a private bucket and a CloudFront distribution with origin access
   control, HTTPS only, security headers, and `index.html` as the root object.
2. Publish `docs/` from the stack (without `CNAME` and `.nojekyll`) and
   invalidate the cache. Add `docs/**` to the paths that trigger
   `infra-deploy.yml`.
3. `dev` uses the CloudFront domain only. For `prod`, switch the ACM console to
   `us-east-1`, request the certificate and add its validation record in
   Cloudflare. CDK cannot deploy there. Pass the certificate ARN to the stack
   from a GitHub environment secret; it contains the account ID, so never
   commit it.
4. Add the custom domain to the `prod` distribution, verify on the CloudFront
   domain, then repoint the Cloudflare CNAME (**DNS only**, not proxied).

All four URLs must keep their paths, because the installed app and the App
Store listing use them: `/`, `/privacy.html`, `/terms.html`,
`/confirmed.html`.

**Rollback:** point DNS back to GitHub Pages with an A record; steps are in
`infra/README.md`. Leave Pages enabled until 2026-12-24. Keep the repository
public: the `prod` approval gate needs it on GitHub's free plan.

### Backups (live 2026-12-10)

Build and test in `dev` against the second Supabase project first.

1. Nightly EventBridge schedule runs a container Lambda that runs `pg_dump`,
   covering the app's data and the Supabase Auth users.
2. Connect through Supabase's **session pooler** (the direct host is IPv6
   only on the Free plan), with TLS verification on.
3. Prefer a dedicated backup role. `pg_dump` needs to bypass row-level
   security, so confirm Supabase allows that for a custom role; if not, store
   the `postgres` password and record that tradeoff. Either way it is a
   SecureString typed into Parameter Store by hand.
4. Bucket: versioned, public access blocked, encrypted with a **customer
   managed KMS key** (about US$1 a month), because dumps hold emails and
   password hashes.
5. Expire backups after 30 days and old versions 1 day later, inside the 35
   days the privacy policy promises.
6. Alarm by email if no backup succeeds within 26 hours.

**Privacy:** the policy must disclose AWS and the 35-day window **before**
backups are switched on.

**Restore not tested.** Backups run in both environments, but none has been
restored. Josh accepted that risk on 2026-12-10, given the size of the project.
The untested steps, including what to do about accounts deleted since the
backup, are in `infra/README.md`. Revisit before phase 4, whose cutover relies
on a verified backup.

## Phase 2: AI generator on Bedrock

1. `POST /generate-workout` on an HTTP API, with throttling.
2. Port the Edge Function to a Node.js Lambda. Keep the daily cap, the input
   limits and the server-side validation of model output.
3. The Lambda calls Supabase with the **caller's** token, so row-level security
   still applies. It keeps verifying the token with `auth.getUser()` until
   phase 4.
4. Call Bedrock. Compare Nova Lite and Claude Haiku on 20 realistic test
   prompts (users' prompts are not stored). Check
   where each model's inference runs from Sydney, because a cross-region
   profile may process data outside Australia. Organization policy does not
   stop this: it allows Bedrock model calls in any region.
5. Add `EXPO_PUBLIC_AWS_API_URL` in all of these **before** any app code uses
   it: the GitHub variables, the EAS `production` environment, and the `env`
   block of both `eas-update.yml` and `ios-release.yml`. The workflows pass
   each variable explicitly, so setting it in GitHub alone does nothing.
6. Switch the call in `services/api.ts`. If the variable is missing, disable
   the AI generator with a message. Do **not** add it to the startup check in
   `config/index.ts`, which throws and would crash the whole app.
7. Before merging, run the branch on a real phone and generate a workout.
8. Update the disclosure in `AiWorkoutScreen.tsx`, the privacy policy, the
   terms and the App Store privacy answers. All of them name Google today.

**Rollback:** republish the previous OTA update. Keep the Edge Function
deployed, and Google listed in the privacy policy, until the rollback window
closes.

## Phase 3: Report alerts and monitoring

1. A Supabase database webhook on insert into `content_reports` calls an HTTP
   API route with a shared secret header (held in Parameter Store).
2. The Lambda checks the secret and publishes to SNS, which emails you. Send
   only the report ID and reason, not the reported content or user details.
3. CloudWatch dashboard and alarms: Lambda errors, API 5xx, Bedrock spend.
4. Scheduled health check against the Supabase API.

## Review checkpoint: Cognito (after phase 3)

**Stop here. Do not start any phase 4 work until Josh has weighed the pros and
cons and decided to go ahead.** Cognito stays in the plan until then.

| For | Against |
|---|---|
| Strongest resume item: identity design and a live user migration | Highest risk: a mistake can lock users out or expose data |
| Sign-in managed as code alongside the other AWS pieces | Users get nothing new, and each must reset their password |
| | Rewrites every auth screen and several database references |
| | Adds a second system to the login path |

Bring to the review: actual AWS bills from phases 0–3, the current user count
(migration gets harder as it grows), and any Cognito or Supabase changes since
this was drafted. If the answer is no, SES can still replace Resend as
Supabase's mail server.

## Phase 4: SES and Cognito

The risky phase. Each step ships and is verified on its own.

### 4a. SES

Verify the domain (DKIM, SPF, DMARC in Cloudflare) and request production
access early, since a new account can only send to verified addresses. Cognito
then sends through SES.

### 4b. App refactor, no behaviour change

Move every `supabase.auth.*` call behind one module, for example
`services/auth.ts`. With third-party auth, `supabase-js` takes an `accessToken`
callback and its `auth` namespace stops working, so no call can be left behind.

### 4c. Database preparation, still on Supabase Auth

- New `public.app_users (id uuid primary key)`, backfilled from `auth.users`.
- Repoint every foreign key from `auth.users` to `app_users`, with
  `on update cascade` as well as the existing delete behaviour.
- New `ensure_account()` function, security definer, that creates the caller's
  own `app_users` and profile rows from `auth.uid()`. The app will call it after
  sign-in once on Cognito.
- Keep the trigger on `auth.users`, changed to insert the `app_users` row too,
  until cutover. Installed apps do not call `ensure_account()` yet.
- Change `delete_my_account()` to delete from `app_users` (and still from
  `auth.users` until cutover).
- Update `seed_demo_account.sql`, which looks users up by email in
  `auth.users`.

### 4d. Cognito

**Do not merge the app changes to `main` until cutover.** Any merge touching
`mobile/` publishes an OTA update to installed apps. Test from the branch
against `dev`.

- User pool (Essentials tier), email as username, email verification by code,
  user-existence errors hidden, password rules at least as strict as today.
- Pre token generation Lambda (V2) adds `role: authenticated`. Without it,
  Supabase treats users as anonymous.
- Register the pool in Supabase as a third-party auth provider.
- Early on, prove sign-up and sign-in work from outside AWS. An organization
  resource policy denies Cognito to AWS identities from other organizations;
  unsigned app requests should not be affected, but this is untested.
- In the app, call the Cognito API with pure JavaScript, so it can ship over
  OTA. Amplify's React Native packages need native code and a new build.
- Screens affected: sign-up (gains a code entry step), sign-in, forgot
  password, change password, sign-out, session restore.
- Account deletion becomes `DELETE /account`: delete the data with the
  caller's token, then delete the Cognito user. It must be safe to retry.
- Move the AI route to an API Gateway JWT authorizer. `auth.getUser()` does not
  work with Cognito tokens, so the Lambda reads the user ID from the verified
  claims.

### 4e. Cutover

Rehearse the whole sequence on `dev` first.

Before the window:

- Confirm every user is on the App Store build. Anyone still on Expo Go does
  not receive updates automatically and would be locked out.
- Tell users what will happen: they will be signed out, must use "Forgot
  password" once, and may need to close and reopen the app twice to get the
  update. Their history is kept.
- Pick a time when nobody is likely to be training.

Then:

1. Announce a short window. Take a backup and verify it.
2. Disable sign-ups in Supabase Auth.
3. Create the Cognito users with verified emails. Give each a random
   **permanent** password, so "Forgot password" works for them. Set the App
   Review demo accounts to their existing passwords.
4. Run one idempotent `DO` block that rewrites `app_users.id` from the old
   Supabase ID to the new Cognito `sub`; the cascade updates the rest. Keep the
   old-to-new mapping in a locked table. First confirm that no column stores a
   user ID without a foreign key.
5. Merge the Cognito app changes, which publishes the OTA update. Disable email sign-in in Supabase Auth and revoke
   its sessions.
6. Each user taps "Forgot password" once.
7. Update the privacy policy (AWS replaces Resend and Supabase sign-in).

**Rollback:** reverse the ID mapping, re-enable Supabase Auth and republish the
previous update. Accounts created on Cognito after cutover would be lost, so
decide within 48 hours.

**Tests before cutover:** user A cannot read or change user B's data with a
Cognito token; a token without the role claim gets nothing; expired and
wrong-pool tokens are rejected; account deletion removes both sides.

## Cost estimate (US$ per month)

Planning figures, not quotes. Confirm in the AWS Pricing Calculator.

| Monthly active users | AWS | Supabase |
|---|---|---|
| 12 | under $3 | $0 (Free) |
| 1,000 | $5–15 | ~$25 (Pro) |
| 10,000 | $30–80 | ~$25–120 |

Beyond 10,000 users Cognito Essentials charges about $0.015 per extra user.
Move Supabase to Pro once people depend on the app: Free projects can pause
after a week of inactivity.

## Decisions needed

1. **Cognito (phase 4):** decide at the review checkpoint after phase 3.
   Phases 0–3 stand on their own.
2. **Token storage.** Sessions sit in unencrypted AsyncStorage today.
   `expo-secure-store` is safer but needs a new App Store build. Recommended
   alongside phase 4.
3. **Bedrock model**, after the phase 2 comparison.

## Not covered

- CI for the database: migrations are still applied by hand.
- Android release.
- Disaster recovery beyond restoring the nightly backup.
- WAF. HTTP APIs do not support it directly; revisit if abuse appears.

## What you can claim afterwards

Only what has shipped. With all phases done: "Built a hybrid AWS and Supabase
architecture for a live iOS app: Cognito identity migration, serverless AI on
Bedrock, tested automated backups, and CDK infrastructure deployed through
GitHub Actions with OIDC."
