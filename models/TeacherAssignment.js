const mongoose = require('mongoose');

/**
 * TeacherAssignment Schema
 * Maps teachers to their assigned courses
 */
const teacherAssignmentSchema = new mongoose.Schema({
  teacher: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Student',
    required: true,
    index: true,
    comment: 'Reference to teacher in Student collection (role: teacher)'
  },
  courseCode: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    index: true
  },
  schema: {
    type: String,
    enum: ['A', 'B'],
    required: true,
    index: true,
    comment: 'Schema A or B'
  },
  section: {
    type: String,
    trim: true,
    index: true,
    comment: 'Section identifier (e.g., B1, B2, A1, A2) - teachers teach specific sections'
  },
  semester: {
    type: String,
    trim: true,
    default: 'SPRING-2026'
  },
  isActive: {
    type: Boolean,
    default: true
  },
  seedTag: { type: String, default: null, index: true }
}, {
  timestamps: true
});

// Compound index to prevent duplicate assignments
// Teachers can teach multiple sections of the same course
teacherAssignmentSchema.index({ teacher: 1, courseCode: 1, schema: 1, section: 1, semester: 1 }, { unique: true });

/**
 * Get teacher assignment model
 */
function getTeacherAssignmentModel() {
  return mongoose.models.TeacherAssignment || mongoose.model('TeacherAssignment', teacherAssignmentSchema);
}

module.exports = {
  getTeacherAssignmentModel,
  teacherAssignmentSchema
};
