const jwt = require('jsonwebtoken');
const { getUserModel } = require('../models/User');
const { getStudentModel } = require('../models/Student');
const { getJwtSecret } = require('../utils/jwt');

/**
 * Resolve a JWT to a normalized user, or null.
 * Shared by REST middleware and Socket.IO auth.
 * Shape: { _id, id, role, name, email, username?, model: 'User'|'Student', studentId? }
 */
async function resolveUserFromToken(token) {
  if (!token) return null;
  let decoded;
  try {
    decoded = jwt.verify(token, getJwtSecret());
  } catch (e) {
    return null;
  }
  const User = getUserModel();
  const admin = await User.findById(decoded.userId).select('-password').lean();
  if (admin) {
    if (admin.isActive === false) return null;
    return {
      _id: admin._id, id: String(admin._id), role: admin.role === 'admin' ? 'admin' : 'user',
      name: admin.name || admin.username, username: admin.username, email: admin.email, model: 'User'
    };
  }
  const Student = getStudentModel();
  const student = await Student.findById(decoded.userId).select('-password').lean();
  if (!student || student.isActive === false) return null;
  return {
    _id: student._id, id: String(student._id), role: student.role, name: student.name,
    email: student.email, studentId: student.studentId, model: 'Student',
    scheme: student.scheme || null, homeSection: student.homeSection || null
  };
}

function bearerToken(req) {
  const authHeader = req.headers['authorization'];
  return authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
}

/**
 * Verify JWT token and authenticate user (admin, student, or teacher)
 */
async function authenticateToken(req, res, next) {
  try {
    const token = bearerToken(req);
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Access token required. Please provide token in Authorization header.'
      });
    }
    const user = await resolveUserFromToken(token);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired token'
      });
    }
    req.user = user;
    next();
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Authentication error',
      error: error.message
    });
  }
}

/**
 * Allow only the given roles
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (req.user && roles.includes(req.user.role)) return next();
    return res.status(403).json({ success: false, message: `Requires role: ${roles.join(' or ')}` });
  };
}

/**
 * Check if user is admin
 */
function requireAdmin(req, res, next) {
  if (req.user && req.user.role === 'admin') {
    next();
  } else {
    return res.status(403).json({
      success: false,
      message: 'Admin access required'
    });
  }
}

/**
 * Check if user is teacher
 */
function requireTeacher(req, res, next) {
  if (req.user && req.user.role === 'teacher') {
    next();
  } else {
    return res.status(403).json({
      success: false,
      message: 'Teacher access required'
    });
  }
}

/**
 * Check if user is admin or teacher
 */
function requireAdminOrTeacher(req, res, next) {
  if (req.user && (req.user.role === 'admin' || req.user.role === 'teacher')) {
    next();
  } else {
    return res.status(403).json({
      success: false,
      message: 'Admin or teacher access required'
    });
  }
}

/**
 * Optional authentication - doesn't fail if no token
 */
async function optionalAuth(req, res, next) {
  try {
    const user = await resolveUserFromToken(bearerToken(req));
    if (user) req.user = user;
  } catch (e) {
    // ignore
  }
  next();
}

module.exports = {
  resolveUserFromToken,
  requireRole,
  authenticateToken,
  requireAdmin,
  requireTeacher,
  requireAdminOrTeacher,
  optionalAuth
};
