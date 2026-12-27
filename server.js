import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  createBoardState,
  normalizeName,
  normalizeRoomCode,
  generateRoomCode,
  validateStrokeStart,
  startStroke,
  appendPoints,
  discardActiveStroke,
  endStroke,
  moveStrokePoints,
  updateStrokeStyle,
  deleteStroke,
  cancelActiveStrokesByAuthor,
  validateSymbolPayload,
  addSymbol,
  updateSymbol,
  deleteSymbol,
  undoAction,
  redoAction,
  clearBoard,
  hasBoardContent,
  getSerializableState,
} from './shared/boardLogic.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = 3000;
const HOST = '0.0.0.0';

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 * 128 });

/** @type {Map<string, { code: string, boardState: ReturnType<typeof createBoardState>, clients: Map<string, any>, createdAt: number, lastActiveAt: number }>} */
const rooms = new Map();
/** @type {Map<string, { id: string, name: string, ws: WebSocket, joined: boolean, isAlive: boolean, roomCode: string | null, room: any }>} */
const clients = new Map();

function getOrCreateRoom(code) {
  let room = rooms.get(code);
  if (!room) {
    room = {
      code,
      boardState: createBoardState(),
      clients: new Map(),
      createdAt: Date.now(),
      lastActiveAt: Date.now(),
    };
    rooms.set(code, room);
  }
  return room;
}

function sendJson(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToRoom(room, payload, excludeClientId = null) {
  if (!room) return;
  const encoded = JSON.stringify(payload);
  for (const [id, client] of room.clients.entries()) {
    if (excludeClientId && id === excludeClientId) continue;
    if (client.joined && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(encoded);
    }
  }
}

function getUserList(room) {
  const list = [];
  if (!room) return list;
  for (const client of room.clients.values()) {
    if (client.joined) {
      list.push({ id: client.id, name: client.name });
    }
  }
  return list;
}

function broadcastUsers(room) {
  if (!room) return;
  broadcastToRoom(room, { type: 'users:update', users: getUserList(room) });
}

function sendBoardState(client) {
  const room = client.room;
  if (!room) return;
  sendJson(client.ws, {
    type: 'board:init',
    selfId: client.id,
    selfName: client.name,
    roomCode: room.code,
    users: getUserList(room),
    state: getSerializableState(room.boardState),
  });
}

function detachClientFromRoom(client) {
  const prevRoom = client.room;
  if (!prevRoom) return;
  const committed = cancelActiveStrokesByAuthor(prevRoom.boardState, client.id);
  prevRoom.clients.delete(client.id);
  prevRoom.lastActiveAt = Date.now();
  for (const stroke of committed) {
    broadcastToRoom(prevRoom, {
      type: 'stroke:end',
      id: stroke.id,
      stroke,
      canUndo: prevRoom.boardState.history.length > 0,
      canRedo: prevRoom.boardState.redoStack.length > 0,
    });
  }
  if (client.joined) {
    broadcastUsers(prevRoom);
  }
  client.room = null;
  client.roomCode = null;
}

wss.on('connection', (ws) => {
  const clientId = crypto.randomUUID();
  const client = {
    id: clientId,
    name: 'Guest',
    ws,
    joined: false,
    isAlive: true,
    roomCode: null,
    room: null,
  };
  clients.set(clientId, client);

  ws.on('pong', () => {
    client.isAlive = true;
  });

  ws.on('message', (rawBuffer) => {
    let message;
    try {
      message = JSON.parse(rawBuffer.toString());
    } catch {
      return;
    }
    if (!message || typeof message.type !== 'string') return;

    if (message.type === 'user:join') {
      const check = normalizeName(message.name);
      if (!check.ok) {
        sendJson(ws, { type: 'error', message: check.error });
        return;
      }
      const roomCheck = normalizeRoomCode(message.roomCode || '10000');
      if (!roomCheck.ok) {
        sendJson(ws, { type: 'error', message: roomCheck.error });
        return;
      }
      if (client.room && client.roomCode !== roomCheck.code) {
        detachClientFromRoom(client);
      }
      const room = getOrCreateRoom(roomCheck.code);
      client.name = check.name;
      client.joined = true;
      client.roomCode = room.code;
      client.room = room;
      room.clients.set(client.id, client);
      room.lastActiveAt = Date.now();
      sendBoardState(client);
      broadcastUsers(room);
      return;
    }

    if (!client.joined || !client.room) {
      sendJson(ws, { type: 'error', message: 'Please enter your name and room code first.' });
      return;
    }

    const room = client.room;
    const boardState = room.boardState;
    room.lastActiveAt = Date.now();

    switch (message.type) {
      case 'stroke:start': {
        const stroke = validateStrokeStart(message, client.name, client.id);
        if (!stroke) return;
        const { added } = startStroke(boardState, stroke);
        if (!added) return;
        broadcastToRoom(room, { type: 'stroke:start', stroke }, client.id);
        break;
      }

      case 'stroke:points': {
        if (typeof message.id !== 'string') return;
        const existing = boardState.activeStrokes.get(message.id);
        if (!existing || existing.authorId !== client.id) return;
        const accepted = appendPoints(boardState, message.id, message.points);
        if (accepted.length === 0) return;
        broadcastToRoom(
          room,
          { type: 'stroke:points', id: message.id, points: accepted },
          client.id
        );
        break;
      }

      case 'stroke:cancel': {
        if (typeof message.id !== 'string') return;
        const existing = boardState.activeStrokes.get(message.id);
        if (!existing || existing.authorId !== client.id) return;
        if (discardActiveStroke(boardState, message.id)) {
          broadcastToRoom(room, { type: 'stroke:cancel', id: message.id }, client.id);
        }
        break;
      }

      case 'stroke:end': {
        if (typeof message.id !== 'string') return;
        const existing = boardState.activeStrokes.get(message.id);
        if (!existing || existing.authorId !== client.id) return;
        const committed = endStroke(boardState, message.id, message.points, message.sharp);
        if (!committed) return;
        broadcastToRoom(room, {
          type: 'stroke:end',
          id: committed.id,
          stroke: committed,
          canUndo: boardState.history.length > 0,
          canRedo: boardState.redoStack.length > 0,
        });
        break;
      }

      case 'stroke:move': {
        if (typeof message.id !== 'string') return;
        const commit = message.commit !== false;
        const moved = moveStrokePoints(
          boardState,
          message.id,
          message.points,
          commit,
          message.beforePoints
        );
        if (!moved) return;
        broadcastToRoom(
          room,
          {
            type: 'stroke:move',
            id: moved.id,
            points: moved.points,
            commit,
            canUndo: boardState.history.length > 0,
            canRedo: boardState.redoStack.length > 0,
          },
          commit ? null : client.id
        );
        break;
      }

      case 'stroke:update': {
        if (typeof message.id !== 'string') return;
        const updated = updateStrokeStyle(
          boardState,
          message.id,
          {
            color: message.color,
            points: message.points,
            sharp: message.sharp,
          },
          true
        );
        if (!updated) return;
        broadcastToRoom(room, {
          type: 'stroke:update',
          id: updated.id,
          color: updated.color,
          points: updated.points,
          sharp: Boolean(updated.sharp),
          canUndo: boardState.history.length > 0,
          canRedo: boardState.redoStack.length > 0,
        });
        break;
      }

      case 'stroke:delete': {
        if (typeof message.id !== 'string') return;
        const removed = deleteStroke(boardState, message.id, true);
        if (!removed) return;
        broadcastToRoom(room, {
          type: 'stroke:delete',
          id: removed.id,
          canUndo: boardState.history.length > 0,
          canRedo: boardState.redoStack.length > 0,
        });
        break;
      }

      case 'symbol:add': {
        const symbol = validateSymbolPayload(message.symbol, client.name, client.id);
        if (!symbol) return;
        const added = addSymbol(boardState, symbol, true);
        if (!added) return;
        broadcastToRoom(room, {
          type: 'symbol:add',
          symbol,
          canUndo: boardState.history.length > 0,
          canRedo: boardState.redoStack.length > 0,
        });
        break;
      }

      case 'symbol:update': {
        if (typeof message.id !== 'string') return;
        const commit = message.commit !== false;
        const beforeSnap = message.before ? validateSymbolPayload(message.before, client.name, client.id) : null;
        const updated = updateSymbol(boardState, message.id, message.patch || {}, commit, beforeSnap);
        if (!updated) return;
        broadcastToRoom(
          room,
          {
            type: 'symbol:update',
            symbol: updated,
            commit,
            canUndo: boardState.history.length > 0,
            canRedo: boardState.redoStack.length > 0,
          },
          commit ? null : client.id
        );
        break;
      }

      case 'symbol:delete': {
        if (typeof message.id !== 'string') return;
        const removed = deleteSymbol(boardState, message.id, true);
        if (!removed) return;
        broadcastToRoom(room, {
          type: 'symbol:delete',
          id: removed.id,
          canUndo: boardState.history.length > 0,
          canRedo: boardState.redoStack.length > 0,
        });
        break;
      }

      case 'board:clear': {
        const cleared = clearBoard(boardState, true);
        if (!cleared) return;
        broadcastToRoom(room, {
          type: 'board:clear',
          state: getSerializableState(boardState),
          byName: client.name,
        });
        break;
      }

      case 'board:undo': {
        const undone = undoAction(boardState);
        if (!undone) return;
        const isBoardClear = undone.opType === 'board:clear';
        const isStrokeMove = undone.opType === 'stroke:move';
        const isStrokeUpdate = undone.opType === 'stroke:update';
        const isStrokeDelete = undone.opType === 'stroke:delete';
        const isSymbolOp = undone.opType && !isBoardClear && !isStrokeMove && !isStrokeUpdate && !isStrokeDelete;
        broadcastToRoom(room, {
          type: 'board:undo',
          strokeId: undone.opType ? null : undone.id,
          movedStroke: isStrokeMove
            ? { id: undone.strokeId, points: undone.beforePoints }
            : null,
          updatedStroke: isStrokeUpdate
            ? { id: undone.strokeId, ...undone.before }
            : null,
          restoredStroke: isStrokeDelete
            ? { stroke: undone.stroke, index: undone.index }
            : null,
          deletedStrokeId: null,
          symbols: isSymbolOp ? boardState.symbols : null,
          fullState: isBoardClear ? getSerializableState(boardState) : null,
          byName: client.name,
          canUndo: boardState.history.length > 0,
          canRedo: boardState.redoStack.length > 0,
          canClear: hasBoardContent(boardState),
        });
        break;
      }

      case 'board:redo': {
        const redone = redoAction(boardState);
        if (!redone) return;
        const isBoardClear = redone.opType === 'board:clear';
        const isStrokeMove = redone.opType === 'stroke:move';
        const isStrokeUpdate = redone.opType === 'stroke:update';
        const isStrokeDelete = redone.opType === 'stroke:delete';
        const isSymbolOp = redone.opType && !isBoardClear && !isStrokeMove && !isStrokeUpdate && !isStrokeDelete;
        broadcastToRoom(room, {
          type: 'board:redo',
          stroke: redone.opType ? null : redone,
          movedStroke: isStrokeMove
            ? { id: redone.strokeId, points: redone.afterPoints }
            : null,
          updatedStroke: isStrokeUpdate
            ? { id: redone.strokeId, ...redone.after }
            : null,
          restoredStroke: null,
          deletedStrokeId: isStrokeDelete ? redone.strokeId : null,
          symbols: isSymbolOp ? boardState.symbols : null,
          fullState: isBoardClear ? getSerializableState(boardState) : null,
          byName: client.name,
          canUndo: boardState.history.length > 0,
          canRedo: boardState.redoStack.length > 0,
          canClear: hasBoardContent(boardState),
        });
        break;
      }

      case 'board:sync': {
        sendBoardState(client);
        break;
      }

      default:
        break;
    }
  });

  ws.on('close', () => {
    detachClientFromRoom(client);
    clients.delete(clientId);
  });

  ws.on('error', () => {
    // Handled cleanly by close listener
  });
});

// Heartbeat to detect dropped connections and clean up active drawer popups
const heartbeatInterval = setInterval(() => {
  for (const client of clients.values()) {
    if (!client.isAlive) {
      client.ws.terminate();
      continue;
    }
    client.isAlive = false;
    client.ws.ping();
  }
}, 25000);

wss.on('close', () => {
  clearInterval(heartbeatInterval);
});

app.post('/api/rooms', (_req, res) => {
  const code = generateRoomCode(rooms.keys(), () => crypto.randomInt(0, 1_000_000) / 1_000_000);
  getOrCreateRoom(code);
  res.json({ ok: true, code });
});

app.get('/api/health', (_req, res) => {
  let activeUsers = 0;
  for (const room of rooms.values()) {
    activeUsers += getUserList(room).length;
  }
  res.json({ ok: true, rooms: rooms.size, users: activeUsers });
});

async function startServer() {
  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const useStaticProd = process.env.NODE_ENV === 'production' && fs.existsSync(distIndex);

  if (useStaticProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(distIndex);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, HOST, () => {
    console.log(`LiveCanvas listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
