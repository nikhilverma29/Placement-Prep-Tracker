# PrepSquad — Shared Placement Prep Tracker

A fast, zero-friction daily placement preparation tracker built for **Nikhil**, **Rohit**, and **Aman** (customizable anytime), backed by Node.js, Express, and a local SQLite (`sql.js`) database.

## The 7 Daily Prep Pillars
1. **DSA** — Daily target of **3 questions/day** (editable) with clickable step segments, quick counters, remaining/hit indicator, and an optional problem logger (`LeetCode`, `GFG`, `Codeforces`, `CodeStudio`, `HackerRank`, `Other`).
2. **Job Apply** — Daily minimum of **10 applications/day** (editable) with `+1` / `+5` / target shortcuts, remaining/hit indicator, and an optional company & role pipeline tracker.
3. **Projects** — Daily completion check, quick time pills (`30m`, `1h`, `2h`, `3h`, or custom minutes), and a shared Projects board.
4. **Logical Reasoning & Aptitude** — Daily completion check and quick question count pills (`10 Qs`, `20 Qs`, `30 Qs`, or custom).
5. **Communication** — Daily completion check and quick practice duration pills (`15m`, `30m`, `45m`, `60m`, or custom).
6. **Core Subjects** — Daily completion check and clickable subject tags (`OS`, `DBMS`, `CN`, `OOPs`, `SQL`, `Linux`).
7. **System Design** — Daily completion check and track tags (`HLD`, `LLD`, `Patterns`, `Case Study`).

## Current UI & Views
- **High-Contrast Fluid Layout & Theme Support**: Uses a `92.5rem`-wide responsive layout tuned to a comfortable `14.4px` desktop root scale (`15.5px` on mobile) so everything fits cleanly at 100% laptop zoom, with frosted glass navigation, high-contrast warm light mode & obsidian dark mode (`color-scheme` aware with distinct `--bg-control` chips and `--bg-track` bars), **Plus Jakarta Sans** + **JetBrains Mono** typography, and hairline dividers without heavy nested boxes.
- **Today** (`src/components/TodayTracker.jsx`):
  - **Compact 2-Column Desktop Workspace**: Daily targets (`DSA` and `Job Apply`), `0/7` progress bar, date navigation (with a `5:00 AM IST` late-night grace window before locking past dates for all members), and the 5-pillar hairline checklist (with `Done` badges and subtle green row tints for completed items) fit cleanly on desktop without per-pillar note clutter on the left; sticky live **Squad Today** rail (showing all 3 friends' scores, streaks, and quick switching) plus the single optional **Daily Reflection** textarea on the right.
  - Instant optimistic updates on counters/toggles and debounced auto-save on Daily Reflection.
- **Squad** (`src/components/SquadBoard.jsx`):
  - Unified 3-friend weekly leaderboard strip, side-by-side daily breakdown table across all 7 pillars, and a clickable **30-Day Rhythm** rounded-square heatmap with a fluid shared hover activity card to inspect any past date.
- **Projects & Jobs** (`src/components/LogsWorkspace.jsx`):
  - Filterable across all 3 friends (`All 3 Friends` or individual) with a collapsible composer drawer (`New project`, `Add application`, `Add DSA problem`), project progress sliders & status updates (`Planning`, `In Progress`, `Deployed`, `Completed`), job pipeline status updates (`Applied`, `OA`, `Interview`, `Offer`, `Rejected`), and DSA problem history.
- **Settings** (`src/components/SettingsView.jsx`):
  - 2-column layout for squad targets (`Squad Name`, `Daily DSA Goal`, `Daily Job Apply Minimum`), 1-click full JSON backup download (`/api/export`), and per-friend display names, accent colors, email reminder settings (email input and **Save email**—reminders stay active once saved and cannot be toggled off or cleared to blank), and optional 4-digit PIN locks (`src/components/PinModal.jsx`).

## Automated Daily Email Reminders & `7/7` Celebration
- **Personal-Only Emails**: Each member receives only their own remaining/completed pillars and streak—never other friends' names, counts, or progress.
- **4 Daily Slots (`Asia/Kolkata`)**: `12:30` (Midday Check-in), `17:00` (5 PM Push), `21:00` (9 PM Wrap-Up), and `23:30` (11:30 PM Last Call), triggered via `POST /api/reminders/run`.
- **Immediate `7/7` Celebration & Pause**: Hitting `7/7` for today immediately sends a `congrats_7_7` email once and skips all remaining reminder slots for the rest of that day. Deduplicated in SQLite (`reminder_sends`).
- **Environment Variables**:
  - `EMAIL_WEBHOOK_URL` — Google Apps Script Web App HTTPS URL (receives `{ secret, to, subject, text, html, senderName }`)
  - `EMAIL_WEBHOOK_SECRET` — Shared secret validated by your Apps Script webhook
  - `REMINDER_SECRET` — Secret required via `x-reminder-secret` or `Authorization: Bearer <secret>` when triggering `POST /api/reminders/run`
  - `APP_URL` — Public tracker URL included in email CTAs (defaults to the Railway URL)
  - `REMINDER_TIMEZONE` — IANA timezone for slots and today check (defaults to `Asia/Kolkata`)

## Security & Sync Model
- All 3 friends can view each other's progress freely.
- Each friend can optionally protect edits on their profile with a **4-digit PIN**, hashed with `scrypt` + per-member salt and verified via HMAC-signed `x-member-token` headers (`server/auth.js`).
- Dates are tracked authoritatively in `Asia/Kolkata` (`IST`), allowing late-night updates for yesterday until **5:00 AM IST**, after which past dates are read-only for everyone.

## Tech Stack & Project Structure
- **Frontend**: React 19, Vite 6, Tailwind CSS v4, Lucide icons (`src/`)
- **Backend**: Express 4 + `sql.js` WASM SQLite persisted atomically to `data/tracker.sqlite` (`server/`)
- **Shared Scoring & Rules**: `shared/prepPillars.js`

```text
server/
  app.js          # REST API (/api/bootstrap, /api/logs, /api/dsa, /api/jobs, /api/projects, /api/members, /api/reminders/run, /api/settings, /api/export)
  auth.js         # scrypt PIN hashing + HMAC token verification
  db.js           # sql.js SQLite schema, idempotent migrations, initial seeding, atomic file persistence
  index.js        # HTTP server + static serving for dist/
  reminders.js    # Webhook mailer, IST timezone slot inference, and personal reminder/celebration templates
shared/
  prepPillars.js  # Shared 7-pillar definitions, targets, date helpers, and daily score calculation
src/
  App.jsx         # App shell, navigation, theme toggle, PIN flow, state sync
  index.css       # High-contrast light/dark theme tokens, control chips, and hairline utilities
  lib/
    api.js        # Fetch client with x-member-token management
    date.js       # Local YYYY-MM-DD formatting helpers
  components/
    TodayTracker.jsx
    SquadBoard.jsx
    LogsWorkspace.jsx
    SettingsView.jsx
    PinModal.jsx
tests/
  api.test.js     # Automated scoring, SQLite persistence/migrations, PIN auth, export, and reminder tests
```

## Running Locally

### Development Mode (Hot Reload)
```bash
npm install
npm run dev
```
- Frontend (Vite): `http://localhost:5173`
- Backend API: `http://localhost:3001`

### Production Mode (Single Server)
```bash
npm run build
npm start
```
Serves both the compiled React frontend (`dist/`) and the REST API on `http://localhost:3001` (or `process.env.PORT`).

### Running Tests
```bash
npm test
```

## Live Deployment & Sharing With Friends
- **Live URL (Railway)**: https://placement-prep-tracker-production.up.railway.app
- **Railway Persistent Storage**: Attach a Railway **Volume** mounted at `/data` and set environment variable `DATA_DIR=/data` so `tracker.sqlite` persists across redeploys.
- **Same Wi-Fi / LAN**: Run `npm run build` and `npm start`, then share `http://<your-local-ip>:3001` with Nikhil, Rohit, and Aman.
- **Other Cloud Hosts (Fly.io / Render Starter)**:
  - Build command: `npm install && npm run build`
  - Start command: `npm start`
  - Mount a persistent disk/volume and set `DATA_DIR=/path/to/persistent/disk` (or `DB_PATH`) so `tracker.sqlite` persists across redeploys.
