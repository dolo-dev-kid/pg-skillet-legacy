// PG Skillet legacy — config. Port = PORT or 3000; db name via
// MONGO_DB_NAME, default 'pg-skillet-legacy' on the shared Tap In
// Atlas cluster.
function envInt(name, fallback) {
  const v = parseInt(process.env[name], 10);
  return Number.isFinite(v) ? v : fallback;
}

const config = {
  port: envInt('PORT', 3000),
  mongoUri: process.env.MONGODB_URI || '',
  mongoDbName: process.env.MONGO_DB_NAME || 'pg-skillet-legacy',
  publicUrl: (process.env.PUBLIC_URL || 'https://pg-skillet-legacy.onrender.com').replace(/\/$/, ''),
};

if (!config.mongoUri) console.warn('[pg-skillet-legacy] WARNING: MONGODB_URI is not set');

module.exports = config;
