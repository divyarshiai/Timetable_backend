const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { authenticateToken, requireAdmin } = require('../../middleware/auth');
const { 
  saveEnrollments, 
  getStudentTimetable,
  getTeacherTimetable,
  getAllStudents,
  getCourseEnrollments 
} = require('../../services/mongoDataService');
const { parseStudentEnrollments } = require('../../excelParser');

// Configure multer for file uploads
const uploadsDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['.xlsx', '.xls', '.csv'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedTypes.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only Excel files (.xlsx, .xls, .csv) are allowed.'));
    }
  }
});

/**
 * Upload students from Excel file
 * POST /api/students/upload
 * Requires: Admin authentication, multipart/form-data with 'file' field
 */
router.post('/upload', authenticateToken, requireAdmin, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Excel file is required. Upload file with field name "file"'
      });
    }

    // Parse Excel file
    const { loadWorkbook } = require('../../excelParser');
    await loadWorkbook(req.file.path);
    const enrollmentsData = await parseStudentEnrollments();

    if (enrollmentsData.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No student enrollment data found in Excel file'
      });
    }

    // Save to database
    const results = await saveEnrollments(enrollmentsData);

    res.json({
      success: true,
      message: `Students uploaded successfully`,
      data: {
        totalEntries: enrollmentsData.length,
        saved: results.saved,
        errors: results.errors,
        errorsList: results.errorsList,
        // Shown once: hand these to the users and ask them to change their password
        newAccounts: results.newAccounts
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Error uploading students',
      error: error.message
    });
  } finally {
    // Don't keep uploaded files (they contain student data) on disk
    if (req.file && req.file.path) {
      fs.promises.unlink(req.file.path).catch(() => {});
    }
  }
});

/**
 * Work out whose timetable to return.
 * Students and teachers only ever get their own. Admins may ask for anyone's
 * with ?email=. Returns null (and sends the error) if the request is not allowed.
 */
function resolveTimetableEmail(req, res, expectedRole) {
  if (req.user.role === 'admin') {
    if (!req.query.email) {
      res.status(400).json({
        success: false,
        message: 'Admins must pass ?email=<address> to view someone else\'s timetable'
      });
      return null;
    }
    return String(req.query.email);
  }

  if (req.user.role !== expectedRole) {
    res.status(403).json({
      success: false,
      message: `Only a ${expectedRole} or an admin can use this endpoint`
    });
    return null;
  }

  if (req.query.email && String(req.query.email).toLowerCase() !== String(req.user.email).toLowerCase()) {
    res.status(403).json({
      success: false,
      message: 'You can only view your own timetable'
    });
    return null;
  }

  return req.user.email;
}

/**
 * Get a student's timetable (classes for enrolled courses)
 * GET /api/students/timetable
 * Requires: Authentication. Students get their own; admins pass ?email=...
 */
router.get('/timetable', authenticateToken, async (req, res) => {
  try {
    const email = resolveTimetableEmail(req, res, 'student');
    if (!email) return;

    const timetable = await getStudentTimetable(email);

    res.json({
      success: true,
      data: timetable
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Error fetching student timetable',
      error: error.message
    });
  }
});

/**
 * Get a teacher's timetable (classes they teach)
 * GET /api/students/teachers/timetable
 * Requires: Authentication. Teachers get their own; admins pass ?email=...
 */
router.get('/teachers/timetable', authenticateToken, async (req, res) => {
  try {
    const email = resolveTimetableEmail(req, res, 'teacher');
    if (!email) return;

    const timetable = await getTeacherTimetable(email);

    res.json({
      success: true,
      data: timetable
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Error fetching teacher timetable',
      error: error.message
    });
  }
});

/**
 * Get all students
 * GET /api/students
 * Requires: Admin authentication
 */
router.get('/', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const filters = {};
    if (req.query.isActive !== undefined) {
      filters.isActive = req.query.isActive === 'true';
    }

    const students = await getAllStudents(filters);

    res.json({
      success: true,
      count: students.length,
      data: students
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Error fetching students',
      error: error.message
    });
  }
});

/**
 * Get enrollments for a course
 * GET /api/students/course/:courseCode
 * Requires: Admin authentication
 */
router.get('/course/:courseCode', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { courseCode } = req.params;
    const enrollments = await getCourseEnrollments(courseCode);

    res.json({
      success: true,
      courseCode: courseCode.toUpperCase(),
      count: enrollments.length,
      data: enrollments
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Error fetching course enrollments',
      error: error.message
    });
  }
});

module.exports = router;
