const mongoose = require('mongoose');

/**
 * Timetable Schema
 * Stores class schedule information
 */
const timetableSchema = new mongoose.Schema({
  day: {
    type: Number,
    required: true,
    min: 1,
    max: 7,
    index: true,
    comment: '1=Monday, 7=Sunday'
  },
  time: {
    start: {
      hour: {
        type: Number,
        required: true,
        min: 0,
        max: 23
      },
      minute: {
        type: Number,
        required: true,
        min: 0,
        max: 59
      }
    },
    end: {
      hour: {
        type: Number,
        min: 0,
        max: 23
      },
      minute: {
        type: Number,
        min: 0,
        max: 59
      }
    }
  },
  courseCode: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    index: true
  },
  courseName: {
    type: String,
    trim: true
  },
  room: {
    type: String,
    trim: true
  },
  instructor: {
    type: String,
    trim: true
  },
  // Fields written by the KIIT grid importer (declared so model writes keep them)
  isElective: { type: Boolean, default: false },
  electiveGroup: { type: String, default: null },
  slotLabel: { type: String, default: null },
  sourceSheet: { type: String, default: null },
  sourceCell: { type: String, default: null },
  sourceType: { type: String, default: null },
  // Annotation stripped from the course name, e.g. "[11.20]" (kept for display)
  note: { type: String, default: null },
  // Natural key "<scheme>|<section>|<day>|<HH:MM>|<COURSE>", stable across re-publishes
  slotKey: { type: String, index: true },
  semester: {
    type: String,
    trim: true,
    default: 'SPRING-2026'
  },
  schema: {
    type: String,
    enum: ['A', 'B'],
    default: 'A',
    index: true,
    comment: 'Schema A or B'
  },
  section: {
    type: String,
    trim: true,
    index: true,
    comment: 'Section identifier (e.g., B1, B2, A1, A2)'
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// Compound index for efficient queries
timetableSchema.index({ day: 1, 'time.start.hour': 1, 'time.start.minute': 1 });
timetableSchema.index({ courseCode: 1, day: 1 });
timetableSchema.index({ schema: 1, courseCode: 1 });
timetableSchema.index({ schema: 1, section: 1 });
// Unique index to prevent duplicate entries (same day, time, course, schema, section)
// Note: Different sections can have same course at same time, so section must be part of unique key
timetableSchema.index({ day: 1, 'time.start.hour': 1, 'time.start.minute': 1, courseCode: 1, schema: 1, section: 1 }, { unique: true, sparse: true });

/**
 * Get timetable entry model
 */
function getTimetableModel() {
  return mongoose.models.Timetable || mongoose.model('Timetable', timetableSchema);
}

module.exports = {
  getTimetableModel,
  timetableSchema
};
