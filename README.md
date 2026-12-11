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

## Family admin (Seantice Fuller, Damo, and Wesley)

Seantice (head administrator), Damo (PG Skillet's wife, Family
Administrator — Damo), and Wesley (owner, Dolo45) each have their own
PIN for the personal admin at **/admin**. Each signs in with their own
PIN and can add Family Memories (photos, footage, family films,
stories from the family's phones), remove blessings that don't belong,
and edit the support links for Damo and the kids.

- `GET /admin` — the admin page (PIN login, then the panel)
- `POST /api/admin/login` — `{ "pin" }` → `{ "token" }` (7-day session)
- `GET /api/admin/memories` — memories, newest first (admin only)
- `POST /api/admin/memories` — `{ "title", "text", "contributorName?", "mediaType?", "mediaUrl?" }` (admin only; title + text required; mediaType is `photo`, `video`, or `memory`; mediaUrl optional but must start with http:// or https://). The admin panel's "Add a video or memory" form is link-based: Damo or Seantice pastes a YouTube, Facebook, Google Photos, or Google Drive link. On the public page a video memory with a YouTube link plays inline as an embed; other video links open where they live. No add controls exist on the public page — adding is admin-only.
- `DELETE /api/admin/memories/:id` — admin only
- `GET /api/admin/blessings` — blessings, newest first (admin only)
- `DELETE /api/admin/blessings/:id` — admin only

**Support Damo & the Kids** — the public page has a support section
(`#support`) backed by the `support_links` collection. It starts
empty and only ever shows what Damo (or Seantice, or Wesley) fills in
on /admin: Cash App, Zelle, Venmo, PayPal, Apple Pay, and up to 5
crypto wallets. No handle, tag, or address is invented — every field
starts blank.

- `GET /api/support` — public, only the methods that are set
- `GET /api/admin/support` — admin only, full saved values
- `PUT /api/admin/support` — admin only; text fields ≤200 chars,
  crypto ≤5 entries, no `<` or `>`; a PUT without a `crypto` key
  keeps the saved wallets

**Tap In sync** — when the page gets a new blessing, a new family
memory, or a real change to the support links, a pending item is
queued in Mongo (`tapin_sync`). The daily Tap In run reads the queue
and posts each item to the Tap In Feed as Dolo45, then marks it
posted with the item's claim token. The admin panel also has a
"Queue for Tap In" form for one-off announcements (tribute or
funeral updates). This server never posts to Tap In itself and holds
no Tap In credentials.

- `GET /api/tapin-sync` — pending items, oldest first (public; the
  text is already public on the page; the claimToken only marks that
  one item posted)
- `POST /api/tapin-sync/:id/ack` — `{ "claimToken" }` marks one
  pending item posted (wrong token or already-posted item → 404)
- `GET /api/admin/tapin-sync` — the queue, newest first (admin only)
- `POST /api/admin/tapin-sync/announce` — `{ "text", "url?" }`
  (admin only)

**No file uploads.** Render's disk is ephemeral and there is no storage
bucket wired up, so memories link out: Seantice pastes a link to the
photo or video from Google Photos, Google Drive, or YouTube. The admin
page says this plainly.

**Env (set on Render before this goes live):**

- `ADMIN_PIN` — the PIN Seantice signs in with. Pick one only Wesley
  and Seantice know. No working default: if it is empty, admin login
  is refused.
- `DAMO_PIN` — the PIN Damo signs in with (6-digit numeric, same
  format as the other PINs). If it is empty, Damo's login is refused
  and the other two keep working.
- `OWNER_PIN` — Wesley's own PIN at /admin.
- `JWT_SECRET` — fresh random secret for the admin session token.
  Never reuse another app's secret.

The server starts and serves the page even if Mongo is briefly down;
blessings answer with a clear error until the database is back.

## Deploy

Render free web service (Oregon), Node, `npm install` / `node server.js`,
auto-deploy from `main`. Env: `MONGODB_URI` (shared Tap In Atlas
cluster), `MONGO_DB_NAME=pg-skillet-legacy`, `PUBLIC_URL` set to the
Render URL, plus `ADMIN_PIN`, `DAMO_PIN`, `OWNER_PIN`, and
`JWT_SECRET` for the family admin (see above).
