const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

/**
 * Student/Teacher Schema
 * Stores student and teacher information
 */
const studentSchema = new mongoose.Schema({
  studentId: {
    type: String,
    trim: true,
    sparse: true,
    index: true
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    index: true,
    match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address']
  },
  password: {
    type: String,
    trim: true,
    minlength: 6
  },
  role: {
    type: String,
    enum: ['student', 'teacher'],
    default: 'student',
    index: true
  },
  phone: {
    type: String,
    trim: true
  },
  // Portal fields
  scheme: { type: String, enum: ['A', 'B', null], default: null },
  homeSection: { type: String, default: null, index: true },
  department: { type: String, default: null },
  designation: { type: String, default: null },
  isPersona: { type: Boolean, default: false },
  seedTag: { type: String, default: null, index: true },
  isActive: {
    type: Boolean,
    default: true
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

// Hash password before saving (only if password is provided)
studentSchema.pre('save', async function(next) {
  if (!this.isModified('password') || !this.password) return next();
  
  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error);
  }
});

// Compare password method
studentSchema.methods.comparePassword = async function(candidatePassword) {
  if (!this.password) {
    return false; // No password set
  }
  return bcrypt.compare(candidatePassword, this.password);
};

/**
 * Get student model
 */
function getStudentModel() {
  return mongoose.models.Student || mongoose.model('Student', studentSchema);
}

module.exports = {
  getStudentModel,
  studentSchema
};
