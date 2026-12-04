/**
 * Models added for the portal: class changes, notifications, broadcasts,
 * timetable upload batches and small app state (demo clock).
 *
 * New models store the timetable scheme as `scheme` (not `schema`, which
 * shadows Mongoose's Document#schema).
 */
const mongoose = require('mongoose');
const { Schema } = mongoose;

// Timestamps follow the demo clock (lazy require: clock itself uses AppState from this file)
const virtualNow = () => new Date(require('../services/clock').now());

const actorSchema = new Schema({
  id: { type: Schema.Types.ObjectId },
  model: { type: String, enum: ['User', 'Student'] },
  role: String,
  name: String
}, { _id: false });

// ---------------------------------------------------------------------------
// ClassOverride: a change to one dated occurrence of a class (or an extra class)
// ---------------------------------------------------------------------------
const classOverrideSchema = new Schema({
  type: { type: String, enum: ['cancelled', 'rescheduled', 'room_changed', 'late', 'extra'], required: true },
  status: { type: String, enum: ['active', 'reverted', 'superseded'], default: 'active', index: true },
  slotKey: { type: String, default: null },          // null for extra classes
  date: { type: String, required: true },             // 'YYYY-MM-DD' of the original occurrence
  scheme: String,
  section: { type: String, index: true },
  courseCode: String,
  courseName: String,
  original: {
    startsAt: Date,
    endsAt: Date,
    room: String
  },
  next: {
    date: String,
    startsAt: Date,
    endsAt: Date,
    room: String
  },
  lateMinutes: Number,
  reason: String,
  version: { type: Number, default: 1 },
  createdBy: actorSchema,
  revertedBy: actorSchema,
  revertedAt: Date,
  seedTag: { type: String, default: null, index: true }
}, { timestamps: { currentTime: virtualNow } });

classOverrideSchema.index({ slotKey: 1, date: 1 }, { unique: true, partialFilterExpression: { status: 'active', slotKey: { $type: 'string' } } });
classOverrideSchema.index({ section: 1, date: 1 });
classOverrideSchema.index({ 'next.date': 1 });
classOverrideSchema.index({ 'createdBy.id': 1, createdAt: -1 });

// ---------------------------------------------------------------------------
// Notification: one document per recipient
// ---------------------------------------------------------------------------
const notificationSchema = new Schema({
  recipient: { type: Schema.Types.ObjectId, required: true },
  recipientModel: { type: String, enum: ['User', 'Student'], required: true },
  recipientRole: { type: String, index: true },
  type: { type: String, enum: ['reminder', 'cancelled', 'rescheduled', 'room_changed', 'late', 'extra_class', 'restored', 'broadcast', 'timetable_updated', 'system'], required: true },
  severity: { type: String, enum: ['info', 'warning', 'critical'], default: 'info' },
  title: String,
  body: String,
  data: { type: Schema.Types.Mixed, default: {} },
  dedupeKey: { type: String, required: true },
  readAt: { type: Date, default: null },
  ackAt: { type: Date, default: null },
  seedTag: { type: String, default: null, index: true }
}, { timestamps: { currentTime: virtualNow } });

notificationSchema.index({ recipient: 1, dedupeKey: 1 }, { unique: true });
notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, readAt: 1 });
notificationSchema.index({ 'data.overrideId': 1 });
notificationSchema.index({ 'data.announcementId': 1 });

// ---------------------------------------------------------------------------
// Announcement: admin broadcast
// ---------------------------------------------------------------------------
const announcementSchema = new Schema({
  title: { type: String, required: true },
  body: String,
  severity: { type: String, enum: ['info', 'warning', 'critical'], default: 'info' },
  category: { type: String, enum: ['general', 'exam', 'event', 'holiday', 'academic', 'facility'], default: 'general' },
  audience: {
    type: { type: String, enum: ['all', 'scheme', 'sections', 'course', 'teachers'], default: 'all' },
    scheme: String,
    sections: [String],
    courseCode: String
  },
  cancelWindow: {
    date: String,
    from: String,
    to: String
  },
  recipientCount: { type: Number, default: 0 },
  cancelledCount: { type: Number, default: 0 },
  pinned: { type: Boolean, default: false },
  createdBy: actorSchema,
  seedTag: { type: String, default: null, index: true }
}, { timestamps: { currentTime: virtualNow } });

announcementSchema.index({ createdAt: -1 });

// ---------------------------------------------------------------------------
// UploadBatch: timetable upload staged for preview -> publish
// ---------------------------------------------------------------------------
const uploadBatchSchema = new Schema({
  status: { type: String, enum: ['draft', 'published', 'discarded'], default: 'draft', index: true },
  scheme: String,
  semester: String,
  filename: String,
  layout: String,
  entries: { type: [Schema.Types.Mixed], default: [] },
  validation: { type: Schema.Types.Mixed, default: {} },
  diff: { type: Schema.Types.Mixed, default: {} },
  stats: { type: Schema.Types.Mixed, default: {} },
  uploadedBy: actorSchema,
  publishedAt: Date,
  publishedBy: actorSchema,
  notifiedCount: Number,
  replacedSnapshot: { type: [Schema.Types.Mixed], default: undefined, select: false },
  seedTag: { type: String, default: null }
}, { timestamps: { currentTime: virtualNow } });

// ---------------------------------------------------------------------------
// AppState: small key/value documents (demo clock, engine state)
// ---------------------------------------------------------------------------
const appStateSchema = new Schema({
  key: { type: String, unique: true, required: true },
  value: { type: Schema.Types.Mixed }
}, { timestamps: { currentTime: virtualNow } });

function model(name, schema) {
  return mongoose.models[name] || mongoose.model(name, schema);
}

module.exports = {
  ClassOverride: () => model('ClassOverride', classOverrideSchema),
  Notification: () => model('Notification', notificationSchema),
  Announcement: () => model('Announcement', announcementSchema),
  UploadBatch: () => model('UploadBatch', uploadBatchSchema),
  AppState: () => model('AppState', appStateSchema)
};
