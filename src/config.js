// PG Skillet legacy — config. Port = PORT or 3000; db name via
// MONGO_DB_NAME, default 'pg-skillet-legacy' on the shared Tap In
// Atlas cluster.
//
// Family admin (Seantice Fuller, head administrator): ADMIN_PIN is
// the personal PIN she signs in with at /admin. OWNER_PIN is
// Wesley's own (Dolo45) way in to tweak and debug — a separate PIN,
// so either one can change without locking the other out. DAMO_PIN
// is Damo's (Joe's wife) personal PIN — she runs his Facebook page
// and is a family administrator too, so she can add memories, remove
// blessings, and edit the support links for her and the kids. There is
// NO working default — if a PIN is unset, that login is refused
// outright (see src/auth.js).
// JWT_SECRET signs the admin session token; set a fresh random one in
// production, never reuse another app's secret.
function envInt(name, fallback) {
  const v = parseInt(process.env[name], 10);
  return Number.isFinite(v) ? v : fallback;
}

const config = {
  port: envInt('PORT', 3000),
  mongoUri: process.env.MONGODB_URI || '',
  mongoDbName: process.env.MONGO_DB_NAME || 'pg-skillet-legacy',
  publicUrl: (process.env.PUBLIC_URL || 'https://pg-skillet-legacy.onrender.com').replace(/\/$/, ''),
  adminPin: process.env.ADMIN_PIN || '',
  ownerPin: process.env.OWNER_PIN || '',
  damoPin: process.env.DAMO_PIN || '',
  jwtSecret: process.env.JWT_SECRET || 'pg-skillet-legacy-dev-secret-change-me',
  jwtExpiresIn: '7d',
};

if (!config.mongoUri) console.warn('[pg-skillet-legacy] WARNING: MONGODB_URI is not set');
if (!config.adminPin) console.warn('[pg-skillet-legacy] WARNING: ADMIN_PIN is not set — family admin login is disabled until Wesley sets one');
if (!config.ownerPin) console.warn('[pg-skillet-legacy] WARNING: OWNER_PIN is not set — owner login is disabled until Wesley sets one');
if (!config.damoPin) console.warn('[pg-skillet-legacy] WARNING: DAMO_PIN is not set — Damo login is disabled until Wesley sets one');
if (config.jwtSecret === 'pg-skillet-legacy-dev-secret-change-me') {
  console.warn('[pg-skillet-legacy] WARNING: using dev JWT_SECRET — set a real one in production');
}

module.exports = config;
