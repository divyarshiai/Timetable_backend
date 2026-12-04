require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { connectDatabase, disconnectDatabase } = require('../config/database');
const { saveEnrollments } = require('../services/mongoDataService');

/**
 * Simple CSV parser for small files.
 * Expects header row: Student ID,Name,Email,Role,Course Code,Section
 */
function parseCsv(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const lines = raw
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l.length > 0);

  if (lines.length < 2) {
    throw new Error('CSV file has no data rows');
  }

  const header = lines[0].split(',').map(h => h.trim().toLowerCase());

  const studentIdIdx = header.indexOf('student id');
  const nameIdx = header.indexOf('name');
  const emailIdx = header.indexOf('email');
  const roleIdx = header.indexOf('role');
  const courseCodeIdx = header.indexOf('course code');
  const sectionIdx = header.indexOf('section');

  if (nameIdx === -1 || emailIdx === -1 || courseCodeIdx === -1) {
    throw new Error('CSV header must contain at least Name, Email, Course Code (and optionally Student ID, Role)');
  }

  const enrollments = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map(c => c.trim());
    if (cols.length === 0 || cols.every(c => c === '')) continue;

    const studentId = studentIdIdx !== -1 ? (cols[studentIdIdx] || '').trim() : '';
    const name = (cols[nameIdx] || '').trim();
    const email = (cols[emailIdx] || '').trim();
    const roleRaw = roleIdx !== -1 ? (cols[roleIdx] || '').trim().toLowerCase() : '';
    const courseCode = (cols[courseCodeIdx] || '').trim();
    const section = sectionIdx !== -1 ? (cols[sectionIdx] || '').trim().toUpperCase() : '';

    if (!name || !email || !courseCode) {
      console.warn(`Skipping row ${i + 1}: missing required fields`);
      continue;
    }

    const role = roleRaw === 'teacher' ? 'teacher' : 'student';

    enrollments.push({
      studentId,
      name,
      email,
      role,
      courseCode,
      section: section || null,
      semester: 'SPRING-2026'
    });
  }

  return enrollments;
}

async function importStudentsFromCsv() {
  try {
    console.log('='.repeat(60));
    console.log('Import Students from CSV to MongoDB');
    console.log('='.repeat(60));
    console.log('');

    // 1. Resolve CSV path
    const csvArgPath = process.argv[2];
    const csvPath = csvArgPath
      ? path.resolve(csvArgPath)
      : path.join(__dirname, '..', 'student-enrollment-sample.csv');

    console.log('1. Loading CSV file...');
    console.log(`   Path: ${csvPath}`);

    if (!fs.existsSync(csvPath)) {
      throw new Error(`CSV file not found: ${csvPath}`);
    }

    const enrollmentsData = parseCsv(csvPath);

    if (!enrollmentsData.length) {
      console.log('   ⚠ No valid enrollment rows found in CSV.');
      return;
    }

    console.log(`   ✓ Parsed ${enrollmentsData.length} enrollment rows from CSV`);
    console.log('');

    // 2. Connect to MongoDB
    console.log('2. Connecting to MongoDB...');
    await connectDatabase();
    console.log('   ✓ MongoDB connected');
    console.log('');

    // 3. Save to database
    console.log('3. Saving students and enrollments into MongoDB...');
    const results = await saveEnrollments(enrollmentsData);

    console.log('');
    console.log('='.repeat(60));
    console.log('Import Summary');
    console.log('='.repeat(60));
    console.log(`Total CSV rows      : ${enrollmentsData.length}`);
    console.log(`Enrollments created : ${results.saved}`);
    console.log(`Errors              : ${results.errors}`);
    if (results.errors > 0) {
      console.log('Some entries failed to save. Details:');
      console.log(JSON.stringify(results.errorsList, null, 2));
    }
    if (results.newAccounts.length > 0) {
      // Write temporary passwords to a file (gitignored) instead of the console
      const outPath = path.resolve(`new-accounts-${Date.now()}.csv`);
      const rows = ['email,name,role,temporaryPassword']
        .concat(results.newAccounts.map(a => [a.email, `"${(a.name || '').replace(/"/g, '""')}"`, a.role, a.temporaryPassword].join(',')));
      fs.writeFileSync(outPath, rows.join('\n') + '\n', { mode: 0o600 });
      console.log(`New accounts       : ${results.newAccounts.length}`);
      console.log(`Temporary passwords written to: ${outPath}`);
      console.log('Hand them out, then delete that file.');
    }
    console.log('='.repeat(60));
    console.log('');
  } catch (error) {
    console.error('\nFatal error during student import:', error.message);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase().catch(() => {});
  }
}

if (require.main === module) {
  importStudentsFromCsv();
}

module.exports = { importStudentsFromCsv };

