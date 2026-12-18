# Lore Codex

A shared campaign dashboard for tabletop adventures: lore split across sections that each campaign can
hide, reorder and extend, with every entry stored as a markdown file and edited in place using a
formatting toolbar. Dark theme, green primary, light-gray secondary.

Multiple campaigns share one deployment. Each account sees only the campaigns it belongs to, with a
`dm`, `player` or `player-plus` role deciding what it can change. Built to the specification in
`naxxar-campaign-dashboard-spec.pdf`, extended for public, invite-only sign-in.

## Stack

| Package                              | Version     |
| ------------------------------------ | ----------- |
| Angular                              | 19.2.25     |
| Angular Material / CDK               | 19.2.19     |
| NgRx store / effects                 | 19.2.1      |
| TypeScript                           | 5.7         |
| Jest + jest-preset-angular           | 29 / 14.5   |
| Express + MongoDB driver (`server/`) | 4.21 / 6.10 |

## Running it

The app is a static Angular front end talking to a small Node/Express API in `server/`, backed by
MongoDB. Both live in this repo as a pnpm workspace.

```bash
pnpm install                 # installs both the app and server/
pnpm run dev                 # runs the API (:3000) and `ng serve` (:57571) together
```

`pnpm run dev` falls back to an in-memory database seeded from `server/seed-data` when `MONGODB_URI`
is unset; changes reset when the server restarts. It seeds one DM account and one campaign:

| Field    | Value             |
| -------- | ----------------- |
| Email    | `dm@naxxar.local` |
| Password | `app`             |
| Campaign | `naxxar`          |

To use a real MongoDB in dev, copy `server/.env.example` to `server/.env`, uncomment `MONGODB_URI`,
and create the first DM and campaign once (see `server/README.md` for the full flags). The normal
`pnpm run server` and the deployed app always connect to MongoDB, not the in-memory store.

```bash
pnpm --dir server run bootstrap -- user \
  --email dm@example.com --name "Dungeon Master" --password "change-me-now"
pnpm --dir server run bootstrap -- campaign \
  --slug naxxar --name Naxxar --dm-email dm@example.com
pnpm run server:seed -- --campaign naxxar

# Optional: a personal deployment-wide super admin with full DM access to every campaign.
pnpm --dir server run bootstrap -- superadmin \
  --email you@example.com --name "Your Name" --password "change-me-now"
```

To run the built app and API in one process, like the Render service, put the production connection
string in `server/.env` and point local runs at the `lore_codex` database:

```bash
# server/.env
MONGODB_URI='<same MongoDB URI as Render>'
MONGODB_DB=lore_codex
PORT=8000
APP_ORIGIN=http://localhost:8000
STATIC_DIR=../dist/naxxar-campaign/browser
# NODE_ENV=production also needs SMTP_URL and PRIVACY_CONTACT_EMAIL. Without them, use development
# mode: confirmation and password-reset links are printed to the console instead of emailed.
# NODE_ENV=production
# SMTP_URL='<same SMTP URL as Render>'
# MAIL_FROM='Lore Codex <no-reply@example.com>'
PRIVACY_CONTACT_EMAIL=you@example.com
# PRIVACY_CONTROLLER_NAME="Your Name or Organisation"
```

```bash
pnpm run build
pnpm run server:db:check   # prints the database the driver actually selected
pnpm run server            # serves the API and built app on http://localhost:8000
```

The API startup log also prints `Connected to MongoDB database "lore_codex"`. The explicit
`MONGODB_DB` overrides any database name in `MONGODB_URI`.

`ng serve` proxies `/api/*` (including the combat websocket) to `http://localhost:3000`; see
`proxy.conf.json`. To run the two processes separately: `pnpm run server` (or `pnpm run server:dev` to
restart on file changes) in one terminal, `pnpm start` in another.

```bash
pnpm run build       # production Angular bundle in dist/naxxar-campaign/browser
pnpm test            # Angular specs
pnpm run test:coverage
pnpm run server:test # API specs (no live MongoDB needed - routes use an in-memory fake)
pnpm run lint        # Prettier check (fails on unformatted files)
pnpm run format      # Prettier rewrite of every file
```

See `server/README.md` for endpoints, environment variables, the role matrix, the migration and
bootstrap commands, and how to serve the built Angular app from the same process.

## Deployment

The supported topology is one Express process serving the API and the built Angular app from the same
HTTPS origin. Two deployment paths are included. For a complete step-by-step guide, including Atlas,
SMTP, Google sign-in, first-account bootstrap, smoke tests, and rollback, see
[DEPLOYMENT.md](DEPLOYMENT.md).

### Render

`render.yaml` defines a Render web service. Render's Node runtime supports the app's WebSocket live
combat endpoint, but MongoDB must be hosted separately (for example, MongoDB Atlas). From the Render
dashboard choose **New → Blueprint**, connect this repository, and set these environment variables
when prompted:

| Variable                  | Value                                                                    |
| ------------------------- | ------------------------------------------------------------------------ |
| `APP_ORIGIN`              | The exact public origin, e.g. `https://lore-codex.onrender.com`          |
| `MONGODB_URI`             | MongoDB Atlas connection string                                          |
| `SMTP_URL`                | SMTP relay URL for account email                                         |
| `MAIL_FROM`               | From address for account email, e.g. `Lore Codex <no-reply@example.com>` |
| `PRIVACY_CONTACT_EMAIL`   | Public privacy contact shown on `/privacy`                               |
| `PRIVACY_CONTROLLER_NAME` | Optional legal name of the data controller                               |

Allow Render's outbound IP ranges in MongoDB Atlas; the service's **Connect → Outbound** tab lists
them. The blueprint already sets `NODE_ENV=production`, `MONGODB_DB`, `STATIC_DIR`, and
`TRUST_PROXY=true`. Add `GOOGLE_CLIENT_ID` in the dashboard only if Google sign-in is configured.
`APP_ORIGIN` must match the browser origin exactly; use the custom domain instead if you add one.
The build command forces `NODE_ENV=development` for `pnpm install` because Render makes
`NODE_ENV=production` available during the build too, and the Angular CLI is a development dependency.

After the first deploy, create the first account and campaign against the same database from your
local machine (or a Render shell):

```bash
MONGODB_URI='mongodb+srv://...' MONGODB_DB=lore_codex \
  pnpm --dir server run bootstrap -- user \
  --email dm@example.com --name "Dungeon Master" --password "change-me-now"
MONGODB_URI='mongodb+srv://...' MONGODB_DB=lore_codex \
  pnpm --dir server run bootstrap -- campaign \
  --slug naxxar --name Naxxar --dm-email dm@example.com
```

Render's free web service spins down after 15 minutes without traffic and has limited memory; use a
paid instance for an always-on campaign. Keep the service at **one instance**: rate limits and live
combat broadcasts are per process. If Render blocks outbound SMTP on your plan, account emails will
fail; use an SMTP relay on an allowed port or switch the mailer to an HTTPS email API.

### systemd / VPS

`deploy.sh` installs dependencies, runs the server tests, builds the app, validates the production
environment, restarts the systemd service, and checks `/api/config`.

1. Create `server/.env` from `server/.env.example` and set at least `NODE_ENV=production`,
   `APP_ORIGIN=https://your-domain`, `MONGODB_URI`, `MONGODB_DB`, `SMTP_URL`,
   `PRIVACY_CONTACT_EMAIL`, and `STATIC_DIR=../dist/naxxar-campaign/browser`. Set
   `PRIVACY_CONTROLLER_NAME` to the controller's legal name, and `TRUST_PROXY=true` when TLS
   terminates at a reverse proxy.
2. Install `deploy/lore-codex.service`, adjusting its user, paths, and `ExecStart` for the host.
3. Run `./deploy.sh` from the repository root. Use `SERVICE_NAME=` to build only, or `SKIP_TESTS=1`
   to skip the API tests. Run the bootstrap and migration commands from `server/README.md` when
   creating the first account or upgrading an existing database.

## Privacy and GDPR

The app includes the user-facing pieces needed for a GDPR launch, but the deployment operator remains
the data controller and must keep the operational side accurate.

- **Public policy.** `/privacy` explains what is collected, why, who processes it, retention, cookies,
  and user rights. It reads the contact and controller name from `PRIVACY_CONTACT_EMAIL` and
  `PRIVACY_CONTROLLER_NAME`, so no personal details are hardcoded in the source.
- **Signup acknowledgment.** Invite registration requires the person to confirm they have read the
  policy and are old enough to use the service. The account stores `privacyAcceptedAt` and
  `privacyPolicyVersion`. Existing accounts are not forced to re-acknowledge.
- **Self-service rights.** `/account` can download a JSON export of the account, memberships, created
  campaigns, invites, and active sessions, and can delete the account. Deletion removes sessions,
  memberships, password-reset and email-confirmation records, and invites created by the account.
  Campaigns where the account is the only member are deleted with their content. If the account is the
  only DM of a campaign that has other members, deletion is blocked until another DM is promoted.
  Shared campaigns remain, but `createdBy` and `usedBy` references to the deleted account are cleared.
- **Cookies.** The only cookie is the essential `naxxar_session`; there are no analytics, advertising,
  or tracking cookies. The cookie notice is informational, not a consent gate. The read-only demo uses
  `sessionStorage`, and the notice dismissal is kept in `localStorage`.
- **Operator checklist.** Set `PRIVACY_CONTACT_EMAIL` (required in production) and preferably the legal
  `PRIVACY_CONTROLLER_NAME`; keep MongoDB, Render, SMTP, and Google data-processing terms on file;
  configure provider retention and backups; and review the policy text with a qualified adviser before
  relying on it. Update `PRIVACY_POLICY_VERSION` and `PRIVACY_POLICY_EFFECTIVE_DATE` in
  `server/src/privacy.js` whenever the published text changes materially.

## Accounts and campaigns

There is no public sign-up. A DM creates an invite from the campaign's **Members** page, and the invite
link is the only way a new account is created or an existing account joins a campaign. Invites expire
after seven days and are single-use.

- Password sign-up through an invite sends a 24-hour confirmation link. The account cannot sign in
  until that address is confirmed. Google sign-up is already verified by Google and signs in at once.
- Every account can edit its display name, email address and password at `/account`. Changing an
  email requires the current password and a confirmation link sent to the new address; the old
  address stays active until the new one is confirmed. The same page can export or delete the
  account and links to the privacy policy.
- Email and password sign-in uses Argon2id hashes.
- **Continue with Google** appears only when the server exposes a `GOOGLE_CLIENT_ID`; Google
  sign-in never creates an account outside an invite.
- Sessions are opaque, database-backed tokens in an httpOnly, SameSite=Lax cookie. Signing out, a
  password reset, or a `401` from the API ends the session locally and returns to the login page.
- **Forgot password** emails a one-hour reset link. In development, without `SMTP_URL`, the link is
  printed to the server console instead.
- The campaign picker at `/campaigns` lists the signed-in user's campaigns. A user with exactly one
  campaign lands directly in it after login. A super admin sees every campaign and is shown an
  **All campaigns** view.
- `dm` accounts can create, edit and delete campaign content, manage members and invites, and use the
  DM preview of the player view. `player` accounts can read everything except `dm`-only entries and
  blocks, and cannot change campaign content. `player-plus` accounts can additionally create and edit
  entries that are visible to players, and have full access to combat and inventory (including
  purses), but cannot see or change `dm`-only entries, delete entries, or manage invites or members.
  The API enforces this on every write. A
  deployment-wide **super admin** (created with `bootstrap superadmin`) gets full DM access to every
  campaign, including campaigns the account has not joined.
- **Members** is at `/campaigns/:campaignSlug/members`. Only a DM can open invite management and
  change another member's role there. A DM sees only their own email address; a super admin sees
  every address, and players see the roster without email addresses. A super admin who also belongs
  to the campaign is shown with a **Support** tag, and DMs cannot change that role.

## Guest demo mode

The sign-in screen offers **Explore the demo campaign**, and `/demo` enters the same mode directly.
It is a client-side-only sample: one campaign named **Naxxar (demo)**, with static codex entries,
inventory, purses, members and a combat encounter. No API request leaves the browser for `/api/*`,
no combat WebSocket opens, and every write is rejected as read-only. The demo session lives in
`sessionStorage`, so a refresh stays in the demo while closing the tab or signing out leaves it.

The demo is part of the production bundle and does not touch MongoDB or require an account. All of
its data lives in `src/app/core/guest/guest-data.ts`; remove the `demo` route and the
`guestApiInterceptor` registration if a deployment should not expose it.

## Where the lore lives

Entries live in MongoDB, one document per entry, shaped like `ICodexEntry` in
`src/app/core/models/i-codex-entry.ts`, scoped to a campaign. NPC, player, place and organization entries can also carry an image, stored in the
`entry_images` collection and shown on cards and in the entry detail. The sample entries used to seed a
fresh database are kept as markdown files under `server/seed-data/codex/<section>/<slug>.md`, one folder
per section - `pnpm run server:seed` reads them and upserts them into the `entries` collection for the
campaign you name. They're backend seed data, not an Angular asset, so they live under `server/` and
are never shipped in the Angular build:

```
server/seed-data/codex/
├── npcs/vaelith-corrun.md
├── players/tessaly-oakhand.md
├── places/ashfall-city.md
├── organizations/silver-ledger.md
└── story/session-14.md
```

Each file carries YAML front matter followed by the body:

```markdown
---
title: Vaelith Corrun
status: Alive
tags: [ally, silver-ledger]
favourite: true
visibility: dm
author: DM
updatedAt: 2026-08-25T09:00:00.000Z
fields:
  race: Half-elf
  role: Broker of debts
  affiliation: organizations:silver-ledger
---

# Who he is

Broker of debts in the **Silver ledger**, and the only man in Ashfall who will lend
against a memory.
```

`visibility: dm` hides the entry from players. `fields` are section-specific; the six built-in sections
declare theirs in `src/app/core/models/i-section-definition.ts`, and custom sections define their own.
Values shaped `section:slug` render as links to the target entry.

### Custom sections

The DM can open **Campaign settings → Sections** (`/campaigns/:campaignSlug/settings/sections`) to hide or
reorder any section and to add custom ones. A custom section has a name, a Material Icons ligature, its
own statuses, up to 20 fields (text, entity reference or date) and up to four list columns; it can also
support images. Built-in sections keep their fields and cannot be edited or deleted, only hidden and
moved. At least one section must stay visible, and deleting a custom section deletes its entries.

The API is the source of truth: `GET /party` keeps the combat tracker and inventory working even when the
Players section is hidden. Hidden sections are enforced server-side, so a Player or Player+ who opens a
hidden section or entry by URL gets a `404`, and global search never mentions it. When a DM toggles the
player preview, hidden sections stay hidden and Markdown links into them render as plain text. The
campaign root (`/campaigns/:campaignSlug`) opens the first visible section in the configured order.

### Markdown supported

Headings 1–3, bold, italic, strikethrough, lists, blockquotes, inline code and fenced blocks, pipe
tables, images, external links, plus two additions:

- `[[npcs:vaelith-corrun]]` — an entity link, resolved to the target's title and clickable in the preview.
- `:::dm … :::` — a DM-only block, stripped entirely in player mode.

Raw HTML in the source is escaped, never rendered.

### Saving

Saves go through the campaign-scoped `CodexApiService` to the Express API in `server/`, which persists
to MongoDB - nothing else in the app reaches for storage. The overflow menu on any entry additionally
exports its current state to a markdown file, front matter included, for archiving or diffing outside
the app.

### Inventory

The Inventory tab groups items under Party inventory and each player, with a separate gold purse per group and filters for search, owner, rarity, status, for sale and IMP. DMs and Player+ members edit rows in place. Each row has an **Inspect** button that opens the shared right-side overlay with the item's full description, quantity, rarity, status, owner, party flags, IMP tag and last update. DMs and Player+ members can also edit every item field from the overlay's **Edit item** form.

### Combat

The Combat tab, under Inventory in the sidebar, is a turn tracker for one fight at a time. Players are
added from the codex's `players` entries; enemies are typed in with a name, an optional count (copies are
numbered, "Goblin 1", "Goblin 2") and an initiative - a blank initiative rolls a d20 per copy. Enemies
carry no HP or AC; only players do. The turn order sorts by initiative, highest first; among equal
initiatives the higher **nudge** (the small field beside initiative) acts first, so tied monsters can be
ordered. Names, initiative and nudge are editable in place. Each row has a colour - players and enemies
default to two different colours, and the swatch beside the name picks another. Players and a DM
previewing the player view get a read-only tracker; Player+ members can run it like a DM.

**Start combat** begins round 1 on the highest initiative; **Next turn** walks down the order and starts a
new round after the last combatant, and **Previous** steps back. Each combatant carries conditions - the
fifteen 2024 PHB conditions are suggested, any custom name works - with an optional duration in rounds,
counted down at the end of that combatant's turn. Clicking a condition reopens it for editing, and a
combatant's conditions stay sorted alphabetically. **End combat** clears the enemies and resets the
round; the party stays with its hit points and conditions.

The encounter is saved to the API after every change, so it survives a reload and the sidebar shows the
current round. Each row's **Inspect** button opens the shared right-side overlay with initiative, tie-break,
player hit points and armour class, conditions with descriptions, legendary pools and a link to the
combatant's codex entry when it came from the Players section. For an enemy, the legendary action and
resistance counters in the panel can be clicked to enable or spend uses (disabled while dead or in
read-only view), and each pool's eye button shows or hides it in the tracker table (hidden by default).

The tracker syncs live: while it is open it holds a websocket to
`/api/campaigns/:campaignSlug/combat/live`, and every change saved from any device shows up on every
other open tracker straight away - the DM runs the fight on a laptop and the players follow on their
phones without refreshing. A **Live** / **Offline** marker next to the refresh button shows the
connection; a dropped connection reconnects on its own (backing off up to 15 seconds) and picks up the
current encounter as soon as it is back. Edits still save over HTTP, and each saved encounter carries a
server-side revision, so a stale snapshot never overwrites a newer one whichever channel delivers it
first. When two devices edit at once, the last save wins.

## Layout

```
src/app/
├── core/
│   ├── guards/            auth, guest and campaign-membership guards
│   ├── guest/             static demo campaign data and the session lifecycle
│   ├── interceptors/      guest demo mocking and protected-401 session handling
│   ├── models/            enums, I-prefixed interfaces, section definitions
│   ├── routing/           route reuse that recreates the shell when the slug changes
│   ├── services/          auth, campaign, members/invite and campaign-scoped content APIs,
│   │                       combat live socket, Google sign-in, markdown render / command / export
│   └── utils/             front matter parsing, entry ids, slugs, combat turn rules
├── shared/
│   ├── datatable/         DataTableComponent - read-only tables
│   ├── modal/             ModalService over the CDK Dialog, confirm/prompt/create-entry/condition modals
│   └── right-overlay/     RightOverlayComponent - shared right-side inspector with projected content
├── store/
│   ├── create-api-action.ts
│   ├── auth/              user, campaigns, active campaign, public config
│   ├── campaign-members/  roster, invites, invite preview and acceptance
│   ├── codex/             entries, index, filters, active section, DM preview, help overlay
│   ├── combat/            encounter, turn order, round, saves after every change, live sync
│   └── editor/            draft body, dirty flag, save status, view mode, autosave
└── features/
    ├── auth/              login, email confirmation, forgot password, reset password
    ├── account/           self-service display name, email and password settings
    ├── guest/             demo entry point behind /demo
    ├── invite/            invite preview, registration and join flow
    ├── campaigns/         campaign picker and create form
    ├── members/           roster, role management and DM invite management
    ├── shell/             campaign shell, header, tab bar, sidebar
    ├── section-list/      table and card views with status and tag filters
    ├── entry-detail/      entry header, markdown toolbar, markdown editor
    ├── inventory/         party and per-player items and gold
    ├── combat/            initiative tracker: turn order, rounds, enemies, hit points, conditions
    ├── settings/          DM section settings: visibility, order, icon and field editor
    └── help/              "?" overlay: coloured tutorial dots for the current page

server/
├── src/                   Express app, auth/sessions, MongoDB access, routes (see server/README.md)
├── seed-data/codex/       sample entries as markdown, seeded into MongoDB
├── scripts/               seed, bootstrap (users/campaigns/super admins/passwords) and legacy migration
└── test/                  route specs, run against an in-memory fake collection
```

Public routes are `/login`, `/forgot-password`, `/reset-password/:token`, `/invite/:token`,
`/confirm-email/:token` and `/campaigns`. `/account` requires a session. Everything under
`/campaigns/:campaignSlug` requires a session and campaign access
(membership, or the super-admin flag): the built-in sections `npcs`, `players`, `places`, `organizations`,
`story` and `rules`, plus `inventory`, `combat`, `members`, `maps` and the DM-only
`settings/sections`. The campaign root opens the first visible section.
`/campaigns/:campaignSlug/:section` lists a section and `/:section/:slug` opens an entry. Custom section
ids work the same way. All are bookmarkable and restore the correct tab, sidebar selection and campaign.

## Help overlay

The `?` button left of the search bar opens an overlay that drops a numbered, colour-coded dot on each
feature of the current page (blue navigation, green editing, amber filtering, purple actions). Clicking a
dot, or **Start tour**, opens a short tutorial card; Next/Back (or the arrow keys) step through, Escape or
the backdrop closes it.

Topics live in `features/help/help-topics.ts`, grouped per page (section list, entry, inventory, combat,
section settings)
plus shell topics shown everywhere. Each topic's `id` matches a `data-help="..."` attribute on the element
it points at; topics whose element isn't rendered (e.g. DM-only controls in player view) are skipped. A
spec fails if a topic has no matching `data-help` anchor in any template, or if an anchor has no topic.

## Conventions

Standalone components throughout; signal `input()` / `output()` / `viewChild()`; `inject()` with `readonly`
members; new control flow (`@if`, `@for`, `@switch`); `takeUntilDestroyed()` or the async pipe for
subscriptions; interfaces prefixed `I`; observables suffixed `$`; explicit return types; 4-space indent in
`.ts`, `.html` and `.scss`.

Formatting is owned by Prettier (`.prettierrc.json`): 120-column lines, 4-space indent (2 for JSON, Markdown
and YAML), single quotes, no trailing commas, Angular parser for templates. `pnpm run lint` checks it,
`pnpm run format` applies it. Seed lore in `server/seed-data` and the generated `src/_theme-colors.scss` are
excluded via `.prettierignore`.

All HTTP goes through NgRx effects — no `HttpClient` in a component. API actions are built with
`createApiAction()` so request/success/failure and status tracking come for free. Material Select, Dialog
and Tree are reached only through the shared wrappers; buttons are limited to `mat-button`,
`mat-flat-button` and `mat-icon-button`; loading uses the `pane-is-loading` class rather than a spinner
component.

Tests follow arrange–act–assert, use `fixture.componentRef.setInput()`, `fixture.detectChanges()` and
Jest fake timers — no `fakeAsync`, no `tick`. Child components are mocked with `overrideComponent`.
Coverage is 95% of lines against an 80% floor enforced in `jest.config.js`.

## Theme

Tokens are declared once as `--cdx-*` custom properties on `:root` in `src/styles.scss`; no component
stylesheet hardcodes a hex value. Primary `#97C459`, primary hover `#639922`, on-primary `#173404`,
secondary `#B4B2A9`, surfaces `#1B1D1A` / `#1F211D` / `#232520` / `#2A2D27`. Material sits underneath via
`mat.theme()` with `mat.$green-palette` and `color-scheme: dark`.

## Not built yet

Revision history and conflict resolution, real-time collaboration, offline queueing, the split
editor/preview at ≥1280px, and the sidebar's 64px collapsed mode below 1024px are specified but not
implemented. Sections 12–14 of the spec list the states and breakpoints still to cover.
