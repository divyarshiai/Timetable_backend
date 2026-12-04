const express = require('express');
const router = express.Router();
const { authenticateToken, requireAdmin } = require('../../middleware/auth');
const { loadSchedulerData, triggerCheck, getSchedulerState } = require('../../notificationScheduler');
const { sendBulkNotifications } = require('../../emailService');
const { initializeEmailService } = require('../../emailService');

/**
 * Trigger notification check manually
 * POST /api/notifications/check
 * Requires: Admin authentication
 * 
 * This endpoint checks for classes starting in the next 24 hours
 * and sends notifications to enrolled students. Each notification
 * is only sent once per class per day.
 */
router.post('/check', authenticateToken, requireAdmin, async (req, res) => {
  try {
    // Ensure email service is initialized
    try {
      await initializeEmailService();
    } catch (emailError) {
      return res.status(500).json({
        success: false,
        message: 'Email service not configured. Please set SENDGRID_API_KEY and SENDGRID_FROM_EMAIL in .env file',
        error: emailError.message
      });
    }

    // Load/refresh scheduler data from MongoDB
    try {
      await loadSchedulerData();
    } catch (loadError) {
      return res.status(500).json({
        success: false,
        message: 'Failed to load timetable and enrollment data',
        error: loadError.message
      });
    }

    // Trigger the notification check
    const startTime = new Date();
    
    // Call the trigger function
    await triggerCheck(sendBulkNotifications);

    const endTime = new Date();
    const duration = endTime - startTime;

    res.json({
      success: true,
      message: 'Notification check completed successfully',
      data: {
        timestamp: startTime.toISOString(),
        duration: `${duration}ms`,
        notificationWindow: '24 hours',
        message: 'Check completed. If any classes were found starting in the next 24 hours, notifications have been sent to enrolled students. Each notification is sent only once per class per day.'
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Error during notification check',
      error: error.message
    });
  }
});

/**
 * Get notification system status
 * GET /api/notifications/status
 * Requires: Admin authentication
 */
router.get('/status', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const state = getSchedulerState();
    
    res.json({
      success: true,
      data: {
        timetableEntries: state.timetable ? state.timetable.length : 0,
        enrollments: state.enrollments ? state.enrollments.length : 0,
        currentDay: state.currentDay,
        dayName: ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][state.currentDay] || 'Unknown',
        emailServiceConfigured: !!process.env.SENDGRID_API_KEY
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Error getting notification status',
      error: error.message
    });
  }
});

/**
 * Test email service
 * POST /api/notifications/test-email
 * Body: { email: "test@example.com" }
 * Requires: Admin authentication
 */
router.post('/test-email', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Email address is required'
      });
    }

    // Ensure email service is initialized
    try {
      await initializeEmailService();
    } catch (emailError) {
      return res.status(500).json({
        success: false,
        message: 'Email service not configured. Please set SENDGRID_API_KEY and SENDGRID_FROM_EMAIL in .env file',
        error: emailError.message
      });
    }

    // Create test data
    const testStudent = {
      name: 'Test User',
      email: email,
      studentId: 'TEST001'
    };

    const testClass = {
      courseCode: 'TEST101',
      courseName: 'Test Class',
      day: 1, // Monday
      time: {
        start: {
          hour: new Date().getHours(),
          minute: new Date().getMinutes() + 30
        },
        end: {
          hour: new Date().getHours(),
          minute: new Date().getMinutes() + 90
        }
      },
      room: 'Test Room 101',
      instructor: 'Test Instructor',
      semester: 'SPRING-2026'
    };

    // Send test email
    const { sendClassReminder } = require('../../emailService');
    const result = await sendClassReminder(testStudent, testClass);

    if (result.success) {
      res.json({
        success: true,
        message: 'Test email sent successfully!',
        data: {
          to: email,
          messageId: result.messageId
        }
      });
    } else {
      res.status(500).json({
        success: false,
        message: 'Failed to send test email',
        error: result.error
      });
    }
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Error sending test email',
      error: error.message
    });
  }
});

module.exports = router;

