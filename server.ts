import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import type { RawData } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const VALID_MAPS = new Set(['earth', 'mediterranean', 'desert', 'tundra', 'coastal']);
const VALID_RESOURCES = new Set(['standard', 'high']);
const MAX_ROOMS = 40;
const ROOM_IDLE_MS = 15 * 60 * 1000;
const RECONNECT_GRACE_MS = 30 * 1000;
const MAX_MSG_PER_SEC = 60;

interface RoomConfig {
  mapId: string;
  startingResources: 'standard' | 'high';
  startingEra: 1 | 2;
}

interface PlayerSlot {
  name: string;
  token: string;
  ws: WebSocket | null;
  ready: boolean;
  disconnectedAt: number | null;
}

interface GameRoom {
  code: string;
  createdAt: number;
  lastActivityAt: number;
  started: boolean;
  config: RoomConfig;
  host: PlayerSlot;
  guest: PlayerSlot | null;
}

interface ClientMeta {
  id: string;
  roomCode: string | null;
  role: 'host' | 'guest' | null;
  windowStart: number;
  windowCount: number;
  alive: boolean;
}

const rooms = new Map<string, GameRoom>();
const clients = new Map<WebSocket, ClientMeta>();

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 32; attempt++) {
    const bytes = crypto.randomBytes(4);
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function generateToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

function tokensMatch(a: string, b: string): boolean {
  if (a.length === 0 || a.length !== b.length) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 20);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function sanitizeConfig(raw: unknown): RoomConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const mapId = typeof obj.mapId === 'string' && VALID_MAPS.has(obj.mapId) ? obj.mapId : 'earth';
  const startingResources =
    typeof obj.startingResources === 'string' && VALID_RESOURCES.has(obj.startingResources)
      ? (obj.startingResources as 'standard' | 'high')
      : 'standard';
  const startingEra: 1 | 2 = obj.startingEra === 2 ? 2 : 1;
  return { mapId, startingResources, startingEra };
}

function safeSend(ws: WebSocket | null, payload: unknown): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Socket closed mid-send; handled by close listener
  }
}

function getOpenRoomsList() {
  const list: Array<{
    code: string;
    hostName: string;
    mapId: string;
    startingResources: 'standard' | 'high';
    startingEra: 1 | 2;
    players: number;
  }> = [];
  for (const room of rooms.values()) {
    if (room.started) continue;
    if (room.guest && room.guest.ws) continue;
    if (!room.host.ws) continue;
    list.push({
      code: room.code,
      hostName: room.host.name,
      mapId: room.config.mapId,
      startingResources: room.config.startingResources,
      startingEra: room.config.startingEra,
      players: room.guest ? 2 : 1,
    });
  }
  return list;
}

function broadcastRoomsList(): void {
  const list = getOpenRoomsList();
  for (const [ws, meta] of clients.entries()) {
    if (meta.roomCode === null) {
      safeSend(ws, { type: 'rooms:list', rooms: list });
    }
  }
}

function serializeRoomFor(room: GameRoom, role: 'host' | 'guest', includeToken: boolean) {
  const self = role === 'host' ? room.host : room.guest;
  return {
    code: room.code,
    role,
    faction: role === 'host' ? 'player' : 'enemy',
    started: room.started,
    config: room.config,
    token: includeToken && self ? self.token : undefined,
    host: {
      name: room.host.name,
      ready: true,
      connected: room.host.ws !== null,
    },
    guest: room.guest
      ? {
          name: room.guest.name,
          ready: room.guest.ready,
          connected: room.guest.ws !== null,
        }
      : null,
  };
}

function broadcastRoomState(room: GameRoom): void {
  safeSend(room.host.ws, { type: 'room:state', room: serializeRoomFor(room, 'host', false) });
  if (room.guest) {
    safeSend(room.guest.ws, { type: 'room:state', room: serializeRoomFor(room, 'guest', false) });
  }
}

function removeClientFromRoom(ws: WebSocket, meta: ClientMeta, explicitLeave: boolean): void {
  if (!meta.roomCode || !meta.role) return;
  const room = rooms.get(meta.roomCode);
  const role = meta.role;
  meta.roomCode = null;
  meta.role = null;
  if (!room) return;

  if (role === 'host') {
    if (room.host.ws === ws) room.host.ws = null;
    if (explicitLeave || !room.started) {
      if (room.guest?.ws) {
        const gMeta = clients.get(room.guest.ws);
        if (gMeta) {
          gMeta.roomCode = null;
          gMeta.role = null;
        }
        safeSend(room.guest.ws, { type: 'room:closed', reason: 'غادر المضيف الغرفة.' });
      }
      rooms.delete(room.code);
      broadcastRoomsList();
    } else {
      room.host.disconnectedAt = Date.now();
      safeSend(room.guest?.ws ?? null, { type: 'peer:status', connected: false, name: room.host.name });
      broadcastRoomState(room);
    }
  } else if (role === 'guest' && room.guest) {
    if (room.guest.ws === ws) room.guest.ws = null;
    if (explicitLeave || !room.started) {
      const leavingName = room.guest.name;
      room.guest = null;
      if (room.started) {
        safeSend(room.host.ws, { type: 'peer:status', connected: false, name: leavingName });
      }
      broadcastRoomState(room);
      broadcastRoomsList();
    } else {
      room.guest.disconnectedAt = Date.now();
      safeSend(room.host.ws, { type: 'peer:status', connected: false, name: room.guest.name });
      broadcastRoomState(room);
    }
  }
}

function getLocalIpv4Addresses(): string[] {
  const lan: string[] = [];
  const other: string[] = [];
  const ifaces = os.networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family !== 'IPv4' || entry.internal || !entry.address) continue;
      const addr = entry.address;
      // Skip link-local / APIPA / metadata addresses (169.254.0.0/16)
      if (addr.startsWith('169.254.')) continue;
      if (addr.startsWith('192.168.') || addr.startsWith('10.') || /^172\.(1[6-9]|2\d|3[0-1])\./.test(addr)) {
        lan.push(addr);
      } else {
        other.push(addr);
      }
    }
  }
  return Array.from(new Set([...lan, ...other])).slice(0, 6);
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/network-info', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.json({
      addresses: getLocalIpv4Addresses(),
      port: PORT,
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 128 * 1024 });

  wss.on('connection', (ws: WebSocket) => {
    const meta: ClientMeta = {
      id: crypto.randomUUID(),
      roomCode: null,
      role: null,
      windowStart: Date.now(),
      windowCount: 0,
      alive: true,
    };
    clients.set(ws, meta);
    safeSend(ws, { type: 'rooms:list', rooms: getOpenRoomsList() });

    ws.on('pong', () => {
      meta.alive = true;
    });

    ws.on('message', (raw: RawData) => {
      const now = Date.now();
      if (now - meta.windowStart >= 1000) {
        meta.windowStart = now;
        meta.windowCount = 0;
      }
      meta.windowCount++;
      if (meta.windowCount > MAX_MSG_PER_SEC) {
        return;
      }

      let msg: Record<string, unknown>;
      try {
        const text = typeof raw === 'string' ? raw : raw.toString('utf8');
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
        msg = parsed as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (typeof type !== 'string') return;

      if (type === 'ping') {
        meta.alive = true;
        safeSend(ws, { type: 'pong', t: typeof msg.t === 'number' ? msg.t : now });
        return;
      }

      if (type === 'rooms:list') {
        safeSend(ws, { type: 'rooms:list', rooms: getOpenRoomsList() });
        return;
      }

      if (type === 'room:create') {
        removeClientFromRoom(ws, meta, true);
        if (rooms.size >= MAX_ROOMS) {
          safeSend(ws, { type: 'error', message: 'تم بلوغ الحد الأقصى للغرف النشطة حالياً.' });
          return;
        }
        const code = generateRoomCode();
        const hostName = sanitizeName(msg.name, 'القائد 1');
        const config = sanitizeConfig(msg.config);
        const room: GameRoom = {
          code,
          createdAt: now,
          lastActivityAt: now,
          started: false,
          config,
          host: { name: hostName, token: generateToken(), ws, ready: true, disconnectedAt: null },
          guest: null,
        };
        rooms.set(code, room);
        meta.roomCode = code;
        meta.role = 'host';
        safeSend(ws, { type: 'room:state', room: serializeRoomFor(room, 'host', true) });
        broadcastRoomsList();
        return;
      }

      if (type === 'room:update_config') {
        if (!meta.roomCode || meta.role !== 'host') return;
        const room = rooms.get(meta.roomCode);
        if (!room || room.started) return;
        room.config = sanitizeConfig(msg.config);
        room.lastActivityAt = now;
        broadcastRoomState(room);
        broadcastRoomsList();
        return;
      }

      if (type === 'room:join') {
        const code = sanitizeCode(msg.code);
        if (code.length < 4) {
          safeSend(ws, { type: 'error', message: 'يرجى إدخال رمز غرفة صحيح.' });
          return;
        }
        const room = rooms.get(code);
        if (!room) {
          safeSend(ws, { type: 'error', message: 'لم يتم العثور على غرفة بهذا الرمز.' });
          return;
        }
        const token = typeof msg.token === 'string' ? msg.token : '';

        // Reconnect path for an existing slot holding a matching session token
        if (tokensMatch(token, room.host.token)) {
          if (meta.roomCode !== code || meta.role !== 'host') {
            removeClientFromRoom(ws, meta, true);
          }
          if (room.host.ws && room.host.ws !== ws) {
            const oldMeta = clients.get(room.host.ws);
            if (oldMeta) {
              oldMeta.roomCode = null;
              oldMeta.role = null;
            }
            room.host.ws.close();
          }
          room.host.ws = ws;
          room.host.disconnectedAt = null;
          room.lastActivityAt = now;
          meta.roomCode = code;
          meta.role = 'host';
          safeSend(ws, { type: 'room:state', room: serializeRoomFor(room, 'host', true) });
          safeSend(room.guest?.ws ?? null, { type: 'peer:status', connected: true, name: room.host.name });
          broadcastRoomState(room);
          return;
        }
        if (room.guest && tokensMatch(token, room.guest.token)) {
          if (meta.roomCode !== code || meta.role !== 'guest') {
            removeClientFromRoom(ws, meta, true);
          }
          if (room.guest.ws && room.guest.ws !== ws) {
            const oldMeta = clients.get(room.guest.ws);
            if (oldMeta) {
              oldMeta.roomCode = null;
              oldMeta.role = null;
            }
            room.guest.ws.close();
          }
          room.guest.ws = ws;
          room.guest.disconnectedAt = null;
          room.lastActivityAt = now;
          meta.roomCode = code;
          meta.role = 'guest';
          safeSend(ws, { type: 'room:state', room: serializeRoomFor(room, 'guest', true) });
          safeSend(room.host.ws, { type: 'peer:status', connected: true, name: room.guest.name });
          broadcastRoomState(room);
          return;
        }

        if (room.started) {
          safeSend(ws, { type: 'error', message: 'المباراة قد بدأت بالفعل في هذه الغرفة.' });
          return;
        }
        if (room.guest && room.guest.ws) {
          safeSend(ws, { type: 'error', message: 'الغرفة ممتلئة بالفعل (لاعبان).' });
          return;
        }

        removeClientFromRoom(ws, meta, true);
        const guestName = sanitizeName(msg.name, 'القائد 2');
        room.guest = { name: guestName, token: generateToken(), ws, ready: true, disconnectedAt: null };
        room.lastActivityAt = now;
        meta.roomCode = code;
        meta.role = 'guest';
        safeSend(ws, { type: 'room:state', room: serializeRoomFor(room, 'guest', true) });
        safeSend(room.host.ws, { type: 'room:state', room: serializeRoomFor(room, 'host', false) });
        broadcastRoomsList();
        return;
      }

      if (type === 'room:leave') {
        removeClientFromRoom(ws, meta, true);
        safeSend(ws, { type: 'room:left' });
        safeSend(ws, { type: 'rooms:list', rooms: getOpenRoomsList() });
        return;
      }

      if (type === 'match:start') {
        if (!meta.roomCode || meta.role !== 'host') return;
        const room = rooms.get(meta.roomCode);
        if (!room || room.started) return;
        if (!room.guest || !room.guest.ws) {
          safeSend(ws, { type: 'error', message: 'بانتظار انضمام اللاعب الثاني قبل بدء المباراة.' });
          return;
        }
        room.started = true;
        room.lastActivityAt = now;
        const payload = {
          type: 'match:start',
          code: room.code,
          config: room.config,
          hostName: room.host.name,
          guestName: room.guest.name,
        };
        safeSend(room.host.ws, payload);
        safeSend(room.guest.ws, payload);
        broadcastRoomsList();
        return;
      }

      if (type === 'game:cmd') {
        if (!meta.roomCode || meta.role !== 'guest') return;
        const room = rooms.get(meta.roomCode);
        if (!room || !room.started || !room.host.ws) return;
        if (!msg.cmd || typeof msg.cmd !== 'object' || Array.isArray(msg.cmd)) return;
        room.lastActivityAt = now;
        safeSend(room.host.ws, { type: 'game:cmd', cmd: msg.cmd });
        return;
      }

      if (type === 'game:state') {
        if (!meta.roomCode || meta.role !== 'host') return;
        const room = rooms.get(meta.roomCode);
        if (!room || !room.started || !room.guest?.ws) return;
        if (!msg.snapshot || typeof msg.snapshot !== 'object' || Array.isArray(msg.snapshot)) return;
        room.lastActivityAt = now;
        safeSend(room.guest.ws, { type: 'game:state', snapshot: msg.snapshot });
      }
    });

    ws.on('close', () => {
      removeClientFromRoom(ws, meta, false);
      clients.delete(ws);
    });

    ws.on('error', () => {
      removeClientFromRoom(ws, meta, false);
      clients.delete(ws);
    });
  });

  // Periodic heartbeat & expired room cleanup
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [ws, meta] of clients.entries()) {
      if (!meta.alive) {
        ws.terminate();
        continue;
      }
      meta.alive = false;
      try {
        ws.ping();
      } catch {
        ws.terminate();
      }
    }
    let listChanged = false;
    for (const [code, room] of rooms.entries()) {
      const bothGone = !room.host.ws && (!room.guest || !room.guest.ws);
      const hostExpired = !room.host.ws && room.host.disconnectedAt !== null && now - room.host.disconnectedAt > RECONNECT_GRACE_MS;
      const guestExpired = room.guest && !room.guest.ws && room.guest.disconnectedAt !== null && now - room.guest.disconnectedAt > RECONNECT_GRACE_MS;
      if (guestExpired && room.guest) {
        safeSend(room.host.ws, { type: 'peer:expired', name: room.guest.name });
        room.guest = null;
        if (!room.started) listChanged = true;
      }
      const idleExpired = now - room.lastActivityAt > ROOM_IDLE_MS;
      if (bothGone || hostExpired || idleExpired) {
        const reason = idleExpired ? 'أُغلقت الغرفة لعدم النشاط.' : 'انتهت مهلة اتصال المضيف.';
        if (room.host.ws) {
          const hMeta = clients.get(room.host.ws);
          if (hMeta) {
            hMeta.roomCode = null;
            hMeta.role = null;
          }
          safeSend(room.host.ws, { type: 'room:closed', reason });
        }
        if (room.guest?.ws) {
          const gMeta = clients.get(room.guest.ws);
          if (gMeta) {
            gMeta.roomCode = null;
            gMeta.role = null;
          }
          safeSend(room.guest.ws, { type: 'room:closed', reason });
        }
        rooms.delete(code);
        listChanged = true;
      }
    }
    if (listChanged) broadcastRoomsList();
  }, 10_000);
  cleanupTimer.unref();

  if (!IS_PROD) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexPath = path.resolve(distDir, 'index.html');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Not found');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
