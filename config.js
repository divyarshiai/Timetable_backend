module.exports = {
  notificationTimeBeforeClass: parseInt(process.env.NOTIFICATION_TIME_BEFORE_CLASS) || 1440,
  checkInterval: parseInt(process.env.CHECK_INTERVAL) || 5,
  timezone: process.env.TIMEZONE || 'Asia/Kolkata',
  // Default Excel file for `npm run import:timetable` (can also be passed as a CLI argument)
  timetableFile: process.env.TIMETABLE_FILE || null
};
