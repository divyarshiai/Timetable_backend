require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { connectDatabase } = require('../config/database');

// Import routes
const authRoutes = require('./routes/auth');
const timetableRoutes = require('./routes/timetable');
const studentsRoutes = require('./routes/students');
const notificationsRoutes = require('./routes/notifications');
const teachersRoutes = require('./routes/teachers');
const portalRoutes = require('./routes/portal');
const { router: demoRoutes, DEMO } = require('./routes/demo');
const http = require('http');
const realtime = require('../services/realtime');
const clock = require('../services/clock');
const directory = require('../services/directory');
const reminderEngine = require('../services/reminderEngine');

// Create Express app
const app = express();
const PORT = process.env.PORT || 3000;

// Allowed browser origins: CORS_ORIGINS in .env (comma-separated, e.g.
// "https://timetable.example.com,http://localhost:5173"). If it is not set,
// only localhost origins are allowed, and only outside production.
const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map(o => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

function isLocalhostOrigin(origin) {
  try {
    const { hostname } = new URL(origin);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  } catch (e) {
    return false;
  }
}

const corsOptions = {
  origin: function (origin, callback) {
    // Requests without an Origin header (curl, server-to-server) are not CORS requests
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    if (allowedOrigins.length === 0 && process.env.NODE_ENV !== 'production' && isLocalhostOrigin(origin)) {
      return callback(null, true);
    }
    callback(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  exposedHeaders: ['Authorization']
};

app.use(cors(corsOptions));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.options('*', cors(corsOptions));

const uploadsDir = path.join(__dirname, '../uploads');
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

app.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'API is running',
    timestamp: new Date().toISOString()
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/timetable', timetableRoutes);
app.use('/api/students', studentsRoutes);
app.use('/api/teachers', teachersRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/demo', demoRoutes);
app.use('/api', portalRoutes);

// Serve the built portal (npm run demo) from the same origin
const portalDist = path.join(__dirname, '../portal/dist');
if (process.env.SERVE_PORTAL === '1' && fs.existsSync(portalDist)) {
  app.use(express.static(portalDist, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api\/|socket\.io\/|health).*/, (req, res) => res.sendFile(path.join(portalDist, 'index.html')));
}

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: 'File too large. Maximum size is 10MB'
      });
    }
  }

  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal server error',
    error: process.env.NODE_ENV === 'development' ? err.stack : undefined
  });
});

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found'
  });
});

async function startServer() {
  try {
    // Refuse to start without a strong JWT secret
    require('../utils/jwt').getJwtSecret();
    await connectDatabase();
    await clock.load();
    const stats = await directory.reload();
    const server = http.createServer(app);
    realtime.init(server, corsOptions);
    reminderEngine.start();
    server.listen(PORT, () => {
      console.log(`Directory: ${stats.classes} classes, ${stats.students} students, ${stats.teachers} teachers`);
      if (DEMO) console.log('DEMO MODE: persona quick-login and demo clock are enabled (localhost only)');
      if (process.env.SERVE_PORTAL === '1') console.log(`Portal: http://localhost:${PORT}`);
      console.log('='.repeat(60));
      console.log('Timetable Notification System API');
      console.log('='.repeat(60));
      console.log(`Server running on http://localhost:${PORT}`);
      console.log(`Health check: http://localhost:${PORT}/health`);
      console.log('');
      console.log('Available endpoints:');
      console.log('  POST   /api/auth/register     - Register admin (first admin, or by an admin)');
      console.log('  POST   /api/auth/login        - Admin login');
      console.log('  POST   /api/timetable/upload  - Upload timetable (Excel)');
      console.log('  POST   /api/timetable         - Add timetable entry');
      console.log('  GET    /api/timetable         - Get timetable entries');
      console.log('  GET    /api/timetable/day/:day - Get timetable by day');
      console.log('  POST   /api/students/upload   - Upload students (Excel)');
      console.log('  GET    /api/students/timetable - Get own timetable (admin: ?email=...)');
      console.log('  GET    /api/students          - Get all students (admin)');
      console.log('  GET    /api/students/course/:courseCode - Get course enrollments');
      console.log('  POST   /api/teachers/upload-assignments - Upload teacher assignments (CSV)');
      console.log('  GET    /api/teachers          - Get all teachers (admin)');
      console.log('  GET    /api/teachers/my-courses - Get teacher courses');
      console.log('  GET    /api/teachers/my-timetable - Get teacher timetable');
      console.log('  GET    /api/teachers/availability/:teacherId - Get professor availability (admin)');
      console.log('  POST   /api/notifications/check - Trigger notification check');
      console.log('  GET    /api/notifications/status - Get notification system status');
      console.log('='.repeat(60));
    });
  } catch (error) {
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
}

process.on('SIGINT', async () => {
  console.log('\nShutting down server...');
  const { disconnectDatabase } = require('../config/database');
  await disconnectDatabase();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\nShutting down server...');
  const { disconnectDatabase } = require('../config/database');
  await disconnectDatabase();
  process.exit(0);
});

if (require.main === module) {
  startServer();
}

module.exports = app;
