const { getTimetableModel } = require('../models/Timetable');
const { getStudentModel } = require('../models/Student');
const { getEnrollmentModel } = require('../models/Enrollment');
const crypto = require('crypto');

/**
 * Random temporary password for a new account (no shared default passwords).
 * The admin hands it to the user, who should change it after first login.
 */
function generateTemporaryPassword() {
  return crypto.randomBytes(9).toString('base64url'); // 12 characters
}

/**
 * Save timetable entries to database
 */
async function saveTimetableEntries(timetableData) {
  try {
    const Timetable = getTimetableModel();
    
    if (!Timetable) {
      throw new Error('Timetable model is not available. Database may not be connected.');
    }
    
    const results = {
      saved: 0,
      errors: 0,
      errorsList: []
    };

    for (const entry of timetableData) {
      try {
        // Validate required fields
        if (!entry.day || entry.day < 1 || entry.day > 7) {
          results.errors++;
          results.errorsList.push({
            entry,
            error: `Invalid day: ${entry.day}. Day must be between 1-7.`
          });
          continue;
        }
        
        // Skip entries for Saturday (6) and Sunday (7) - only weekdays allowed
        if (entry.day === 6 || entry.day === 7) {
          results.errors++;
          results.errorsList.push({
            entry,
            error: 'Weekend days (Saturday/Sunday) are not allowed. Only weekdays (Monday-Friday) are supported.'
          });
          continue;
        }
        
        // Validate time
        if (!entry.time || !entry.time.start || entry.time.start.hour === undefined || entry.time.start.minute === undefined) {
          results.errors++;
          results.errorsList.push({
            entry,
            error: 'Invalid time: time.start.hour and time.start.minute are required.'
          });
          continue;
        }
        
        // Normalize course code: uppercase, trim, remove extra spaces
        const normalizedCourseCode = String(entry.courseCode || '')
          .toUpperCase()
          .trim()
          .replace(/\s+/g, ' ');

        if (!normalizedCourseCode || normalizedCourseCode.length === 0) {
          results.errors++;
          results.errorsList.push({
            entry,
            error: 'Course code is required and cannot be empty.'
          });
          continue;
        }

        // Prepare entry data
        const entryData = {
          day: parseInt(entry.day),
          time: {
            start: {
              hour: parseInt(entry.time.start.hour),
              minute: parseInt(entry.time.start.minute)
            },
            end: entry.time.end ? {
              hour: parseInt(entry.time.end.hour),
              minute: parseInt(entry.time.end.minute)
            } : null
          },
          courseCode: normalizedCourseCode,
          courseName: (entry.courseName || '').trim(),
          room: (entry.room || '').trim(),
          instructor: (entry.instructor || '').trim(),
          semester: (entry.semester || 'SPRING-2026').trim(),
          schema: (entry.schema || 'A').toUpperCase(),
          section: entry.section ? String(entry.section).trim().toUpperCase() : null  // Normalize section to uppercase
        };

        // Check if entry already exists (same day, time, course, schema, and section)
        const existing = await Timetable.findOne({
          day: entryData.day,
          'time.start.hour': entryData.time.start.hour,
          'time.start.minute': entryData.time.start.minute,
          courseCode: entryData.courseCode,
          schema: entryData.schema,
          section: entryData.section  // Include section in duplicate check
        });

        if (existing) {
          // Update existing entry (merge room, instructor if new values provided)
          await Timetable.findByIdAndUpdate(existing._id, {
            courseCode: entryData.courseCode,
            courseName: entryData.courseName || existing.courseName,
            room: entryData.room || existing.room,
            instructor: entryData.instructor || existing.instructor,
            semester: entryData.semester || existing.semester,
            schema: entryData.schema,
            section: entryData.section,  // Update section field
            time: entryData.time,
            updatedAt: new Date()
          });
        } else {
          // Create new entry
          await Timetable.create(entryData);
        }
        results.saved++;
      } catch (error) {
        results.errors++;
        results.errorsList.push({
          entry: {
            day: entry.day,
            courseCode: entry.courseCode,
            schema: entry.schema
          },
          error: error.message
        });
      }
    }

    return results;
  } catch (error) {
    throw new Error(`Error saving timetable: ${error.message}`);
  }
}

/**
 * Get timetable entries from database
 * Supports all MongoDB query operators passed in filters
 */
async function getTimetableEntries(filters = {}) {
  try {
    const Timetable = getTimetableModel();

    // Pass all filters directly to Mongoose query
    // The filters are already properly formatted from the routes
    // .lean(): the Timetable model has a field named "schema", which shadows Mongoose's
    // Document#schema and makes nested getters (entry.time) throw on full documents.
    const entries = await Timetable.find(filters).sort({ day: 1, 'time.start.hour': 1, 'time.start.minute': 1 }).lean();
    return entries;
  } catch (error) {
    throw new Error(`Error fetching timetable: ${error.message}`);
  }
}

/**
 * Save or update student in database
 */
async function saveOrUpdateStudent(studentData) {
  try {
    const Student = getStudentModel();
    
    // Check if student exists by email
    let student = await Student.findOne({ email: studentData.email.toLowerCase() });

    if (student) {
      // Update existing student
      student.name = studentData.name || student.name;
      student.studentId = studentData.studentId || student.studentId;
      student.phone = studentData.phone || student.phone;
      student.isActive = studentData.isActive !== undefined ? studentData.isActive : student.isActive;
      if (studentData.role) {
        student.role = studentData.role;
      }
      await student.save();
    } else {
      // Create new student
      student = await Student.create({
        ...studentData,
        email: studentData.email.toLowerCase()
      });
    }

    return student;
  } catch (error) {
    throw new Error(`Error saving student: ${error.message}`);
  }
}

/**
 * Save student enrollments
 */
async function saveEnrollments(enrollmentsData) {
  try {
    const Enrollment = getEnrollmentModel();
    const Student = getStudentModel();
    const results = {
      saved: 0,
      errors: 0,
      errorsList: [],
      newAccounts: [] // { email, name, role, temporaryPassword } for accounts given a password here
    };

    for (const enrollment of enrollmentsData) {
      try {
        // Find or create student
        let student = await Student.findOne({ email: enrollment.email.toLowerCase() });

        if (!student) {
          const role = enrollment.role || 'student';
          const temporaryPassword = generateTemporaryPassword();

          student = await Student.create({
            name: enrollment.name,
            email: enrollment.email.toLowerCase(),
            studentId: enrollment.studentId || null,
            role,
            password: temporaryPassword
          });
          results.newAccounts.push({ email: student.email, name: student.name, role, temporaryPassword });
        } else if (enrollment.role && student.role !== enrollment.role) {
          // Optionally update role if provided
          student.role = enrollment.role;
          await student.save();
        }

        // If student exists but has no password yet, give them a temporary one
        if (!student.password) {
          const temporaryPassword = generateTemporaryPassword();
          student.password = temporaryPassword;
          await student.save();
          results.newAccounts.push({ email: student.email, name: student.name, role: student.role, temporaryPassword });
        }

        const courseCode = enrollment.courseCode.toUpperCase().trim();
        const semester = enrollment.semester || 'SPRING-2026';
        const section = enrollment.section ? String(enrollment.section).trim().toUpperCase() : null;

        // A student takes a course in one section per semester
        const existing = await Enrollment.findOne({
          student: student._id,
          courseCode,
          semester
        });

        if (!existing) {
          await Enrollment.create({ student: student._id, courseCode, semester, section });
          results.saved++;
        } else if (section && existing.section !== section) {
          existing.section = section;
          await existing.save();
          results.saved++;
        }
      } catch (error) {
        results.errors++;
        results.errorsList.push({
          enrollment,
          error: error.message
        });
      }
    }

    return results;
  } catch (error) {
    throw new Error(`Error saving enrollments: ${error.message}`);
  }
}

/**
 * Get student timetable (classes for enrolled courses)
 */
async function getStudentTimetable(studentEmail) {
  try {
    const Student = getStudentModel();
    const Enrollment = getEnrollmentModel();
    const Timetable = getTimetableModel();

    // Find student
    const student = await Student.findOne({ email: studentEmail.toLowerCase() });
    if (!student) {
      throw new Error('Student not found');
    }

    // Get enrollments
    const enrollments = await Enrollment.find({
      student: student._id,
      isActive: true
    });

    if (enrollments.length === 0) {
      return {
        user: {
          name: student.name,
          email: student.email,
          studentId: student.studentId,
          role: student.role
        },
        timetable: []
      };
    }

    const enrolledCourses = [...new Set(enrollments.map(e => e.courseCode))];

    // Students attend one specific section of each course, so match courseCode AND section.
    // Enrollments without a section can't be placed in the timetable; report them instead.
    const sectioned = enrollments.filter(e => e.section);
    const missingSection = enrollments.filter(e => !e.section).map(e => e.courseCode);

    const orConditions = sectioned.map(enrollment => ({
      courseCode: enrollment.courseCode,
      section: enrollment.section.toUpperCase(),
      day: { $gte: 1, $lte: 5 } // Only Monday (1) through Friday (5)
    }));

    const timetableEntries = orConditions.length === 0 ? [] : await Timetable.find({
      $or: orConditions
    }).sort({ day: 1, 'time.start.hour': 1, 'time.start.minute': 1, courseCode: 1 }).lean();

    // Step 1: Deduplicate entries: same day, same time, same course, same section (in case of duplicate DB entries)
    const uniqueEntries = [];
    const seenCourseKeys = new Set();

    for (const entry of timetableEntries) {
      const courseKey = `${entry.day}-${entry.time.start.hour}-${entry.time.start.minute}-${entry.courseCode}-${entry.section || 'null'}`;
      if (!seenCourseKeys.has(courseKey)) {
        seenCourseKeys.add(courseKey);
        uniqueEntries.push(entry);
      }
    }

    // Step 2: Handle time conflicts - a student cannot attend multiple courses at the same time
    // If multiple enrolled courses are scheduled at the same time slot, keep only the first one
    const conflictFreeEntries = [];
    const timeSlotMap = new Map(); // Key: day-time, Value: entry
    
    const conflicts = []; // Track conflicts for logging
    
    for (const entry of uniqueEntries) {
      const timeSlotKey = `${entry.day}-${entry.time.start.hour}-${entry.time.start.minute}`;
      
      if (timeSlotMap.has(timeSlotKey)) {
        // Conflict detected - student enrolled in multiple courses at same time
        const existingEntry = timeSlotMap.get(timeSlotKey);
        conflicts.push({
          day: entry.day,
          time: `${entry.time.start.hour}:${String(entry.time.start.minute).padStart(2, '0')}`,
          course1: existingEntry.courseCode,
          course2: entry.courseCode
        });
        // Keep the first one (already in map), skip this one
        continue;
      }
      
      // No conflict, add to map and result
      timeSlotMap.set(timeSlotKey, entry);
      conflictFreeEntries.push(entry);
    }

    // Log conflicts if any (for debugging/admin awareness)
    if (conflicts.length > 0) {
      console.warn(`⚠ Time conflicts detected for student ${studentEmail}:`);
      conflicts.forEach(conflict => {
        console.warn(`  Day ${conflict.day} at ${conflict.time}: ${conflict.course1} vs ${conflict.course2} (keeping ${conflict.course1})`);
      });
    }

    return {
      user: {
        name: student.name,
        email: student.email,
        studentId: student.studentId,
        role: student.role
      },
      timetable: conflictFreeEntries,
      enrolledCourses,
      coursesMissingSection: missingSection.length > 0 ? missingSection : undefined,
      conflicts: conflicts.length > 0 ? conflicts : undefined // Include conflicts info if any
    };
  } catch (error) {
    throw new Error(`Error fetching student timetable: ${error.message}`);
  }
}

/**
 * Get teacher timetable (classes they teach)
 * Uses TeacherAssignment model to get assigned courses
 */
async function getTeacherTimetable(teacherEmail) {
  try {
    const Student = getStudentModel();
    const { getTeacherAssignmentModel } = require('../models/TeacherAssignment');
    const TeacherAssignment = getTeacherAssignmentModel();
    const Timetable = getTimetableModel();

    // Find teacher
    const teacher = await Student.findOne({ 
      email: teacherEmail.toLowerCase(),
      role: 'teacher'
    });
    if (!teacher) {
      throw new Error('Teacher not found');
    }

    // Get teacher's assigned courses using TeacherAssignment (not Enrollment!)
    const assignments = await TeacherAssignment.find({
      teacher: teacher._id,
      isActive: true
    });

    if (assignments.length === 0) {
      return {
        teacher: {
          name: teacher.name,
          email: teacher.email,
          studentId: teacher.studentId
        },
        timetable: [],
        teachingCourses: [],
        conflicts: []
      };
    }

    // Build OR query for each schema-course-section combination
    // Teachers teach specific sections of courses
    const orConditions = assignments.map(assignment => {
      const base = {
        schema: assignment.schema,
        courseCode: assignment.courseCode,
        day: { $gte: 1, $lte: 5 } // Only Monday (1) through Friday (5)
      };

      // If section information is present in the assignment, use it for exact matching.
      // For legacy assignments without section, fall back to "any section" for that course+schema.
      if (assignment.section) {
        base.section = assignment.section;
      }

      return base;
    });

    // Get timetable entries for courses teacher teaches
    const timetableEntries = await Timetable.find({
      $or: orConditions
    }).sort({ day: 1, 'time.start.hour': 1, 'time.start.minute': 1, courseCode: 1 }).lean();

    // Step 1: Deduplicate entries: same day, same time, same course, same schema, same section
    const uniqueEntries = [];
    const seenCourseKeys = new Set();

    for (const entry of timetableEntries) {
      const courseKey = `${entry.day}-${entry.time.start.hour}-${entry.time.start.minute}-${entry.courseCode}-${entry.schema}-${entry.section || 'null'}`;
      if (!seenCourseKeys.has(courseKey)) {
        seenCourseKeys.add(courseKey);
        uniqueEntries.push(entry);
      }
    }

    // Step 2: Handle time conflicts - a teacher cannot teach multiple courses at the same time
    // Check conflicts by day, time, and schema (same teacher can teach different schemas at same time)
    const conflictFreeEntries = [];
    const timeSlotMap = new Map(); // Key: day-time-schema, Value: entry
    
    const conflicts = []; // Track conflicts for logging
    
    for (const entry of uniqueEntries) {
      // Create time slot key including schema (teachers can teach different schemas at same time)
      const timeSlotKey = `${entry.day}-${entry.time.start.hour}-${entry.time.start.minute}-${entry.schema}`;
      
      if (timeSlotMap.has(timeSlotKey)) {
        // Conflict detected - teacher teaching multiple courses at same time in same schema
        const existingEntry = timeSlotMap.get(timeSlotKey);
        conflicts.push({
          day: entry.day,
          dayName: ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][entry.day],
          time: `${String(entry.time.start.hour).padStart(2, '0')}:${String(entry.time.start.minute).padStart(2, '0')}`,
          schema: entry.schema,
          course1: existingEntry.courseCode,
          course1Name: existingEntry.courseName,
          course2: entry.courseCode,
          course2Name: entry.courseName,
          room1: existingEntry.room,
          room2: entry.room
        });
        // Keep the first one (already in map), skip this one
        continue;
      }
      
      // No conflict, add to map and result
      timeSlotMap.set(timeSlotKey, entry);
      conflictFreeEntries.push(entry);
    }

    // Log conflicts if any (for debugging/admin awareness)
    if (conflicts.length > 0) {
      console.warn(`⚠ Time conflicts detected for teacher ${teacherEmail} (${teacher.name}):`);
      conflicts.forEach(conflict => {
        console.warn(`  ${conflict.dayName} at ${conflict.time} (Schema ${conflict.schema}): ${conflict.course1} vs ${conflict.course2}`);
      });
    }

    const allCourseCodes = [...new Set(assignments.map(a => a.courseCode))];

    return {
      teacher: {
        name: teacher.name,
        email: teacher.email,
        studentId: teacher.studentId
      },
      timetable: conflictFreeEntries,
      teachingCourses: allCourseCodes,
      schemas: [...new Set(assignments.map(a => a.schema))],
      conflicts: conflicts.length > 0 ? conflicts : undefined // Include conflicts info if any
    };
  } catch (error) {
    throw new Error(`Error fetching teacher timetable: ${error.message}`);
  }
}

/**
 * Get all students
 */
async function getAllStudents(filters = {}) {
  try {
    const Student = getStudentModel();
    const query = {};

    if (filters.isActive !== undefined) query.isActive = filters.isActive;

    const students = await Student.find(query).sort({ name: 1 });
    return students;
  } catch (error) {
    throw new Error(`Error fetching students: ${error.message}`);
  }
}

/**
 * Get enrollments for a course
 */
async function getCourseEnrollments(courseCode) {
  try {
    const Enrollment = getEnrollmentModel();
    const enrollments = await Enrollment.find({
      courseCode: courseCode.toUpperCase(),
      isActive: true
    }).populate('student', 'name email studentId');

    return enrollments;
  } catch (error) {
    throw new Error(`Error fetching enrollments: ${error.message}`);
  }
}

module.exports = {
  saveTimetableEntries,
  getTimetableEntries,
  saveOrUpdateStudent,
  saveEnrollments,
  getStudentTimetable,
  getTeacherTimetable,
  getAllStudents,
  getCourseEnrollments
};
