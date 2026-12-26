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

const boardState = createBoardState();
/** @type {Map<string, { id: string, name: string, ws: WebSocket, joined: boolean, isAlive: boolean }>} */
const clients = new Map();

function sendJson(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcast(payload, excludeClientId = null) {
  const encoded = JSON.stringify(payload);
  for (const [id, client] of clients.entries()) {
    if (excludeClientId && id === excludeClientId) continue;
    if (client.joined && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(encoded);
    }
  }
}

function getUserList() {
  const list = [];
  for (const client of clients.values()) {
    if (client.joined) {
      list.push({ id: client.id, name: client.name });
    }
  }
  return list;
}

function broadcastUsers() {
  const users = getUserList();
  broadcast({ type: 'users:update', users });
}

function sendBoardState(client) {
  sendJson(client.ws, {
    type: 'board:init',
    selfId: client.id,
    selfName: client.name,
    users: getUserList(),
    state: getSerializableState(boardState),
  });
}

wss.on('connection', (ws) => {
  const clientId = crypto.randomUUID();
  const client = {
    id: clientId,
    name: 'Guest',
    ws,
    joined: false,
    isAlive: true,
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
      client.name = check.name;
      client.joined = true;
      sendBoardState(client);
      broadcastUsers();
      return;
    }

    if (!client.joined) {
      sendJson(ws, { type: 'error', message: 'Please enter your name first.' });
      return;
    }

    switch (message.type) {
      case 'stroke:start': {
        const stroke = validateStrokeStart(message, client.name, client.id);
        if (!stroke) return;
        const { added } = startStroke(boardState, stroke);
        if (!added) return;
        broadcast({ type: 'stroke:start', stroke }, client.id);
        break;
      }

      case 'stroke:points': {
        if (typeof message.id !== 'string') return;
        const existing = boardState.activeStrokes.get(message.id);
        if (!existing || existing.authorId !== client.id) return;
        const accepted = appendPoints(boardState, message.id, message.points);
        if (accepted.length === 0) return;
        broadcast(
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
          broadcast({ type: 'stroke:cancel', id: message.id }, client.id);
        }
        break;
      }

      case 'stroke:end': {
        if (typeof message.id !== 'string') return;
        const existing = boardState.activeStrokes.get(message.id);
        if (!existing || existing.authorId !== client.id) return;
        const committed = endStroke(boardState, message.id, message.points, message.sharp);
        if (!committed) return;
        broadcast({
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
        broadcast(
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
        broadcast({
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
        broadcast({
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
        broadcast({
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
        broadcast(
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
        broadcast({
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
        broadcast({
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
        broadcast({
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
        broadcast({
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
    const committed = cancelActiveStrokesByAuthor(boardState, clientId);
    clients.delete(clientId);
    for (const stroke of committed) {
      broadcast({
        type: 'stroke:end',
        id: stroke.id,
        stroke,
        canUndo: boardState.history.length > 0,
        canRedo: boardState.redoStack.length > 0,
      });
    }
    if (client.joined) {
      broadcastUsers();
    }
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

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, users: getUserList().length });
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
