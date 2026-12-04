require('dotenv').config();
const { connectDatabase, disconnectDatabase } = require('../config/database');
const { getStudentModel } = require('../models/Student');
const { getEnrollmentModel } = require('../models/Enrollment');
const { getTeacherAssignmentModel } = require('../models/TeacherAssignment');
const csv = require('csv-parser');
const fs = require('fs');
const path = require('path');

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run: this script creates accounts with a shared password and is for local development only.');
  process.exit(1);
}

const DEFAULT_PASSWORD = 'password123'; // Default password for all users

/**
 * Setup development data: Teachers, Students, and Enrollments
 */
async function setupDevelopmentData() {
  try {
    console.log('='.repeat(60));
    console.log('Development Data Setup');
    console.log('='.repeat(60));
    console.log('');

    await connectDatabase();
    console.log('✓ Connected to MongoDB');
    console.log('');

    // Step 1: Import Teachers
    console.log('Step 1: Importing Teachers...');
    await importTeachers();
    console.log('');

    // Step 2: Import Students
    console.log('Step 2: Importing Students...');
    await importStudents();
    console.log('');

    // Step 3: Import Teacher-Course Assignments
    console.log('Step 3: Importing Teacher-Course Assignments...');
    await importTeacherAssignments();
    console.log('');

    // Step 4: Import Student Enrollments
    console.log('Step 4: Importing Student Enrollments...');
    await importStudentEnrollments();
    console.log('');

    // Step 5: Show Summary
    console.log('Step 5: Summary');
    await showSummary();
    console.log('');

    console.log('='.repeat(60));
    console.log('Development Data Setup Complete!');
    console.log('');
    console.log('Default Password for all users: password123');
    console.log('');
    console.log('Sample Login Credentials:');
    console.log('  Teacher: rajesh.kumar@college.edu / password123');
    console.log('  Student: rahul.agarwal@student.college.edu / password123');
    console.log('='.repeat(60));

    await disconnectDatabase();
    process.exit(0);
  } catch (error) {
    console.error('Setup failed:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

async function importTeachers() {
  const Student = getStudentModel();
  const teachersFile = path.join(__dirname, '..', 'dummy-teachers.csv');

  if (!fs.existsSync(teachersFile)) {
    console.log('   ⚠ dummy-teachers.csv not found. Skipping...');
    return;
  }

  const teachers = [];

  return new Promise((resolve, reject) => {
    fs.createReadStream(teachersFile)
      .pipe(csv())
      .on('data', (row) => {
        teachers.push({
          studentId: row.studentId,
          name: row.name,
          email: row.email.toLowerCase().trim(),
          role: 'teacher',
          phone: row.phone || '',
          password: DEFAULT_PASSWORD,
          isActive: true
        });
      })
      .on('end', async () => {
        try {
          let added = 0;
          let skipped = 0;

          for (const teacher of teachers) {
            const existing = await Student.findOne({ email: teacher.email });
            if (existing) {
              console.log(`   ⚠ Teacher already exists: ${teacher.email}`);
              skipped++;
            } else {
              await Student.create(teacher);
              console.log(`   ✓ Added teacher: ${teacher.name} (${teacher.email})`);
              added++;
            }
          }

          console.log(`   Total: ${added} added, ${skipped} skipped`);
          resolve();
        } catch (error) {
          reject(error);
        }
      })
      .on('error', reject);
  });
}

async function importStudents() {
  const Student = getStudentModel();
  const studentsFile = path.join(__dirname, '..', 'dummy-students.csv');

  if (!fs.existsSync(studentsFile)) {
    console.log('   ⚠ dummy-students.csv not found. Skipping...');
    return;
  }

  const students = [];

  return new Promise((resolve, reject) => {
    fs.createReadStream(studentsFile)
      .pipe(csv())
      .on('data', (row) => {
        students.push({
          studentId: row.studentId,
          name: row.name,
          email: row.email.toLowerCase().trim(),
          role: 'student',
          phone: row.phone || '',
          password: DEFAULT_PASSWORD,
          isActive: true
        });
      })
      .on('end', async () => {
        try {
          let added = 0;
          let skipped = 0;

          for (const student of students) {
            const existing = await Student.findOne({ email: student.email });
            if (existing) {
              console.log(`   ⚠ Student already exists: ${student.email}`);
              skipped++;
            } else {
              await Student.create(student);
              console.log(`   ✓ Added student: ${student.name} (${student.email})`);
              added++;
            }
          }

          console.log(`   Total: ${added} added, ${skipped} skipped`);
          resolve();
        } catch (error) {
          reject(error);
        }
      })
      .on('error', reject);
  });
}

async function importTeacherAssignments() {
  const Student = getStudentModel();
  const TeacherAssignment = getTeacherAssignmentModel();
  const assignmentsFile = path.join(__dirname, '..', 'dummy-teacher-course-mapping.csv');

  if (!fs.existsSync(assignmentsFile)) {
    console.log('   ⚠ dummy-teacher-course-mapping.csv not found. Skipping...');
    return;
  }

  const assignments = [];

  return new Promise((resolve, reject) => {
    fs.createReadStream(assignmentsFile)
      .pipe(csv())
      .on('data', (row) => {
        assignments.push({
          email: row.email.toLowerCase().trim(),
          courseCode: row.courseCode.toUpperCase().trim(),
          schema: row.schema.toUpperCase().trim(),
          section: row.section ? String(row.section).trim().toUpperCase() : null,
          semester: row.semester ? String(row.semester).trim() : 'SPRING-2026'
        });
      })
      .on('end', async () => {
        try {
          let added = 0;
          let skipped = 0;

          for (const assignment of assignments) {
            const teacher = await Student.findOne({
              email: assignment.email,
              role: 'teacher'
            });

            if (!teacher) {
              console.log(`   ⚠ Teacher not found: ${assignment.email}`);
              skipped++;
              continue;
            }

            const existing = await TeacherAssignment.findOne({
              teacher: teacher._id,
              courseCode: assignment.courseCode,
              schema: assignment.schema,
              section: assignment.section || null,
              semester: assignment.semester || 'SPRING-2026'
            });

            if (existing) {
              console.log(`   ⚠ Assignment already exists: ${assignment.email} -> ${assignment.courseCode} (${assignment.schema})`);
              skipped++;
            } else {
              await TeacherAssignment.create({
                teacher: teacher._id,
                courseCode: assignment.courseCode,
                schema: assignment.schema,
                section: assignment.section || null,
                semester: assignment.semester || 'SPRING-2026',
                isActive: true
              });
              console.log(`   ✓ Assigned: ${assignment.email} -> ${assignment.courseCode} (Schema ${assignment.schema})`);
              added++;
            }
          }

          console.log(`   Total: ${added} added, ${skipped} skipped`);
          resolve();
        } catch (error) {
          reject(error);
        }
      })
      .on('error', reject);
  });
}

async function importStudentEnrollments() {
  const Student = getStudentModel();
  const Enrollment = getEnrollmentModel();
  const enrollmentsFile = path.join(__dirname, '..', 'dummy-student-enrollments.csv');

  if (!fs.existsSync(enrollmentsFile)) {
    console.log('   ⚠ dummy-student-enrollments.csv not found. Skipping...');
    return;
  }

  const enrollments = [];

  return new Promise((resolve, reject) => {
    fs.createReadStream(enrollmentsFile)
      .pipe(csv())
      .on('data', (row) => {
        enrollments.push({
          email: row.email.toLowerCase().trim(),
          courseCode: row.courseCode.toUpperCase().trim()
        });
      })
      .on('end', async () => {
        try {
          let added = 0;
          let skipped = 0;

          for (const enrollment of enrollments) {
            const student = await Student.findOne({
              email: enrollment.email,
              role: 'student'
            });

            if (!student) {
              console.log(`   ⚠ Student not found: ${enrollment.email}`);
              skipped++;
              continue;
            }

            const existing = await Enrollment.findOne({
              student: student._id,
              courseCode: enrollment.courseCode
            });

            if (existing) {
              skipped++;
            } else {
              await Enrollment.create({
                student: student._id,
                courseCode: enrollment.courseCode,
                isActive: true
              });
              console.log(`   ✓ Enrolled: ${enrollment.email} -> ${enrollment.courseCode}`);
              added++;
            }
          }

          console.log(`   Total: ${added} added, ${skipped} skipped`);
          resolve();
        } catch (error) {
          reject(error);
        }
      })
      .on('error', reject);
  });
}

async function showSummary() {
  const Student = getStudentModel();
  const Enrollment = getEnrollmentModel();
  const TeacherAssignment = getTeacherAssignmentModel();

  const teacherCount = await Student.countDocuments({ role: 'teacher' });
  const studentCount = await Student.countDocuments({ role: 'student' });
  const enrollmentCount = await Enrollment.countDocuments();
  const assignmentCount = await TeacherAssignment.countDocuments();

  console.log(`   Teachers: ${teacherCount}`);
  console.log(`   Students: ${studentCount}`);
  console.log(`   Student Enrollments: ${enrollmentCount}`);
  console.log(`   Teacher Assignments: ${assignmentCount}`);
}

if (require.main === module) {
  setupDevelopmentData();
}

module.exports = { setupDevelopmentData };
