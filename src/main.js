import './index.css';
import {
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  PEN_PRESETS,
  ERASER_SIZE,
  createBoardState,
  startStroke,
  appendPoints,
  endStroke,
  undoAction,
  redoAction,
  formatDrawingBanner,
} from '../shared/boardLogic.js';
import { createCanvasRenderer } from './canvasRenderer.js';
import { createToolbar } from './toolbar.js';
import { createJoinModal } from './joinModal.js';

const appRoot = document.getElementById('app');

appRoot.innerHTML = `
  <div id="toolbar-slot" class="w-full shrink-0"></div>

  <main class="relative flex-1 min-h-0 w-full flex items-center justify-center p-2.5 sm:p-5 overflow-hidden bg-[#F3F4F6]">
    <!-- Top floating popup showing who is currently drawing -->
    <div
      id="drawing-popup"
      role="status"
      aria-live="polite"
      class="drawing-popup pointer-events-none absolute top-3 sm:top-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/95 backdrop-blur-sm border border-slate-200 shadow-md shadow-slate-900/5 text-sm font-medium text-slate-800 whitespace-nowrap opacity-0 -translate-y-2"
    >
      <span id="drawing-popup-dot" class="w-2.5 h-2.5 rounded-full shrink-0" aria-hidden="true"></span>
      <span id="drawing-popup-text"></span>
    </div>

    <!-- Subtle reconnect banner when socket drops -->
    <div
      id="reconnect-banner"
      role="alert"
      hidden
      class="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-full bg-slate-900/90 text-white text-xs font-medium shadow-md"
    >
      Reconnecting to board…
    </div>

    <!-- Shared fixed-proportion canvas container (3:2 ratio, identical coordinate space for everyone) -->
    <div
      id="canvas-frame"
      class="relative max-w-full max-h-full aspect-[3/2] w-full bg-white border border-slate-200/90 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.06),0_10px_30px_rgba(15,23,42,0.04)] overflow-hidden"
      style="max-width: min(100%, calc((100dvh - 100px) * 1.5), 1200px);"
    >
      <canvas
        id="board-canvas"
        data-testid="board-canvas"
        class="canvas-surface block w-full h-full cursor-crosshair"
        aria-label="Collaborative drawing canvas"
      ></canvas>
    </div>

    <!-- Subtle mobile-only online presence caption below the canvas -->
    <p
      id="mobile-online-count"
      class="md:hidden pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap"
    ></p>
  </main>
`;

const toolbarSlot = document.getElementById('toolbar-slot');
const canvasEl = document.getElementById('board-canvas');
const drawingPopup = document.getElementById('drawing-popup');
const drawingPopupDot = document.getElementById('drawing-popup-dot');
const drawingPopupText = document.getElementById('drawing-popup-text');
const reconnectBanner = document.getElementById('reconnect-banner');
const mobileOnlineCount = document.getElementById('mobile-online-count');

// Local client state
const boardState = createBoardState();
let selfId = null;
let selfName = '';
let joined = false;
let onlineCount = 0;
let canUndo = false;
let canRedo = false;

// Tool selection state
let activeTool = 'pen'; // 'pen' | 'eraser'
let activePenId = 'pen';
let activeColor = '#111827';

// Active local drawing state
let activePointerId = null;
let activeLocalStrokeId = null;
let pendingSendPoints = [];
let flushPointsRaf = 0;
let popupHideTimer = 0;

// WebSocket state
let ws = null;
let reconnectTimer = 0;
let reconnectAttempts = 0;
let isUnloading = false;

const renderer = createCanvasRenderer(canvasEl, () => selfId);

const toolbar = createToolbar(toolbarSlot, {
  onSelectPen(penId) {
    activePenId = penId;
    activeTool = 'pen';
    updateCanvasCursor();
  },
  onSelectColor(hex) {
    activeColor = hex;
    activeTool = 'pen';
    updateCanvasCursor();
  },
  onSelectTool(tool) {
    activeTool = tool;
    updateCanvasCursor();
  },
  onUndo() {
    sendWs({ type: 'board:undo' });
  },
  onRedo() {
    sendWs({ type: 'board:redo' });
  },
});

function getPenPreset() {
  return PEN_PRESETS.find((p) => p.id === activePenId) || PEN_PRESETS[1];
}

function updateCanvasCursor() {
  if (activeTool === 'eraser') {
    canvasEl.style.cursor = 'cell';
  } else {
    canvasEl.style.cursor = 'crosshair';
  }
}

function updateToolbarState() {
  toolbar.update({
    tool: activeTool,
    penId: activePenId,
    color: activeColor,
    canUndo,
    canRedo,
    onlineCount,
  });
  if (mobileOnlineCount) {
    mobileOnlineCount.textContent = onlineCount > 0 ? `${onlineCount} online` : '';
  }
}

function updateBodyState() {
  document.body.dataset.joined = String(joined);
  document.body.dataset.historyCount = String(boardState.history.length);
  document.body.dataset.activeStrokes = String(boardState.activeStrokes.size);
  document.body.dataset.canUndo = String(canUndo);
  document.body.dataset.canRedo = String(canRedo);
}

let popupClearTimer = 0;

function updateDrawingPopup() {
  const entries = Array.from(boardState.activeStrokes.values());
  const banner = formatDrawingBanner(entries, selfId);

  if (banner) {
    clearTimeout(popupHideTimer);
    clearTimeout(popupClearTimer);
    drawingPopupDot.style.backgroundColor = banner.color;
    drawingPopupText.textContent = banner.text;
    drawingPopup.removeAttribute('aria-hidden');
    drawingPopup.classList.remove('opacity-0', '-translate-y-2');
    drawingPopup.classList.add('opacity-100', 'translate-y-0');
    drawingPopup.dataset.visible = 'true';
  } else {
    clearTimeout(popupHideTimer);
    clearTimeout(popupClearTimer);
    popupHideTimer = setTimeout(() => {
      if (boardState.activeStrokes.size === 0) {
        drawingPopup.classList.remove('opacity-100', 'translate-y-0');
        drawingPopup.classList.add('opacity-0', '-translate-y-2');
        drawingPopup.dataset.visible = 'false';
        drawingPopup.setAttribute('aria-hidden', 'true');
        popupClearTimer = setTimeout(() => {
          if (boardState.activeStrokes.size === 0) {
            drawingPopupText.textContent = '';
          }
        }, 200);
      }
    }, 120);
  }
}

function generateStrokeId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `s-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function sendWs(payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
    return true;
  }
  return false;
}

function flushPointBatch() {
  flushPointsRaf = 0;
  if (!activeLocalStrokeId || pendingSendPoints.length === 0) return;
  const batch = pendingSendPoints.splice(0, 64);
  sendWs({
    type: 'stroke:points',
    id: activeLocalStrokeId,
    points: batch,
  });
  if (pendingSendPoints.length > 0) {
    flushPointsRaf = requestAnimationFrame(flushPointBatch);
  }
}

function handleServerMessage(msg) {
  switch (msg.type) {
    case 'board:init': {
      selfId = msg.selfId;
      selfName = msg.selfName;
      onlineCount = Array.isArray(msg.users) ? msg.users.length : 1;

      const s = msg.state;
      boardState.history = Array.isArray(s.history) ? s.history : [];
      boardState.redoStack = [];
      boardState.seenIds = new Set(boardState.history.map((item) => item.id));
      boardState.activeStrokes = new Map();
      if (Array.isArray(s.activeStrokes)) {
        for (const active of s.activeStrokes) {
          boardState.activeStrokes.set(active.id, active);
        }
      }
      canUndo = Boolean(s.canUndo);
      canRedo = Boolean(s.canRedo);

      renderer.setState(boardState.history, boardState.activeStrokes);
      updateToolbarState();
      updateDrawingPopup();
      updateBodyState();
      break;
    }

    case 'users:update': {
      onlineCount = Array.isArray(msg.users) ? msg.users.length : 0;
      updateToolbarState();
      break;
    }

    case 'stroke:start': {
      const stroke = msg.stroke;
      if (!stroke || !stroke.id) break;
      const { added } = startStroke(boardState, stroke);
      if (added) {
        renderer.notifyActiveChanged();
        updateDrawingPopup();
        updateBodyState();
      }
      break;
    }

    case 'stroke:points': {
      if (!msg.id || !Array.isArray(msg.points)) break;
      const accepted = appendPoints(boardState, msg.id, msg.points);
      if (accepted.length > 0) {
        renderer.notifyActiveChanged();
      }
      break;
    }

    case 'stroke:end': {
      const strokeId = msg.id;
      const serverStroke = msg.stroke;
      // Remove active stroke cleanly and commit idempotently
      const hadActive = boardState.activeStrokes.delete(strokeId);
      if (serverStroke && !boardState.seenIds.has(serverStroke.id)) {
        boardState.seenIds.add(serverStroke.id);
        boardState.history.push(serverStroke);
        renderer.appendCommittedStroke(serverStroke);
      } else if (hadActive) {
        renderer.invalidateCommitted();
      }
      canUndo = Boolean(msg.canUndo);
      canRedo = Boolean(msg.canRedo);
      updateToolbarState();
      updateDrawingPopup();
      updateBodyState();
      break;
    }

    case 'board:undo': {
      const targetId = msg.strokeId;
      const idx = boardState.history.findIndex((s) => s.id === targetId);
      if (idx !== -1) {
        const [removed] = boardState.history.splice(idx, 1);
        boardState.redoStack.push(removed);
      } else {
        undoAction(boardState);
      }
      canUndo = Boolean(msg.canUndo);
      canRedo = Boolean(msg.canRedo);
      renderer.invalidateCommitted();
      updateToolbarState();
      updateBodyState();
      break;
    }

    case 'board:redo': {
      const stroke = msg.stroke;
      if (stroke && !boardState.history.some((s) => s.id === stroke.id)) {
        boardState.history.push(stroke);
        boardState.seenIds.add(stroke.id);
        boardState.redoStack = boardState.redoStack.filter((s) => s.id !== stroke.id);
        renderer.appendCommittedStroke(stroke);
      } else {
        redoAction(boardState);
        renderer.invalidateCommitted();
      }
      canUndo = Boolean(msg.canUndo);
      canRedo = Boolean(msg.canRedo);
      updateToolbarState();
      updateBodyState();
      break;
    }

    default:
      break;
  }
}

function connectWebSocket() {
  if (isUnloading) return;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = `${proto}//${window.location.host}/ws`;

  try {
    ws = new WebSocket(url);
  } catch {
    scheduleReconnect();
    return;
  }

  ws.addEventListener('open', () => {
    reconnectAttempts = 0;
    reconnectBanner.hidden = true;
    if (joined && selfName) {
      sendWs({ type: 'user:join', name: selfName });
    }
  });

  ws.addEventListener('message', (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    if (msg) handleServerMessage(msg);
  });

  ws.addEventListener('close', () => {
    if (isUnloading) return;
    if (joined) {
      reconnectBanner.hidden = false;
    }
    scheduleReconnect();
  });

  ws.addEventListener('error', () => {
    // Reconnect handled by close event
  });
}

function scheduleReconnect() {
  clearTimeout(reconnectTimer);
  const delay = Math.min(4000, 400 * Math.pow(1.6, reconnectAttempts++));
  reconnectTimer = setTimeout(connectWebSocket, delay);
}

// Unified Pointer Events drawing (touch, stylus, mouse)
function onPointerDown(e) {
  if (!joined) return;
  if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
  if (activePointerId !== null) return;

  toolbar.closePopovers();
  const pt = renderer.clientToLogical(e.clientX, e.clientY);
  if (!pt) return;

  e.preventDefault();
  try {
    canvasEl.setPointerCapture(e.pointerId);
  } catch {
    // Safe fallback if pointer capture unavailable
  }

  activePointerId = e.pointerId;
  const strokeId = generateStrokeId();
  activeLocalStrokeId = strokeId;
  pendingSendPoints = [];

  const preset = getPenPreset();
  const isEraser = activeTool === 'eraser';
  const stroke = {
    id: strokeId,
    tool: isEraser ? 'eraser' : 'pen',
    penId: isEraser ? 'eraser' : preset.id,
    color: isEraser ? '#FFFFFF' : activeColor,
    size: isEraser ? ERASER_SIZE : preset.size,
    opacity: isEraser ? 1 : preset.opacity ?? 1,
    authorId: selfId || 'local',
    authorName: selfName || 'You',
    points: [pt],
    startedAt: Date.now(),
  };

  startStroke(boardState, stroke);
  renderer.notifyActiveChanged();
  updateDrawingPopup();
  updateBodyState();

  sendWs({
    type: 'stroke:start',
    id: stroke.id,
    tool: stroke.tool,
    penId: stroke.penId,
    color: stroke.color,
    size: stroke.size,
    point: pt,
    startedAt: stroke.startedAt,
  });
}

function onPointerMove(e) {
  if (!joined || e.pointerId !== activePointerId || !activeLocalStrokeId) return;
  e.preventDefault();

  // Capture coalesced high-frequency events for ultra-smooth video-like curves
  const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
  const logicalPoints = [];
  for (let i = 0; i < events.length; i++) {
    const pt = renderer.clientToLogical(events[i].clientX, events[i].clientY);
    if (pt) logicalPoints.push(pt);
  }
  if (logicalPoints.length === 0) return;

  const accepted = appendPoints(boardState, activeLocalStrokeId, logicalPoints);
  if (accepted.length === 0) return;

  renderer.notifyActiveChanged();
  pendingSendPoints.push(...accepted);

  if (!flushPointsRaf) {
    flushPointsRaf = requestAnimationFrame(flushPointBatch);
  }
}

function finishLocalStroke(e) {
  if (e.pointerId !== activePointerId || !activeLocalStrokeId) return;
  const strokeId = activeLocalStrokeId;

  if (flushPointsRaf) {
    cancelAnimationFrame(flushPointsRaf);
    flushPointsRaf = 0;
  }
  if (pendingSendPoints.length > 0) {
    sendWs({
      type: 'stroke:points',
      id: strokeId,
      points: pendingSendPoints.splice(0, pendingSendPoints.length),
    });
  }

  try {
    canvasEl.releasePointerCapture(e.pointerId);
  } catch {
    // Ignore
  }

  // Optimistically commit locally while awaiting authoritative confirmation from server
  const committed = endStroke(boardState, strokeId);
  if (committed) {
    renderer.appendCommittedStroke(committed);
    canUndo = boardState.history.length > 0;
    canRedo = false;
  }

  activePointerId = null;
  activeLocalStrokeId = null;

  sendWs({ type: 'stroke:end', id: strokeId });
  updateToolbarState();
  updateDrawingPopup();
  updateBodyState();
}

canvasEl.addEventListener('pointerdown', onPointerDown);
canvasEl.addEventListener('pointermove', onPointerMove);
canvasEl.addEventListener('pointerup', finishLocalStroke);
canvasEl.addEventListener('pointercancel', finishLocalStroke);

// Keyboard shortcuts for Undo / Redo (equal for everyone)
window.addEventListener('keydown', (e) => {
  if (!joined) return;
  const isMod = e.ctrlKey || e.metaKey;
  if (!isMod) return;
  const key = e.key.toLowerCase();
  if (key === 'z' && !e.shiftKey) {
    e.preventDefault();
    if (canUndo) sendWs({ type: 'board:undo' });
  } else if ((key === 'z' && e.shiftKey) || key === 'y') {
    e.preventDefault();
    if (canRedo) sendWs({ type: 'board:redo' });
  }
});

window.addEventListener('beforeunload', () => {
  isUnloading = true;
  if (ws) ws.close();
});

// Connect socket immediately so joining is instantaneous
connectWebSocket();
updateBodyState();
updateCanvasCursor();

// Handle name join flow (supports ?autostart=1 for automated inspection)
const params = new URLSearchParams(window.location.search);
let joinModal = null;

function completeJoin(name) {
  selfName = name;
  joined = true;
  if (joinModal) {
    joinModal.close();
    joinModal = null;
  }
  if (!sendWs({ type: 'user:join', name })) {
    reconnectBanner.hidden = false;
  }
  updateBodyState();
}

if (params.get('autostart') === '1') {
  completeJoin('Guest');
} else {
  joinModal = createJoinModal(appRoot, (name) => {
    completeJoin(name);
  });
}

// Keep unused constants referenced logically
void CANVAS_WIDTH;
void CANVAS_HEIGHT;
