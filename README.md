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

The server starts and serves the page even if Mongo is briefly down;
blessings answer with a clear error until the database is back.

## Deploy

Render free web service (Oregon), Node, `npm install` / `node server.js`,
auto-deploy from `main`. Env: `MONGODB_URI` (shared Tap In Atlas
cluster), `MONGO_DB_NAME=pg-skillet-legacy`, `PUBLIC_URL` set to the
Render URL.
