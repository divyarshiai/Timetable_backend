const sgMail = require('@sendgrid/mail');
const config = require('./config');

// Module-level state for email service
let initialized = false;
let fromEmail = null;

/**
 * Initialize email service (SendGrid)
 */
async function initializeEmailService() {
  try {
    const apiKey = process.env.SENDGRID_API_KEY;
    const fromEnv = process.env.SENDGRID_FROM_EMAIL || process.env.EMAIL_USER;

    if (!apiKey) {
      throw new Error('SENDGRID_API_KEY not configured. Please set it in your .env file');
    }

    if (!fromEnv) {
      throw new Error('SENDGRID_FROM_EMAIL (or EMAIL_USER) not configured. Please set a sender email in your .env file');
    }

    sgMail.setApiKey(apiKey);
    fromEmail = fromEnv;

    console.log('Email service (SendGrid) initialized successfully');
    initialized = true;
    return true;
  } catch (error) {
    console.error('Error initializing email service:', error.message);
    throw error;
  }
}

/**
 * Ensure email service is initialized
 */
async function ensureInitialized() {
  if (!initialized) {
    await initializeEmailService();
  }
}

/**
 * Send class reminder notification
 * @param {Object} student - Student/Teacher object with name, email
 * @param {Object} classInfo - Class information
 * @param {String} recipientType - 'student' or 'teacher' (optional, defaults to 'student')
 */
/**
 * Escape text before putting it into the HTML email body
 */
function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sendClassReminder(student, classInfo, recipientType = 'student', timeUntil = null) {
  await ensureInitialized();

  const { email } = student;
  const { time, day } = classInfo;
  // Raw values for the subject and plain-text body
  const raw = {
    name: student.name,
    courseCode: classInfo.courseCode,
    courseName: classInfo.courseName,
    room: classInfo.room,
    instructor: classInfo.instructor,
    section: classInfo.section,
    schema: classInfo.schema
  };
  // Values below come from uploaded spreadsheets, so escape them for the HTML body
  const name = escapeHtml(student.name);
  const courseCode = escapeHtml(classInfo.courseCode);
  const courseName = escapeHtml(classInfo.courseName);
  const room = escapeHtml(classInfo.room);
  const instructor = escapeHtml(classInfo.instructor);
  const section = escapeHtml(classInfo.section);
  const schema = escapeHtml(classInfo.schema);
  const isTeacher = recipientType === 'teacher';

  const dayNames = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const dayName = dayNames[day] || `Day ${day}`;
  
  const timeStr = time.start 
    ? `${String(time.start.hour).padStart(2, '0')}:${String(time.start.minute).padStart(2, '0')}`
    : 'N/A';

  const whenStr = timeUntil ? `in ${timeUntil}` : `on ${dayName} at ${timeStr}`;
  const subject = isTeacher 
    ? `Teaching Reminder: ${raw.courseCode || raw.courseName} - Section ${raw.section || 'N/A'} - Starting ${whenStr}`
    : `Class Reminder: ${raw.courseCode || raw.courseName} - Starting ${whenStr}`;
  
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background-color: #4CAF50; color: white; padding: 20px; text-align: center; border-radius: 5px 5px 0 0; }
        .content { background-color: #f9f9f9; padding: 20px; border: 1px solid #ddd; }
        .class-info { background-color: white; padding: 15px; margin: 10px 0; border-left: 4px solid #4CAF50; }
        .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
        .highlight { color: #4CAF50; font-weight: bold; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h2>📚 Class Reminder</h2>
        </div>
        <div class="content">
          <p>Hello <strong>${name}</strong>,</p>
          <p>This is a reminder that you ${isTeacher ? 'are teaching' : 'have'} a class starting <span class="highlight">${whenStr}</span>.</p>
          
          <div class="class-info">
            <h3>Class Details:</h3>
            <p><strong>Course:</strong> ${courseCode} - ${courseName || 'N/A'}</p>
            ${section ? `<p><strong>Section:</strong> ${section}</p>` : ''}
            ${schema ? `<p><strong>Schema:</strong> ${schema}</p>` : ''}
            <p><strong>Day:</strong> ${dayName}</p>
            <p><strong>Time:</strong> ${timeStr}</p>
            ${room ? `<p><strong>Room:</strong> ${room}</p>` : ''}
            ${instructor && !isTeacher ? `<p><strong>Instructor:</strong> ${instructor}</p>` : ''}
          </div>
          
          <p>${isTeacher ? 'Please make sure you are ready to teach!' : 'Please make sure to arrive on time!'}</p>
        </div>
        <div class="footer">
          <p>This is an automated notification from the Timetable Notification System.</p>
          <p>If you have any questions, please contact your academic office.</p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
${isTeacher ? 'Teaching Reminder' : 'Class Reminder'}

Hello ${raw.name},

This is a reminder that you ${isTeacher ? 'are teaching' : 'have'} a class starting ${whenStr}.

Class Details:
- Course: ${raw.courseCode} - ${raw.courseName || 'N/A'}
${raw.section ? `- Section: ${raw.section}\n` : ''}
${raw.schema ? `- Schema: ${raw.schema}\n` : ''}
- Day: ${dayName}
- Time: ${timeStr}
${raw.room ? `- Room: ${raw.room}\n` : ''}
${raw.instructor && !isTeacher ? `- Instructor: ${raw.instructor}\n` : ''}

${isTeacher ? 'Please make sure you are ready to teach!' : 'Please make sure to arrive on time!'}

---
This is an automated notification from the Timetable Notification System.
  `;

  try {
    const msg = {
      to: email,
      from: {
        email: fromEmail,
        name: 'Timetable System'
      },
      subject,
      text,
      html
    };

    const [response] = await sgMail.send(msg);

    console.log(`Email sent successfully to ${email} (Status: ${response.statusCode})`);
    return { success: true, messageId: response.headers['x-message-id'] || null };
  } catch (error) {
    const msg = error.response && error.response.body && error.response.body.errors
      ? JSON.stringify(error.response.body.errors)
      : error.message;
    console.error(`Error sending email to ${email}:`, msg);
    return { success: false, error: msg };
  }
}

/**
 * Send bulk notifications
 */
async function sendBulkNotifications(notifications) {
  const results = [];
  
  for (const notification of notifications) {
    const recipientType = notification.recipientType || 'student';
    const result = await sendClassReminder(notification.student, notification.classInfo, recipientType, notification.timeUntil);
    results.push({
      recipient: notification.student.email,
      recipientType: recipientType,
      ...result
    });
    
    // Add small delay to avoid overwhelming email server
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  const successCount = results.filter(r => r.success).length;
  const failCount = results.length - successCount;
  const teacherCount = results.filter(r => r.recipientType === 'teacher' && r.success).length;
  const studentCount = results.filter(r => r.recipientType === 'student' && r.success).length;
  
  console.log(`Bulk notification complete: ${successCount} sent (${studentCount} students, ${teacherCount} teachers), ${failCount} failed`);
  return results;
}

module.exports = {
  initializeEmailService,
  sendClassReminder,
  sendBulkNotifications
};
