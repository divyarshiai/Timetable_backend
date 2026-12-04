const jwt = require('jsonwebtoken');

/**
 * Read the JWT signing secret. There is deliberately no fallback: a default
 * secret would let anyone forge admin tokens.
 */
function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be set in .env and be at least 32 characters long');
  }
  return secret;
}

/**
 * Generate JWT token for user
 */
function generateToken(userId, username, role = 'admin') {
  const expiresIn = process.env.JWT_EXPIRES_IN || '7d';

  return jwt.sign(
    {
      userId,
      username,
      role
    },
    getJwtSecret(),
    { expiresIn }
  );
}

/**
 * Verify JWT token
 */
function verifyToken(token) {
  try {
    return jwt.verify(token, getJwtSecret());
  } catch (error) {
    throw new Error('Invalid or expired token');
  }
}

module.exports = {
  getJwtSecret,
  generateToken,
  verifyToken
};
