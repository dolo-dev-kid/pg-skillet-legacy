# PG Skillet Legacy

Memorial / legacy page for **Joseph Prince George Fuller (PG Skillet)**,
battle rapper from Prince George's County, Maryland, who died November 25,
2026 of cancer.

- Wesley Robinson's (Dolo45) tribute letter to the Fuller family
- The 5 most-watched PG Skillet videos, playable on the page
- The full catalog: **all 102 videos**, oldest first, with search and
  filters — generated programmatically from
  `~/workspace/pg-skillet/pg-skillet-youtube-catalog.md` (Dec 2, 2026).
  Nothing was hand-transcribed. 14 uploads never had full dates released
  by YouTube, so the date shown for those comes from the video's own
  title; one cypher clip has no date anywhere and says so.
- The legacy plan: a PG Skillet legacy app pushing his music, life and
  legacy, with **all proceeds to his children or next of kin**
- Funeral: **Sunday, December 13, 2026**, viewing 1 PM, service 2 PM,
  2000 St John's Church Rd, Charlotte, NC 28215
- A blessings board — visitors leave a name + message for Joe, stored in
  MongoDB (`blessings` collection, db `pg-skillet-legacy`)
- GoFundMe section is a **placeholder on purpose**: the family is
  choosing the right person to receive it. There is no fundraiser link
  yet — do not add one until the family names the person.

## Run

```sh
npm install
MONGODB_URI='mongodb+srv://...' MONGO_DB_NAME=pg-skillet-legacy node server.js
```

- `GET /` — the legacy page
- `GET /health` — `{"ok":true,"db":"connected"|"disconnected","app":"pg-skillet-legacy"}`
- `GET /api/blessings` — blessings, newest first
- `POST /api/blessings` — `{ "name", "message" }`, both required
- `GET /api/memories` — Family Memories, newest first

## Family admin (Seantice Fuller)

Seantice has her own personal admin at **/admin** — she signs in with a
family PIN and can add Family Memories (photos, footage, family films,
stories from the family's phones) and remove blessings that don't belong.

- `GET /admin` — the admin page (PIN login, then the panel)
- `POST /api/admin/login` — `{ "pin" }` → `{ "token" }` (7-day session)
- `GET /api/admin/memories` — memories, newest first (admin only)
- `POST /api/admin/memories` — `{ "title", "text", "contributorName?", "mediaType?", "mediaUrl?" }` (admin only; title + text required; mediaType is `photo`, `video`, or `memory`; mediaUrl optional but must start with http:// or https://)
- `DELETE /api/admin/memories/:id` — admin only
- `GET /api/admin/blessings` — blessings, newest first (admin only)
- `DELETE /api/admin/blessings/:id` — admin only

**No file uploads.** Render's disk is ephemeral and there is no storage
bucket wired up, so memories link out: Seantice pastes a link to the
photo or video from Google Photos, Google Drive, or YouTube. The admin
page says this plainly.

**Env (set on Render before this goes live):**

- `ADMIN_PIN` — the PIN Seantice signs in with. Pick one only Wesley
  and Seantice know. No working default: if it is empty, admin login
  is refused.
- `JWT_SECRET` — fresh random secret for the admin session token.
  Never reuse another app's secret.

The server starts and serves the page even if Mongo is briefly down;
blessings answer with a clear error until the database is back.

## Deploy

Render free web service (Oregon), Node, `npm install` / `node server.js`,
auto-deploy from `main`. Env: `MONGODB_URI` (shared Tap In Atlas
cluster), `MONGO_DB_NAME=pg-skillet-legacy`, `PUBLIC_URL` set to the
Render URL, plus `ADMIN_PIN` and `JWT_SECRET` for the family admin
(see above).
