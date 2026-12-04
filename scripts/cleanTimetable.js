/**
 * Clean the timetable collection in place.
 *
 *   node scripts/cleanTimetable.js          # dry run: report only
 *   node scripts/cleanTimetable.js --apply  # write changes
 *
 * - Rows that are not real classes (junk sections, no day/time, mangled course
 *   codes) are moved to the `timetable_quarantine` collection, not deleted.
 * - Course codes: aliases merged ("T& NM" -> "T&NM"), bracket notes such as
 *   "[11.20]" moved to `note`.
 * - Rooms: course names / junk in the room column become '' (shown as "TBA").
 * - Every row gets a `slotKey`.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const { connectDatabase, disconnectDatabase } = require('../config/database');
const N = require('../services/normalize');

const APPLY = process.argv.includes('--apply');

(async () => {
  await connectDatabase();
  const col = mongoose.connection.db.collection('timetables');
  const quarantine = mongoose.connection.db.collection('timetable_quarantine');
  const rows = await col.find({}).toArray();

  const report = { total: rows.length, quarantined: [], courseFixed: 0, notesMoved: 0, roomsCleared: {}, roomsRenamed: 0, slotKeys: 0 };
  const updates = [];
  const toQuarantine = [];

  for (const r of rows) {
    const { code, note: codeNote } = N.normalizeCourseCode(r.courseCode);
    const section = String(r.section || '').toUpperCase().trim();

    let reason = null;
    if (r.day == null || !r.time || !r.time.start || r.time.start.hour == null) reason = 'no day/time';
    else if (r.day < 1 || r.day > 5) reason = 'weekend';
    else if (!N.isValidSection(section)) reason = `junk section "${section}"`;
    else if (/[\t\n]/.test(String(r.courseName || '')) || /\s(CHEM|T&NM)\s/.test(code)) reason = `mangled course "${code}"`;

    if (reason) {
      toQuarantine.push({ ...r, quarantineReason: reason, quarantinedAt: new Date() });
      report.quarantined.push(`${r.schema} ${section || '-'} day ${r.day} ${code}: ${reason}`);
      continue;
    }

    const set = {};
    const nameSplit = N.splitAnnotation(r.courseName);
    const notes = [codeNote, nameSplit.note].filter(Boolean);
    if (code !== r.courseCode) { set.courseCode = code; report.courseFixed++; }
    const displayName = N.courseDisplayName(code, nameSplit.base);
    if (displayName !== r.courseName) set.courseName = displayName;

    const roomInfo = N.normalizeRoom(r.room);
    if (roomInfo.note) notes.push(roomInfo.note);
    if (roomInfo.problem && r.room) {
      report.roomsCleared[String(r.room)] = (report.roomsCleared[String(r.room)] || 0) + 1;
    }
    if (roomInfo.room !== (r.room || '')) {
      if (roomInfo.room) report.roomsRenamed++;
      set.room = roomInfo.room;
    }

    const note = notes.length ? [...new Set(notes)].join(' · ') : null;
    if (note !== (r.note || null)) { set.note = note; if (note) report.notesMoved++; }

    const slotKey = N.slotKeyOf({ ...r, courseCode: code, section });
    if (slotKey !== r.slotKey) { set.slotKey = slotKey; report.slotKeys++; }
    if (section !== r.section) set.section = section;

    if (Object.keys(set).length) updates.push({ updateOne: { filter: { _id: r._id }, update: { $set: set } } });
  }

  console.log(`Rows: ${report.total}`);
  console.log(`Quarantine: ${report.quarantined.length}`);
  report.quarantined.forEach(q => console.log('  - ' + q));
  console.log(`Course codes merged: ${report.courseFixed}`);
  console.log(`Notes moved out of names: ${report.notesMoved}`);
  console.log(`Rooms renamed (C-12 -> C12 etc): ${report.roomsRenamed}`);
  console.log('Rooms cleared to TBA:', JSON.stringify(report.roomsCleared));
  console.log(`Row updates: ${updates.length}`);

  if (!APPLY) {
    console.log('\nDry run. Re-run with --apply to write.');
  } else {
    if (toQuarantine.length) {
      await quarantine.insertMany(toQuarantine);
      await col.deleteMany({ _id: { $in: toQuarantine.map(r => r._id) } });
    }
    if (updates.length) await col.bulkWrite(updates);
    // Duplicate slotKeys would break the effective-schedule merge; report them
    const dups = await col.aggregate([{ $group: { _id: '$slotKey', n: { $sum: 1 }, ids: { $push: '$_id' } } }, { $match: { n: { $gt: 1 } } }]).toArray();
    for (const d of dups) {
      await quarantine.insertMany((await col.find({ _id: { $in: d.ids.slice(1) } }).toArray()).map(r => ({ ...r, quarantineReason: 'duplicate slot', quarantinedAt: new Date() })));
      await col.deleteMany({ _id: { $in: d.ids.slice(1) } });
    }
    console.log(`\nApplied. Duplicate slots removed: ${dups.reduce((a, d) => a + d.n - 1, 0)}. Rows now: ${await col.countDocuments()}`);
  }
  await disconnectDatabase();
})().catch(e => { console.error(e); process.exit(1); });
