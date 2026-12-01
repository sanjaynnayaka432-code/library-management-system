const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'librax_super_secret_jwt_key_2026_modern_production';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

if (!process.env.JWT_SECRET) {
  console.warn('[Security] Warning: JWT_SECRET environment variable is not set; using fallback key.');
}

const generateToken = (payload) => {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
};

const verifyToken = (token) => {
  return jwt.verify(token, JWT_SECRET);
};

module.exports = {
  generateToken,
  verifyToken
};
