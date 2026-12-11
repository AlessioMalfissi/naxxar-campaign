# Deploying Lore Codex

This guide covers the supported production topology for Lore Codex:

- **One** Node.js process serves both the API and the built Angular app.
- MongoDB is hosted separately, normally on MongoDB Atlas.
- Account email is sent through an SMTP relay.
- HTTPS terminates at the platform or reverse proxy.
- The service runs as a **single instance**. Rate limits and live-combat WebSocket broadcasts are kept
  in process memory; multiple instances would not share them.

The primary path below uses **Render**, which is what `render.yaml` is written for. A systemd/VPS
appendix is included at the end.

> **Important:** `render.yaml` currently sets `MONGODB_DB` to `lore_codex`. Confirm that this is the
> database that contains your production data before deploying. If the live data is still in
> `naxxar_campaign`, either change that value or copy/migrate the data first.

---

## 1. What you need before starting

1. A GitHub repository containing this project.
2. A MongoDB Atlas cluster, or another MongoDB-compatible database reachable over TLS.
3. An SMTP relay account for account email.
4. A Render account.
5. Optional: a Google Cloud OAuth client ID if you want **Continue with Google**.
6. The production domain or Render URL. It must be the exact browser origin, including
   `https://` and without a trailing slash.
7. The privacy contact email and, preferably, the legal name of the data controller.

The repository pins Node.js in `.node-version` (`22.22.0`) and pnpm in `package.json`
(`9.15.9`). Render's build command installs the matching pnpm version explicitly.

---

## 2. Provision MongoDB Atlas

### 2.1 Create the cluster and database

1. Create an Atlas project and cluster.
2. Create a database user dedicated to this app. Use a strong, unique password.
3. Give the user the narrowest role that works:
   - `readWrite` on the Lore Codex database is sufficient.
   - The app creates its own indexes on startup, so `readWrite` is normally enough.
4. Note the database name. This guide assumes `lore_codex`.
5. Copy the driver connection string. It looks like:

   ```text
   mongodb+srv://<user>:<password>@<cluster-host>/lore_codex?retryWrites=true&w=majority
   ```

   URL-encode special characters in the password. The app also accepts
   `MONGODB_DB=lore_codex` separately; that value overrides any database path in the URI.

### 2.2 Allow Render to connect

1. In Render, open the service and find **Connect → Outbound** to see its outbound IP ranges.
2. Add those ranges to the Atlas **Network Access** list.
3. If your Render plan does not provide stable outbound IPs, you may need a wider Atlas allowance.
   Avoid `0.0.0.0/0` unless you accept the risk; if you use it, keep the database user strong,
   unique, and limited to this database.
4. Atlas connections use TLS by default. Do not disable it.

### 2.3 Backups

For a live campaign, enable Atlas backups or take regular exports. Atlas free tiers may not include
continuous backups, so confirm what your plan provides. Before the first production deployment, take
a backup or export of the database you intend to use.

### 2.4 Check the connection locally

From the repository root:

```bash
export MONGODB_URI='mongodb+srv://...'
export MONGODB_DB=lore_codex
pnpm run server:db:check
```

The output must show:

```text
MONGODB_DB: lore_codex
Connected database: lore_codex
Ping: ok
```

If the selected database is not `lore_codex`, fix `MONGODB_DB` before continuing. This is the most
common cause of an app that starts successfully but appears to have no users or campaigns.

---

## 3. Prepare account email (SMTP)

Production refuses to start without `SMTP_URL`. Development mode prints confirmation and reset links
to the server log instead, but that is not acceptable for a live deployment.

1. Create an SMTP relay or transactional-email account.
2. Verify the sending domain/address with the provider.
3. Configure SPF, DKIM, and DMARC for the sending domain where possible.
4. Build the SMTP URL:
   - Port `587` with STARTTLS: `smtp://user:password@smtp.example.com:587`
   - Port `465` with implicit TLS: `smtps://user:password@smtp.example.com:465`
5. URL-encode special characters in the username or password.
6. Set `MAIL_FROM` to a verified sender, for example:

   ```text
   Lore Codex <no-reply@example.com>
   ```

Render free web services block outbound SMTP ports `25`, `465` and `587`. If the service is on the
free plan, either:

- upgrade the Render instance to a paid plan,
- use an SMTP relay that supports an allowed port such as `2525` (for example Brevo's
  `smtp-relay.brevo.com:2525`), or
- use an HTTPS email API instead of SMTP.

Check the Render logs and the SMTP provider's delivery logs when testing.

---

## 4. Configure Google sign-in (optional)

Google sign-in is disabled when `GOOGLE_CLIENT_ID` is unset. The button is hidden and the Google
endpoints return `503`.

To enable it:

1. In Google Cloud Console, create an OAuth 2.0 **Web application** client.
2. Add the exact production origin under **Authorized JavaScript origins**:
   - `https://your-app.onrender.com`
   - and the custom HTTPS domain if you use one.
3. No client secret is needed by this app. It verifies the Google ID token against the client ID.
4. Set `GOOGLE_CLIENT_ID` in Render.
5. Redeploy so `/api/config` exposes the new client ID.

Google sign-in does not create an account by itself. It signs in an existing account or completes an
invite registration. New accounts are still invite-only.

---

## 5. Configure privacy and GDPR settings

These values are public and are shown on `/privacy` and in `/api/config`:

| Variable                  | Required in production | Purpose                                             |
| ------------------------- | ---------------------- | --------------------------------------------------- |
| `PRIVACY_CONTACT_EMAIL`   | Yes                    | Public privacy contact for data-protection requests |
| `PRIVACY_CONTROLLER_NAME` | Recommended            | Legal name of the data controller                   |

Set them in Render before the first production start. The app will fail fast if
`PRIVACY_CONTACT_EMAIL` is missing.

Also review:

- The policy text in `src/app/features/privacy/privacy-policy.component.html`.
- The policy version and effective date in `server/src/privacy.js`.
- Your data-processing terms with Render, MongoDB Atlas, your SMTP provider, and Google if used.
- Your retention, backup, breach-response, and data-subject-request procedures.

The app provides a public privacy page, an informational cookie notice, signup acknowledgment,
account export, and self-service account deletion. These help with compliance, but they do not
replace legal review or the operator's own GDPR obligations.

Backups and provider logs can outlive an account deletion. Document how long they are kept, restrict
who can restore them, and avoid restoring deleted personal data unless it is necessary and lawful to
do so.

---

## 6. Deploy to Render

### 6.1 Choose the release branch

Decide which branch Render should deploy:

- If production should follow `main`, merge the release branch into `main` first and point the
  Render service at `main`.
- If you are deploying `feature/auth` directly, select that branch in Render and merge it to `main`
  later.

**Do not leave production on a temporary feature branch longer than necessary.** `render.yaml` uses
`autoDeployTrigger: commit`, so every new commit on the selected branch can trigger a deployment.

### 6.2 Create the Blueprint

1. In Render, choose **New → Blueprint**.
2. Connect the GitHub repository.
3. Select the branch.
4. Render reads `render.yaml`.
5. Provide the values marked `sync: false` when prompted:

   | Variable                  | Example value                                |
   | ------------------------- | -------------------------------------------- |
   | `APP_ORIGIN`              | `https://lore-codex.onrender.com`            |
   | `MONGODB_URI`             | `mongodb+srv://...`                          |
   | `SMTP_URL`                | `smtps://user:pass@smtp.example.com:465`     |
   | `MAIL_FROM`               | `Lore Codex <no-reply@example.com>`          |
   | `PRIVACY_CONTACT_EMAIL`   | `privacy@example.com`                        |
   | `PRIVACY_CONTROLLER_NAME` | `Example Operator`                           |
   | `GOOGLE_CLIENT_ID`        | Optional; omit if Google sign-in is not used |

6. Deploy.

`render.yaml` already sets:

- `NODE_ENV=production`
- `MONGODB_DB=lore_codex`
- `STATIC_DIR=dist/naxxar-campaign/browser`
- `TRUST_PROXY=true`
- `numInstances: 1`

The build command installs pnpm, installs dependencies with the development dependency set (the
Angular CLI is needed to build), runs the server tests, and builds the Angular app. Values marked
`sync: false` must be set in the Render dashboard; a later Blueprint sync does not supply them.

If you use a custom domain, add it in Render, set `APP_ORIGIN` to that exact HTTPS origin, add the
same origin to the Google OAuth client if Google sign-in is enabled, and redeploy. Do not keep the
old `onrender.com` origin as `APP_ORIGIN` after switching.

### 6.3 Upgrade the plan for a live campaign

The blueprint currently uses Render's `free` plan. Free web services spin down after inactivity and
have limited memory, which is not suitable for an always-on campaign or a reliable live-combat
WebSocket. Change the plan to `starter` or higher in Render. Keep the instance count at **one**.

### 6.4 First deploy checks

Wait for the build and start to finish. Then check:

```bash
curl -fsS https://lore-codex.onrender.com/api/config
```

The response should be JSON containing the Google client ID (or `null`) and the privacy metadata:

```json
{
  "googleClientId": null,
  "privacyContactEmail": "privacy@example.com",
  "privacyControllerName": "Example Operator",
  "privacyPolicyVersion": "2026-12-04",
  "privacyPolicyEffectiveDate": "4 December 2026"
}
```

Also open:

- `https://lore-codex.onrender.com/privacy` — policy, controller, contact, and version.
- `https://lore-codex.onrender.com/login` — sign-in page and cookie notice.

Check the Render logs for:

```text
Connected to MongoDB database "lore_codex".
Lore Codex API listening on ...
```

If the database name is wrong, fix `MONGODB_DB` or the URI before creating any accounts.

The Render health check points at `/api/config`. That endpoint proves the HTTP process is up, but it
does not prove the database connection is healthy. Always confirm the Mongo startup log and run the
authenticated smoke test below.

---

## 7. Create the first account and campaign

There is no public sign-up. The first DM must be created with the bootstrap script against the
production database.

Run this from a trusted machine with network access to Atlas, or from a Render shell. Do not commit
the production `.env` file. Prefer passing secrets through environment variables rather than shell
history.

### 7.1 Create the first DM

```bash
read -rsp "Bootstrap password: " BOOTSTRAP_PASSWORD
echo
export BOOTSTRAP_PASSWORD

MONGODB_URI='mongodb+srv://...' \
MONGODB_DB=lore_codex \
pnpm --dir server run bootstrap -- user \
  --email dm@example.com \
  --name "Dungeon Master"

unset BOOTSTRAP_PASSWORD
```

The account is created as email-verified, so it can sign in immediately. Use a unique password of at
least 8 characters; a password manager is strongly recommended.

### 7.2 Create the first campaign

```bash
MONGODB_URI='mongodb+srv://...' \
MONGODB_DB=lore_codex \
pnpm --dir server run bootstrap -- campaign \
  --slug naxxar \
  --name "Naxxar" \
  --dm-email dm@example.com
```

### 7.3 Optional: create a deployment-wide super admin

A super admin can access every campaign and is intended for administration only. Keep its
credentials separate from campaign DMs.

```bash
read -rsp "Super admin password: " BOOTSTRAP_PASSWORD
echo
export BOOTSTRAP_PASSWORD

MONGODB_URI='mongodb+srv://...' \
MONGODB_DB=lore_codex \
pnpm --dir server run bootstrap -- superadmin \
  --email admin@example.com \
  --name "Operator"

unset BOOTSTRAP_PASSWORD
```

### 7.4 Optional: seed sample entries

Only do this if you want the demo content in production:

```bash
MONGODB_URI='mongodb+srv://...' \
MONGODB_DB=lore_codex \
pnpm --dir server run seed -- --campaign naxxar
```

### 7.5 Sign in and create the first invite

1. Open `https://your-app.onrender.com/login`.
2. Sign in as the first DM.
3. Open the campaign.
4. Go to **Members**.
5. Create an invite link.
6. Open the invite in a private browser window and complete registration, including the privacy
   acknowledgment, to verify the full flow.
7. Confirm the new account's email through the delivered message.

---

## 8. Migrating an existing database

If this deployment already has data in another database, or if you are upgrading a database created
before multi-campaign support, stop the API before migrating and take a backup.

### 8.1 Copy or switch databases

Choose one:

- **Preferred:** point `MONGODB_DB` at the database that already contains the data.
- **Move data:** use `mongodump` / `mongorestore`, Atlas tools, or a controlled copy, then verify the
  target database name and document counts before switching production.

Do not create new accounts in an empty database and assume the old data is gone. Check the startup
log and `server:db:check` first.

### 8.2 Run the legacy campaign-scope migration

Only needed for databases created before multi-campaign support. The campaign must exist first.

```bash
# Preview. Nothing is written.
MONGODB_URI='mongodb+srv://...' \
MONGODB_DB=lore_codex \
pnpm --dir server run migrate -- --campaign naxxar --dry-run

# Apply after reviewing the preview.
MONGODB_URI='mongodb+srv://...' \
MONGODB_DB=lore_codex \
pnpm --dir server run migrate -- --campaign naxxar
```

The migration:

- Moves legacy entries, inventory, purses, and combat into the selected campaign.
- Creates campaign-scoped IDs for entries, purses, and combat.
- Keeps inventory UUIDs and adds `campaignId`.
- Is a one-shot operation; run it with the API stopped and a backup available.

---

## 9. Post-deployment smoke test

Run these checks immediately after the first deploy and after every significant release.

### 9.1 Public checks

- [ ] `GET /api/config` returns `200` and the expected privacy values.
- [ ] `/privacy` renders the policy, controller name, contact email, version, and effective date.
- [ ] `/login` loads over HTTPS.
- [ ] The cookie notice appears, can be dismissed, and stays dismissed after a reload.
- [ ] `GET /api/does-not-exist` returns a JSON `404`, not an HTML page.

### 9.2 Account checks

- [ ] First DM can sign in.
- [ ] A new invite can be created.
- [ ] Password invite registration requires the privacy checkbox.
- [ ] The confirmation email arrives and the link works.
- [ ] Google invite registration works if Google is configured.
- [ ] Password reset email arrives and the reset link works.
- [ ] Account export downloads a JSON file and does not contain password hashes, session tokens, or
      other secrets.
- [ ] Changing display name, email, and password works.
- [ ] Account deletion returns to `/login?deleted=1`.
- [ ] Deleting the only DM of a shared campaign is blocked with a clear message.
- [ ] Deleting a solo test account removes its solo campaign and content.

### 9.3 Campaign checks

- [ ] A player can read content but cannot edit it.
- [ ] A Player+ can create and edit player-visible entries, inventory, purses, and combat, but cannot open or change DM-only entries, delete entries, or manage members or invites.
- [ ] A DM can create, edit, and delete entries, inventory, purses, and combat.
- [ ] A super admin can access every campaign (if configured).
- [ ] Live combat updates arrive in a second browser tab over WebSocket.
- [ ] Campaign isolation holds: a user cannot see another campaign's content.

### 9.4 Security checks

- [ ] The site is served only over HTTPS.
- [ ] The session cookie is `HttpOnly`, `SameSite=Lax`, scoped to the site, and `Secure`.
- [ ] `APP_ORIGIN` exactly matches the browser origin; there is no `www`/non-`www` or
      HTTP/HTTPS mismatch.
- [ ] `TRUST_PROXY=true` is set on Render.
- [ ] No database or SMTP credentials appear in the browser bundle, HTML, or `/api/config`.
- [ ] Production logs do not print password-reset or confirmation links.
- [ ] The Atlas database user is not an administrator account.
- [ ] Any credentials that were ever pasted into chat, tickets, or logs have been rotated.

---

## 10. Going-live checklist

### Application and data

- [ ] Release branch is correct and merged as intended.
- [ ] `MONGODB_DB` points at the database with the production data.
- [ ] Atlas backups/exports are enabled and tested.
- [ ] A current database backup exists before the first deploy.
- [ ] First DM and campaign exist.
- [ ] A super admin exists only if needed.
- [ ] A test invite, registration, confirmation, login, export, and deletion have all been exercised.
- [ ] The demo/test accounts have been deleted or are clearly marked.

### Email

- [ ] `SMTP_URL` is set and working.
- [ ] `MAIL_FROM` uses a verified sender.
- [ ] SPF/DKIM/DMARC are configured.
- [ ] Confirmation, email-change, and password-reset emails arrive.
- [ ] Emails do not land in spam.

### Security and operation

- [ ] `APP_ORIGIN` is the exact HTTPS origin.
- [ ] `NODE_ENV=production`.
- [ ] `TRUST_PROXY=true` behind Render's proxy.
- [ ] The Render service is on a paid, always-on plan.
- [ ] `numInstances` is `1`.
- [ ] The health check `/api/config` is green.
- [ ] Render logs are monitored.
- [ ] Atlas alerts and SMTP provider alerts are configured.
- [ ] A rollback plan and a recent database backup are available.
- [ ] Credentials shared during development have been rotated.

### Privacy and legal

- [ ] `PRIVACY_CONTACT_EMAIL` is set and monitored.
- [ ] `PRIVACY_CONTROLLER_NAME` is the correct legal name.
- [ ] `/privacy` text has been reviewed by a qualified adviser.
- [ ] `server/src/privacy.js` version and effective date match the published text.
- [ ] DPAs/terms are on file for Render, Atlas, SMTP, and Google if used.
- [ ] Retention, backup, breach-response, and data-subject-request procedures are documented.
- [ ] No analytics, advertising, or tracking cookies were added without updating the policy and
      consent approach.

---

## 11. Updating the deployment

### 11.1 Normal release

1. Run the checks locally:

   ```bash
   pnpm run lint
   pnpm run server:test
   pnpm test -- --runInBand
   pnpm run build
   ```

2. Merge the release branch.
3. Let Render auto-deploy, or trigger a manual deploy.
4. Watch the build and startup logs.
5. Run the smoke test in section 9.
6. If the release changes the database schema or data, take a backup first and run the documented
   migration with the API stopped.

### 11.2 Environment variable changes

Render applies environment variable changes on the next deploy/restart. After changing
`APP_ORIGIN`, `MONGODB_DB`, `MONGODB_URI`, `GOOGLE_CLIENT_ID`, or SMTP settings, redeploy and re-run
the smoke test.

### 11.3 Rollback

- **Application rollback:** use Render's deploy history to redeploy the previous commit.
- **Database rollback:** restore the backup taken before the release. Do not assume a code rollback
  reverses data changes.
- **Migration rollback:** the campaign-scope migration is not automatically reversible. Restore from
  backup if it must be undone.

### 11.4 Rotating credentials

- Rotate the Atlas database password in Atlas.
- Update `MONGODB_URI` in Render.
- Rotate SMTP credentials at the provider and update `SMTP_URL`.
- Rotate the Google client ID only if it was compromised; the client ID is public, but its
  authorized origins should be reviewed.
- Redeploy and verify login, email, and database access.

---

## 12. Troubleshooting

### The service exits immediately

Check the Render logs. Production fails fast when any of these is missing:

- `APP_ORIGIN`
- `SMTP_URL`
- `PRIVACY_CONTACT_EMAIL`

The error names the missing variable(s). Fix them in Render, then redeploy.

### The app starts but there are no users or campaigns

The database is wrong or empty. Check the startup log:

```text
Connected to MongoDB database "..."
```

Check `MONGODB_DB`, the database path in `MONGODB_URI`, and whether the data was migrated. Run
`pnpm run server:db:check` with the production values.

### MongoDB connection errors

- Confirm the Atlas user password is URL-encoded.
- Confirm the Render outbound IPs are allowed in Atlas.
- Confirm the database user has `readWrite` on the target database.
- Confirm the cluster is running and not paused.
- Do not disable TLS for Atlas.

### Login succeeds but the session is not kept

- `APP_ORIGIN` must exactly match the browser origin.
- Use HTTPS in production; the session cookie is `Secure`.
- Do not mix `www` and non-`www`, or an `onrender.com` URL and a custom domain.
- Check that a proxy is not stripping the `Set-Cookie` header.
- Clear stale cookies and retry.

### State-changing requests return `403`

The `Origin` header does not match `APP_ORIGIN`. Fix the mismatch. A trailing slash, wrong scheme,
or different subdomain is enough to fail the check.

### Emails do not arrive

- Confirm `SMTP_URL` and `MAIL_FROM`.
- Check the SMTP provider's delivery logs and suppression list.
- Confirm the provider allows Render's outbound traffic and the chosen port.
- **Render free web services block outbound SMTP ports `25`, `465` and `587`.** This commonly shows
  up as a request that hangs while sending. Upgrade the instance, use a relay on port `2525`, or use
  an HTTPS email API.
- Verify SPF/DKIM/DMARC.
- Check spam/junk.
- In development, without SMTP, the link is printed to the server log; in production it is never
  printed.

### The Google button is missing

`GOOGLE_CLIENT_ID` is unset or the deploy has not restarted. Set it in Render and redeploy. Confirm
the production origin is listed under Authorized JavaScript origins.

### Live combat does not update

- Confirm the service is on one instance.
- Confirm Render supports WebSocket traffic for the service.
- Check the browser console and the network tab for the WebSocket upgrade.
- Free-plan spin-down can interrupt live sessions; use an always-on plan.

### The Render free instance is slow after inactivity

Free instances spin down. The first request after a period of inactivity is a cold start. Use a paid
always-on instance for a live campaign.

### Database disk or memory pressure

Review Atlas metrics. Check for duplicate indexes, excessive session/reset records, or large campaign
content. The TTL indexes clean up sessions and tokens, but campaign content is retained until
deleted.

---

## Appendix A: Environment variable reference

| Variable                  | Required in production | Example / default                        | Notes                                                            |
| ------------------------- | ---------------------- | ---------------------------------------- | ---------------------------------------------------------------- |
| `NODE_ENV`                | Yes                    | `production`                             | Enables fail-fast checks and production email behavior.          |
| `PORT`                    | Set by Render          | `8000` locally                           | Render provides its own port.                                    |
| `APP_ORIGIN`              | Yes                    | `https://lore-codex.onrender.com`        | Exact public origin; no trailing slash.                          |
| `MONGODB_URI`             | Yes                    | `mongodb+srv://...`                      | Atlas connection string. URL-encode credentials.                 |
| `MONGODB_DB`              | Yes                    | `lore_codex`                             | Overrides the database path in the URI.                          |
| `SMTP_URL`                | Yes                    | `smtps://user:pass@smtp.example.com:465` | Required for confirmation and reset email.                       |
| `MAIL_FROM`               | Yes in practice        | `Lore Codex <no-reply@example.com>`      | Must be a verified sender.                                       |
| `PRIVACY_CONTACT_EMAIL`   | Yes                    | `privacy@example.com`                    | Shown on `/privacy`; production fails without it.                |
| `PRIVACY_CONTROLLER_NAME` | Recommended            | `Example Operator`                       | Legal name of the controller.                                    |
| `GOOGLE_CLIENT_ID`        | Optional               | `...apps.googleusercontent.com`          | Enables Google sign-in when set.                                 |
| `STATIC_DIR`              | Yes on Render          | `dist/naxxar-campaign/browser`           | Serves the built Angular app from the same process.              |
| `TRUST_PROXY`             | Yes behind a proxy     | `true`                                   | Correct client IP/protocol handling for cookies and rate limits. |
| `DEV_IN_MEMORY_DB`        | Never in production    | unset                                    | Development-only in-memory database.                             |
| `DEV_DM_EMAIL`            | Never in production    | `dm@naxxar.local`                        | Development-only seed account.                                   |
| `DEV_DM_PASSWORD`         | Never in production    | `app`                                    | Development-only seed password.                                  |
| `DEV_CAMPAIGN_NAME`       | Never in production    | `Naxxar`                                 | Development-only seed campaign.                                  |

Do not commit a production `.env` file. For a VPS deployment, keep `server/.env` owned by the service
user with mode `600`.

---

## Appendix B: systemd / VPS deployment

This is an alternative to Render. The same one-process topology applies.

### B.1 Install prerequisites

- Node.js 22.22.0, or a compatible Node 22 release.
- pnpm 9.15.9 via Corepack or a global install.
- MongoDB reachable over the network.
- Nginx or another reverse proxy for HTTPS and WebSocket upgrades.
- A dedicated service user, for example `lorecodex`.

### B.2 Place the application

```bash
sudo mkdir -p /opt/lore-codex
sudo chown lorecodex:lorecodex /opt/lore-codex
git clone <repository-url> /opt/lore-codex
cd /opt/lore-codex
```

### B.3 Create the production environment file

```bash
sudo -u lorecodex cp server/.env.example server/.env
sudo -u lorecodex chmod 600 server/.env
sudo -u lorecodex editor server/.env
```

Set at least:

```dotenv
NODE_ENV=production
PORT=8000
APP_ORIGIN=https://your-domain
MONGODB_URI=mongodb+srv://...
MONGODB_DB=lore_codex
SMTP_URL=smtps://user:pass@smtp.example.com:465
MAIL_FROM=Lore Codex <no-reply@example.com>
PRIVACY_CONTACT_EMAIL=privacy@example.com
PRIVACY_CONTROLLER_NAME="Example Operator"
STATIC_DIR=../dist/naxxar-campaign/browser
TRUST_PROXY=true
```

`STATIC_DIR` is resolved relative to the server working directory (`/opt/lore-codex/server`).

### B.4 Install and build

```bash
cd /opt/lore-codex
sudo -u lorecodex env NODE_ENV=development pnpm install --frozen-lockfile
sudo -u lorecodex pnpm run server:test
sudo -u lorecodex pnpm run build
```

### B.5 Install the systemd unit

The repository includes `deploy/lore-codex.service`. Adjust the user, group, working directory, and
paths if needed, then:

```bash
sudo cp deploy/lore-codex.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now lore-codex
sudo systemctl status lore-codex
```

### B.6 Reverse proxy and TLS

Nginx must forward:

- normal HTTP requests to `http://127.0.0.1:8000`
- WebSocket upgrades for `/api/campaigns/*/combat/live`

Use a TLS certificate, for example from Let's Encrypt. Set `APP_ORIGIN` to the public HTTPS origin.
Keep `TRUST_PROXY=true` so rate limits and cookies see the real client address and protocol.

### B.7 Deploy updates

From the repository root on the host:

```bash
./deploy.sh
```

`deploy.sh` validates the environment, installs dependencies, runs the server tests, builds the app,
checks `STATIC_DIR`, restarts the systemd service, and probes `/api/config`. Useful variants:

```bash
SERVICE_NAME=my-lore-codex ./deploy.sh
SKIP_TESTS=1 ./deploy.sh
SERVICE_NAME= ./deploy.sh          # build only
```

Always take a database backup before a release that changes data or schema.

---

## Appendix C: Quick command reference

```bash
# Local checks before a release
pnpm run lint
pnpm run server:test
pnpm test -- --runInBand
pnpm run build

# Verify the database the app will use
MONGODB_URI='...' MONGODB_DB=lore_codex pnpm run server:db:check

# Create the first DM (prefer BOOTSTRAP_PASSWORD over --password)
MONGODB_URI='...' MONGODB_DB=lore_codex \
  pnpm --dir server run bootstrap -- user \
  --email dm@example.com --name "Dungeon Master"

# Create the first campaign
MONGODB_URI='...' MONGODB_DB=lore_codex \
  pnpm --dir server run bootstrap -- campaign \
  --slug naxxar --name "Naxxar" --dm-email dm@example.com

# Preview and apply a legacy migration
MONGODB_URI='...' MONGODB_DB=lore_codex \
  pnpm --dir server run migrate -- --campaign naxxar --dry-run
MONGODB_URI='...' MONGODB_DB=lore_codex \
  pnpm --dir server run migrate -- --campaign naxxar

# Health check
curl -fsS https://your-domain/api/config
```
