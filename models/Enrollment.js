const mongoose = require('mongoose');

/**
 * Enrollment Schema
 * Links students to courses they are enrolled in
 */
const enrollmentSchema = new mongoose.Schema({
  student: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Student',
    required: true,
    index: true
  },
  courseCode: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    index: true
  },
  section: {
    type: String,
    trim: true,
    index: true,
    comment: 'Section identifier (e.g., B1, B2, A1, A2) - students belong to specific sections'
  },
  semester: {
    type: String,
    trim: true,
    default: 'SPRING-2026'
  },
  enrolledAt: {
    type: Date,
    default: Date.now
  },
  isActive: {
    type: Boolean,
    default: true
  },
  seedTag: { type: String, default: null, index: true }
}, {
  timestamps: true
});

// Compound index to prevent duplicate enrollments
// Students can be enrolled in multiple courses but only one section per semester
enrollmentSchema.index({ student: 1, courseCode: 1, semester: 1, section: 1 }, { unique: true });

/**
 * Get enrollment model
 */
function getEnrollmentModel() {
  return mongoose.models.Enrollment || mongoose.model('Enrollment', enrollmentSchema);
}

module.exports = {
  getEnrollmentModel,
  enrollmentSchema
};
