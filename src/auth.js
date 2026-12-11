// PG Skillet legacy — family admin auth.
// Three personal PINs sign in at /admin and get a JWT admin session
// (7 days): ADMIN_PIN for Seantice Fuller (head administrator),
// OWNER_PIN for Wesley (Dolo45, owner — his own way in to tweak and
// debug), and DAMO_PIN for Damo (Joe's wife, family administrator —
// she runs his Facebook page). Any PIN can change without locking the
// others out. There is no username, no Tap In link-up — this page is
// for the family, not for Dolo45's apps. The PINs and the token are
// never logged.
const jwt = require('jsonwebtoken');
const config = require('./config');

function adminEnabled() {
  return Boolean(config.adminPin);
}

function ownerEnabled() {
  return Boolean(config.ownerPin);
}

function damoEnabled() {
  return Boolean(config.damoPin);
}

// Returns the role a PIN unlocks: 'family-admin' (Seantice),
// 'owner' (Wesley), 'family-admin-damo' (Damo), or null. A wrong PIN
// and an unset PIN both return null — never say which one it was.
function checkPin(pin) {
  if (!pin) return null;
  if (config.adminPin && pin === config.adminPin) return 'family-admin';
  if (config.ownerPin && pin === config.ownerPin) return 'owner';
  if (config.damoPin && pin === config.damoPin) return 'family-admin-damo';
  return null;
}

function signAdminToken(who) {
  return jwt.sign(
    { admin: true, who: who || 'family-admin' },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn },
  );
}

function verifyAdminToken(token) {
  const payload = jwt.verify(token, config.jwtSecret);
  if (!payload || payload.admin !== true) throw new Error('Not an admin token');
  return payload;
}

// Required admin auth: local admin session JWT. 401 when missing,
// invalid, or expired. Never reveals why.
function requireAdmin(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Admin login required' });
    verifyAdminToken(token);
    return next();
  } catch (e) {
    return res.status(401).json({ error: 'Admin login required' });
  }
}

module.exports = { adminEnabled, ownerEnabled, damoEnabled, checkPin, signAdminToken, verifyAdminToken, requireAdmin };
