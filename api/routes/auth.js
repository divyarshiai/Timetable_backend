const express = require('express');
const router = express.Router();
const { getUserModel } = require('../../models/User');
const { getStudentModel } = require('../../models/Student');
const { generateToken } = require('../../utils/jwt');
const { authenticateToken, optionalAuth } = require('../../middleware/auth');

/**
 * Admin Login
 * POST /api/auth/login
 */
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        success: false,
        message: 'Username and password are required'
      });
    }

    const User = getUserModel();
    const user = await User.findOne({ 
      $or: [
        { username: username.toLowerCase() },
        { email: username.toLowerCase() }
      ]
    });

    if (!user || !user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    const isPasswordValid = await user.comparePassword(password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    const token = generateToken(user._id, user.username, user.role);

    res.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Login failed',
      error: error.message
    });
  }
});

/**
 * Student/Teacher Login
 * POST /api/auth/student-login
 */
router.post('/student-login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required'
      });
    }

    const Student = getStudentModel();
    const student = await Student.findOne({ 
      email: email.toLowerCase() 
    });

    if (!student || !student.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    if (!student.password) {
      return res.status(401).json({
        success: false,
        message: 'Password not set. Please contact administrator to set your password.'
      });
    }

    const isPasswordValid = await student.comparePassword(password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    const token = generateToken(student._id, student.email, student.role);

    res.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: student._id,
        name: student.name,
        email: student.email,
        studentId: student.studentId,
        role: student.role
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Login failed',
      error: error.message
    });
  }
});

/**
 * Register Admin
 * POST /api/auth/register
 * Open only while no admin exists (first-time setup). After that an existing
 * admin must be logged in to create another one.
 */
router.post('/register', optionalAuth, async (req, res) => {
  try {
    const { username, email, password } = req.body;

    const User = getUserModel();
    const adminCount = await User.countDocuments({ role: 'admin' });
    if (adminCount > 0 && !(req.user && req.user.role === 'admin')) {
      return res.status(403).json({
        success: false,
        message: 'An admin already exists. Log in as an admin to register another admin.'
      });
    }

    if (!username || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Username, email, and password are required'
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters'
      });
    }

    // Check if this username/email is already taken
    const existingUser = await User.findOne({
      $or: [
        { username: username.toLowerCase() },
        { email: email.toLowerCase() }
      ]
    });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'User already exists'
      });
    }

    const user = await User.create({
      username: username.toLowerCase(),
      email: email.toLowerCase(),
      password,
      role: 'admin'
    });

    const token = generateToken(user._id, user.username, user.role);

    res.status(201).json({
      success: true,
      message: 'Admin registered successfully',
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Registration failed',
      error: error.message
    });
  }
});

/**
 * Change password (admin, student, or teacher)
 * POST /api/auth/change-password
 * Requires: Authorization: Bearer <token>
 * Body: { currentPassword, newPassword }
 */
router.post('/change-password', authenticateToken, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Current password and new password are required'
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 6 characters'
      });
    }

    const userId = req.user && req.user._id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'User not found in request context'
      });
    }

    const User = getUserModel();
    let account = await User.findById(userId);

    // If not an admin user, try student/teacher
    if (!account) {
      const Student = getStudentModel();
      account = await Student.findById(userId);
    }

    if (!account || account.isActive === false) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or inactive user'
      });
    }

    const isPasswordValid = await account.comparePassword(currentPassword);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect'
      });
    }

    account.password = newPassword;
    await account.save();

    return res.json({
      success: true,
      message: 'Password updated successfully'
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Error updating password',
      error: error.message
    });
  }
});

module.exports = router;
