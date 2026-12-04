/**
 * Socket.IO: authenticated connections joined to rooms
 *   user:<id>       every notification for that person
 *   role:<role>     admin activity feed, role-wide events
 *   section:<SEC>   "refresh your classes" events for a section
 */
const { Server } = require('socket.io');
const { resolveUserFromToken } = require('../middleware/auth');
const dir = require('./directory');
const clock = require('./clock');

let io = null;

function init(httpServer, corsOptions) {
  io = new Server(httpServer, {
    cors: corsOptions,
    connectionStateRecovery: { maxDisconnectionDuration: 2 * 60 * 1000 }
  });

  io.use(async (socket, next) => {
    try {
      const user = await resolveUserFromToken(socket.handshake.auth && socket.handshake.auth.token);
      if (!user) return next(new Error('unauthorized'));
      socket.data.user = user;
      next();
    } catch (e) {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', socket => {
    const u = socket.data.user;
    socket.join(`user:${u.id}`);
    socket.join(`role:${u.role}`);
    for (const s of dir.sectionsOf(u.id)) socket.join(`section:${s}`);
    socket.emit('demo:clock', clock.snapshot());
    broadcastPresence();
    socket.on('disconnect', () => broadcastPresence());
  });

  clock.onChange(snap => io.emit('demo:clock', snap));
  return io;
}

function presence() {
  const counts = { admin: 0, teacher: 0, student: 0 };
  if (!io) return counts;
  for (const [, socket] of io.of('/').sockets) {
    const r = socket.data.user && socket.data.user.role;
    if (counts[r] !== undefined) counts[r]++;
  }
  return counts;
}

let presenceTimer = null;
function broadcastPresence() {
  if (!io || presenceTimer) return;
  presenceTimer = setTimeout(() => {
    presenceTimer = null;
    io.to('role:admin').emit('presence', presence());
  }, 300);
}

function toUser(id, event, payload) { if (io) io.to(`user:${id}`).emit(event, payload); }
function toSection(section, event, payload) { if (io) io.to(`section:${section}`).emit(event, payload); }
function toRole(role, event, payload) { if (io) io.to(`role:${role}`).emit(event, payload); }
function toAll(event, payload) { if (io) io.emit(event, payload); }

/** Re-join section rooms after the directory changes (seed / publish) */
function refreshRooms() {
  if (!io) return;
  for (const [, socket] of io.of('/').sockets) {
    const u = socket.data.user;
    for (const room of socket.rooms) if (room.startsWith('section:')) socket.leave(room);
    for (const s of dir.sectionsOf(u.id)) socket.join(`section:${s}`);
  }
}

module.exports = { init, toUser, toSection, toRole, toAll, presence, refreshRooms, get io() { return io; } };
