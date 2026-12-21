# LumoraClear Admin

Internal admin site for LumoraClear: a read-only database browser and a
read/write color-scheme editor, styled to match the mobile/web app's design
system.

- `backend/` — Express API, connects to Supabase via the server-side
  `@supabase/supabase-js` client (using the `service_role`/secret key, which
  bypasses RLS). Login checks email + password against `users` directly and
  only lets `role` `Admin`/`Developer` accounts in.
- `frontend/` — Vite + React + TypeScript SPA. Talks only to the backend API,
  never to Supabase directly.

## Setup

**Backend**

```
cd backend
cp .env.example .env
# fill in SUPABASE_URL + SUPABASE_SECRET_KEY (Supabase dashboard -> Project
# Settings -> Data API / API Keys) and SESSION_SECRET
npm install
npm run dev   # http://localhost:4000
```

`SUPABASE_SECRET_KEY` is the `service_role` key — it bypasses Row Level
Security, so it must only ever live in `backend/.env` (gitignored), never in
the frontend or a committed file.

**Frontend**

```
cd frontend
cp .env.example .env
npm install
npm run dev   # http://localhost:5173, proxies /api/* to localhost:4000
```

Log in with an existing LumoraClear account whose `role` is `Admin` or
`Developer` — any other role (or wrong credentials) is rejected.

## Pages

Every search box also takes dates and times in your own time zone: `12/20/2026`,
`12/20`, `1:30`, `1:30 PM`, `1pm`, or both together (`backend/src/when.js`).

Lists load 25 at a time as you scroll. Search runs on the server, over all
records (the latest 1,000 commits on Updates). Names, emails and phone numbers
are stored encrypted, so they can't be searched; a full email address does find
its user, by hash.

- **Logs** (`/logs`) — audit trail grouped by day, with errors and notes shown
  inline. The Admin activity tab shows only what was done on this site: logins,
  pages and tabs opened, records viewed and changes saved.
- **Health** (`/health`, read-only) — two tabs. Endpoints shows each API
  endpoint with its request count, failures, response codes and timing (from
  `request_stats`). Call log is a live list of individual requests with status
  and message (from `request_logs`); click an endpoint to see only its calls.
- **Edit** (`/edit`, read/write) — the app itself in a phone frame. Click text,
  a button or a box in it to change its wording, colors, box style or position;
  everything is also listed under All settings. Click an icon, logo or picture
  to swap it for another icon or an upload (stored in `app_image`, loaded by the
  app from its own server). Edits show in the preview right
  away. Save draft keeps them for later, Publish sends them to the app, and Older
  versions brings an earlier publish back. Clicking in the preview needs
  `app/Context/AdminEditBridge.tsx` in the LumoraClear app; without it, only the
  list works. What can be edited is listed in `frontend/src/config/editor.ts`.
- **Updates** (`/updates`) — recent commits for each repo, from every branch or
  one at a time. Commits not yet in main are labelled with their branch.
- **Website** (`/website`, read-only) — three tabs for lumoraclear.com. Updates
  lists commits from the LumoraClear repo. Compliance checks every page linked
  from the home page against WCAG 2.2 A and AA: the backend fetches the pages
  and the browser runs axe-core on each in a sandboxed frame, at computer and
  phone size. Rules a scan can't settle are listed with what to check by hand.
  SEO checks each page's HTML as search engines first get it (title,
  description, main address, link previews and more) plus robots.txt, the
  sitemap and redirects (`frontend/src/config/seo.ts`). Page speed comes from
  Google PageSpeed Insights and needs `PAGESPEED_API_KEY` (see `.env.example`).
- **Database** (`/database`, read-only) — pick a table to page through its live
  records (wide tables wrap into blocks; select one to see it in full) or switch to Columns for type, required,
  and foreign-key details. Table list is defined in
  `backend/src/schema/tables.js`, mirroring `backend/models/*.js` in the main
  LumoraClear repo — update it by hand if a model changes.

## Security

- `SESSION_SECRET` signs the login cookie. In production the server won't start
  with fewer than 32 characters. Changing it logs every admin out.
- Sessions end after 12 hours, on logout, when the password changes or when the
  Admin/Developer role is removed (within 30 seconds).
- Five wrong passwords lock an account for 15 minutes, shared with the app.
- Logins, record views and changes are saved to `audit_logs` as `ADMIN_...`.
- `ENCRYPTION_KEY` (optional, the app's own) lets Admin activity show admins'
  names. Only admin and developer names are decrypted; without it, roles show.
- Columns marked `secret: true` in `backend/src/schema/tables.js` never leave the
  server. Columns missing from that file aren't returned either.

## Deployment (Vercel + Render)

The frontend calls relative `/api/...` paths, not the Render URL directly —
`vite.config.ts` proxies those in dev, and `frontend/vercel.json` rewrites
them to Render in production. This keeps the API same-origin from the
browser's point of view, which matters: the session cookie would otherwise be
a cross-site cookie (Vercel domain calling Render domain directly), and iOS
Safari/Chrome (both WebKit) block those by default — that's what broke mobile
login before this was added. Don't set `VITE_API_BASE_URL` on Vercel; leaving
it unset is what makes the proxy path used.

If `frontend/vercel.json`'s hardcoded Render URL ever changes (e.g. renamed
service), update it there.

## Notes

- All table names queried by the backend come from a fixed whitelist
  (`TABLES` in `backend/src/schema/tables.js`) — the `:key` route param is
  looked up against it, never passed straight into `supabase.from()`.
- Login hashes the typed email with the same `sha256(lowercase+trim)` scheme
  the main backend uses for `email_hash` (the only way to find a user, since
  email is stored encrypted), then checks the password with `bcryptjs`
  against `passwordHash`. Social-login-only accounts (`passwordHash` null)
  can't log in here. This is a session cookie per browser, not a JWT — fine
  for this internal tool's scale.
- `npm audit` flags `react-router-dom` and `esbuild`/`vite` dev-server
  advisories; neither applies here (no SSR/RSC/data-router usage, and the
  esbuild issue only affects `vite dev`, not the built app) — revisit if that
  changes.
