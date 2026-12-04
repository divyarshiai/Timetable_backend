const jwt = require('jsonwebtoken');
const { getUserModel } = require('../models/User');
const { getStudentModel } = require('../models/Student');
const { getJwtSecret } = require('../utils/jwt');

/**
 * Verify JWT token and authenticate user (admin, student, or teacher)
 */
async function authenticateToken(req, res, next) {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Access token required. Please provide token in Authorization header.'
      });
    }

    const jwtSecret = getJwtSecret();
    
    try {
      const decoded = jwt.verify(token, jwtSecret);
      
      // Try to find in User model (admin) first
      const User = getUserModel();
      let user = await User.findById(decoded.userId).select('-password');
      
      // If not found in User, try Student model (student/teacher)
      if (!user) {
        const Student = getStudentModel();
        const student = await Student.findById(decoded.userId).select('-password');
        if (student && student.isActive) {
          // Convert student to user-like object for consistency
          user = {
            _id: student._id,
            email: student.email,
            name: student.name,
            role: student.role,
            studentId: student.studentId
          };
        }
      }
      
      if (!user || (user.isActive === false)) {
        return res.status(401).json({
          success: false,
          message: 'Invalid or inactive user'
        });
      }

      req.user = user;
      next();
    } catch (error) {
      return res.status(403).json({
        success: false,
        message: 'Invalid or expired token'
      });
    }
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Authentication error',
      error: error.message
    });
  }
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
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (token) {
      const jwtSecret = getJwtSecret();
      try {
        const decoded = jwt.verify(token, jwtSecret);
        
        // Try User model first (admin)
        const User = getUserModel();
        let user = await User.findById(decoded.userId).select('-password');
        
        // If not found, try Student model (student/teacher)
        if (!user) {
          const Student = getStudentModel();
          const student = await Student.findById(decoded.userId).select('-password');
          if (student && student.isActive) {
            user = {
              _id: student._id,
              email: student.email,
              name: student.name,
              role: student.role,
              studentId: student.studentId
            };
          }
        }
        
        if (user && (user.isActive !== false)) {
          req.user = user;
        }
      } catch (error) {
        // Ignore token errors for optional auth
      }
    }
    next();
  } catch (error) {
    next();
  }
}

module.exports = {
  authenticateToken,
  requireAdmin,
  requireTeacher,
  requireAdminOrTeacher,
  optionalAuth
};
