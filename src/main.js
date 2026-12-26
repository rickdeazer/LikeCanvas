import './index.css';
import {
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  MIN_ZOOM,
  MAX_ZOOM,
  USERNAME_STORAGE_KEY,
  PEN_PRESETS,
  ERASER_SIZE,
  createBoardState,
  startStroke,
  appendPoints,
  discardActiveStroke,
  endStroke,
  moveStrokePoints,
  addSymbol,
  updateSymbol,
  deleteSymbol,
  hitTestSymbol,
  validateSymbolPayload,
  undoAction,
  redoAction,
  formatDrawingBanner,
  clampZoom,
  zoomToPercent,
  formatScreenshotFilename,
  serializeSavedUser,
  parseSavedUser,
} from '../shared/boardLogic.js';
import { beautifyStrokePoints, hitTestStroke, getStrokeBounds } from '../shared/shapeSnap.js';
import { DEFAULT_SYMBOL_COLOR } from '../shared/symbolsDef.js';
import { createCanvasRenderer } from './canvasRenderer.js';
import { createToolbar } from './toolbar.js';
import { createJoinModal } from './joinModal.js';
import { createSymbolsPanel } from './symbols.js';
import { createSymbolOverlay } from './symbolOverlay.js';

const appRoot = document.getElementById('app');

appRoot.innerHTML = `
  <div id="toolbar-slot" class="w-full shrink-0"></div>

  <div id="workspace-shell" class="workspace-shell bg-[#F3F4F6]">
    <!-- Responsive electrical symbols panel: top strip on mobile portrait, right slide drawer on mobile landscape, right sidebar on desktop -->
    <aside id="symbols-panel" class="symbols-panel"></aside>
    <div id="symbols-backdrop" class="symbols-backdrop" data-open="false" aria-hidden="true"></div>
    <button
      type="button"
      id="btn-symbols-toggle"
      aria-label="Open symbols panel"
      aria-expanded="false"
      aria-controls="symbols-panel"
      class="symbols-toggle-btn"
    ></button>

    <main id="canvas-area" class="canvas-area">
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

      <!-- Scrollable viewport so zoomed-in canvas can pan smoothly to any detail -->
      <div
        id="canvas-viewport"
        class="flex-1 min-h-0 w-full overflow-auto flex"
      >
        <div class="m-auto shrink-0 p-2 sm:p-4">
          <!-- Shared fixed-proportion canvas container (3:2 ratio, identical coordinate space for everyone) -->
          <div
            id="canvas-frame"
            class="relative bg-white border border-slate-200/90 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.06),0_10px_30px_rgba(15,23,42,0.04)]"
          >
            <canvas
              id="board-canvas"
              data-testid="board-canvas"
              class="canvas-surface block w-full h-full cursor-crosshair rounded-2xl"
              aria-label="Collaborative drawing canvas"
            ></canvas>
            <div
              id="local-cursor"
              data-testid="local-cursor"
              aria-hidden="true"
              hidden
              class="pointer-events-none absolute top-0 left-0 z-30 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center rounded-full"
            ></div>
          </div>
        </div>
      </div>
    </main>
  </div>

  <footer class="relative z-20 shrink-0 w-full bg-white/95 backdrop-blur-md border-t border-slate-200 px-3 pt-1.5 pb-1.5">
    <div class="w-full max-w-[1260px] mx-auto flex items-center justify-center gap-2.5 relative">
      <!-- In-place morphing Zoom button: pressing turns the button itself into a slider; releasing returns it to a button -->
      <button
        type="button"
        id="btn-zoom"
        role="slider"
        aria-label="Zoom"
        aria-valuemin="100"
        aria-valuemax="300"
        aria-valuenow="100"
        aria-valuetext="100%"
        data-sliding="false"
        title="Press and slide left or right to zoom"
        class="zoom-morph-btn shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1"
      >
        <span id="zoom-morph-fill" class="zoom-morph-fill" style="width: 0%;" aria-hidden="true"></span>
        <span class="zoom-morph-track" aria-hidden="true">
          <span id="zoom-morph-track-fill" class="zoom-morph-track-fill" style="width: 0%;"></span>
          <span id="zoom-morph-thumb" class="zoom-morph-thumb" style="left: 0%;"></span>
        </span>
        <span class="zoom-morph-label">Zoom</span>
        <span id="zoom-morph-readout" class="zoom-morph-readout" aria-hidden="true">100%</span>
      </button>

      <!-- Screenshot download button -->
      <button
        type="button"
        id="btn-screenshot"
        aria-label="Take screenshot"
        class="min-h-[40px] px-3.5 rounded-xl bg-white hover:bg-slate-50 active:bg-slate-100 border border-slate-200 flex items-center justify-center gap-1.5 text-sm font-medium text-slate-800 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
          <circle cx="12" cy="13" r="3" />
        </svg>
        <span id="btn-screenshot-label">Screenshot</span>
      </button>

      <!-- Subtle mobile-only online presence caption -->
      <span
        id="mobile-online-count"
        class="md:hidden absolute right-1 text-[11px] font-medium text-slate-500 tabular-nums whitespace-nowrap pointer-events-none"
      ></span>
    </div>

    <p class="mt-1 text-center text-[11px] font-medium text-slate-500 tracking-wide leading-tight">
      Product of Relay Programming Company
    </p>
  </footer>
`;

const toolbarSlot = document.getElementById('toolbar-slot');
const symbolsPanelEl = document.getElementById('symbols-panel');
const symbolsToggleBtn = document.getElementById('btn-symbols-toggle');
const symbolsBackdrop = document.getElementById('symbols-backdrop');
const canvasViewport = document.getElementById('canvas-viewport');
const canvasFrame = document.getElementById('canvas-frame');
const canvasEl = document.getElementById('board-canvas');
const localCursorEl = document.getElementById('local-cursor');
const drawingPopup = document.getElementById('drawing-popup');
const drawingPopupDot = document.getElementById('drawing-popup-dot');
const drawingPopupText = document.getElementById('drawing-popup-text');
const reconnectBanner = document.getElementById('reconnect-banner');
const mobileOnlineCount = document.getElementById('mobile-online-count');
const btnZoom = document.getElementById('btn-zoom');
const zoomMorphFill = document.getElementById('zoom-morph-fill');
const zoomMorphTrackFill = document.getElementById('zoom-morph-track-fill');
const zoomMorphThumb = document.getElementById('zoom-morph-thumb');
const zoomMorphReadout = document.getElementById('zoom-morph-readout');
const btnScreenshot = document.getElementById('btn-screenshot');
const btnScreenshotLabel = document.getElementById('btn-screenshot-label');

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

// Long-press stroke moving state (cancels immediately on movement >= 7px so drawing over lines always works)
const LONG_PRESS_MS = 380;
const LONG_PRESS_MOVE_TOL_PX = 7;
let longPressTimer = 0;
let longPressCandidate = null;
let movingStroke = null;
let moveSendRaf = 0;

// High-contrast PC mouse cursor state
let cursorOverCanvas = false;
let cursorLogicalPt = null;
let lastPointerType = 'mouse';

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
  if (movingStroke) {
    canvasEl.style.cursor = 'grabbing';
  } else if (cursorOverCanvas && lastPointerType === 'mouse' && joined) {
    canvasEl.style.cursor = 'none';
  } else if (activeTool === 'eraser') {
    canvasEl.style.cursor = 'cell';
  } else {
    canvasEl.style.cursor = 'crosshair';
  }
  updateLocalCursorVisual();
}

function updateLocalCursorVisual() {
  if (!localCursorEl) return;
  if (!cursorOverCanvas || lastPointerType !== 'mouse' || !joined || !cursorLogicalPt) {
    localCursorEl.hidden = true;
    return;
  }

  localCursorEl.hidden = false;
  localCursorEl.style.left = `${(cursorLogicalPt.x / CANVAS_WIDTH) * 100}%`;
  localCursorEl.style.top = `${(cursorLogicalPt.y / CANVAS_HEIGHT) * 100}%`;

  const scale = canvasFrame.clientWidth > 0 ? canvasFrame.clientWidth / CANVAS_WIDTH : 1;

  if (movingStroke) {
    localCursorEl.style.width = '28px';
    localCursorEl.style.height = '28px';
    localCursorEl.style.backgroundColor = 'rgba(2, 132, 199, 0.14)';
    localCursorEl.style.border = '2px solid #0284C7';
    localCursorEl.style.boxShadow = '0 0 0 2px rgba(255,255,255,0.92), 0 2px 6px rgba(15,23,42,0.22)';
    localCursorEl.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0284C7" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 9 2 12 5 15"/><polyline points="9 5 12 2 15 5"/><polyline points="15 19 12 22 9 19"/><polyline points="19 9 22 12 19 15"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="12" y1="2" x2="12" y2="22"/></svg>`;
    return;
  }

  if (activeTool === 'eraser') {
    const px = Math.max(18, Math.round(ERASER_SIZE * scale));
    localCursorEl.style.width = `${px}px`;
    localCursorEl.style.height = `${px}px`;
    localCursorEl.style.backgroundColor = 'rgba(255, 255, 255, 0.65)';
    localCursorEl.style.border = '2px solid #0F172A';
    localCursorEl.style.boxShadow = 'inset 0 0 0 1.5px rgba(255,255,255,0.95), 0 0 0 1.5px rgba(255,255,255,0.9), 0 2px 6px rgba(15,23,42,0.18)';
    localCursorEl.innerHTML = '';
    return;
  }

  const preset = getPenPreset();
  const dotPx = Math.max(6, Math.round(preset.size * scale));
  const ringPx = Math.max(22, dotPx + 12);
  const dotOpacity = preset.opacity ?? 1;
  localCursorEl.style.width = `${ringPx}px`;
  localCursorEl.style.height = `${ringPx}px`;
  localCursorEl.style.backgroundColor = 'rgba(255, 255, 255, 0.45)';
  localCursorEl.style.border = '1.8px solid #0F172A';
  localCursorEl.style.boxShadow = '0 0 0 2px rgba(255,255,255,0.94), 0 2px 6px rgba(15,23,42,0.22)';
  localCursorEl.innerHTML = `<span style="position:relative;display:block;width:${dotPx}px;height:${dotPx}px;border-radius:9999px;background:${activeColor};opacity:${dotOpacity};box-shadow:0 0 0 1px rgba(255,255,255,0.85);"></span><span style="position:absolute;top:-5px;left:50%;width:1.5px;height:6px;transform:translateX(-50%);background:#0F172A;border-radius:1px;"></span><span style="position:absolute;bottom:-5px;left:50%;width:1.5px;height:6px;transform:translateX(-50%);background:#0F172A;border-radius:1px;"></span><span style="position:absolute;left:-5px;top:50%;height:1.5px;width:6px;transform:translateY(-50%);background:#0F172A;border-radius:1px;"></span><span style="position:absolute;right:-5px;top:50%;height:1.5px;width:6px;transform:translateY(-50%);background:#0F172A;border-radius:1px;"></span>`;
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
  document.body.dataset.symbolCount = String(boardState.symbols.length);
  document.body.dataset.activeStrokes = String(boardState.activeStrokes.size);
  document.body.dataset.canUndo = String(canUndo);
  document.body.dataset.canRedo = String(canRedo);
  document.body.dataset.zoom = String(zoomToPercent(currentZoom));
  document.body.dataset.movingStroke = movingStroke ? movingStroke.strokeId : '';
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
      boardState.symbols = Array.isArray(s.symbols) ? s.symbols : [];
      boardState.seenIds = new Set(boardState.history.map((item) => item.id));
      boardState.activeStrokes = new Map();
      if (Array.isArray(s.activeStrokes)) {
        for (const active of s.activeStrokes) {
          boardState.activeStrokes.set(active.id, active);
        }
      }
      canUndo = Boolean(s.canUndo);
      canRedo = Boolean(s.canRedo);

      renderer.setState(boardState.history, boardState.activeStrokes, boardState.symbols);
      symbolOverlay.sync();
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

    case 'stroke:cancel': {
      if (!msg.id) break;
      if (boardState.activeStrokes.delete(msg.id)) {
        renderer.notifyActiveChanged();
        updateDrawingPopup();
        updateBodyState();
      }
      break;
    }

    case 'stroke:end': {
      const strokeId = msg.id;
      const serverStroke = msg.stroke;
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

    case 'stroke:move': {
      if (msg.id && Array.isArray(msg.points)) {
        if (!movingStroke || movingStroke.strokeId !== msg.id) {
          moveStrokePoints(boardState, msg.id, msg.points, false);
          renderer.invalidateCommitted();
        }
      }
      if (msg.commit) {
        canUndo = Boolean(msg.canUndo);
        canRedo = Boolean(msg.canRedo);
        updateToolbarState();
        updateBodyState();
      }
      break;
    }

    case 'symbol:add': {
      if (msg.symbol && addSymbol(boardState, msg.symbol, false)) {
        renderer.setSymbols(boardState.symbols);
      }
      canUndo = Boolean(msg.canUndo);
      canRedo = Boolean(msg.canRedo);
      symbolOverlay.sync();
      updateToolbarState();
      updateBodyState();
      break;
    }

    case 'symbol:update': {
      if (msg.symbol && !symbolOverlay.isDragging()) {
        updateSymbol(boardState, msg.symbol.id, msg.symbol, false);
        renderer.setSymbols(boardState.symbols);
        symbolOverlay.sync();
      }
      if (msg.commit) {
        canUndo = Boolean(msg.canUndo);
        canRedo = Boolean(msg.canRedo);
        updateToolbarState();
        updateBodyState();
      }
      break;
    }

    case 'symbol:delete': {
      if (msg.id) {
        deleteSymbol(boardState, msg.id, false);
        if (symbolOverlay.getSelectedId() === msg.id) {
          symbolOverlay.select(null);
        }
        renderer.setSymbols(boardState.symbols);
      }
      canUndo = Boolean(msg.canUndo);
      canRedo = Boolean(msg.canRedo);
      updateToolbarState();
      updateBodyState();
      break;
    }

    case 'board:undo': {
      if (msg.movedStroke && msg.movedStroke.id && Array.isArray(msg.movedStroke.points)) {
        moveStrokePoints(boardState, msg.movedStroke.id, msg.movedStroke.points, false);
        renderer.invalidateCommitted();
      } else if (Array.isArray(msg.symbols)) {
        boardState.symbols = msg.symbols;
        renderer.setSymbols(boardState.symbols);
        symbolOverlay.sync();
      } else {
        const targetId = msg.strokeId;
        const idx = boardState.history.findIndex((s) => s.id === targetId);
        if (idx !== -1) {
          const [removed] = boardState.history.splice(idx, 1);
          boardState.redoStack.push(removed);
        } else {
          undoAction(boardState);
        }
        renderer.invalidateCommitted();
      }
      canUndo = Boolean(msg.canUndo);
      canRedo = Boolean(msg.canRedo);
      updateToolbarState();
      updateBodyState();
      break;
    }

    case 'board:redo': {
      if (msg.movedStroke && msg.movedStroke.id && Array.isArray(msg.movedStroke.points)) {
        moveStrokePoints(boardState, msg.movedStroke.id, msg.movedStroke.points, false);
        renderer.invalidateCommitted();
      } else if (Array.isArray(msg.symbols)) {
        boardState.symbols = msg.symbols;
        renderer.setSymbols(boardState.symbols);
        symbolOverlay.sync();
      } else {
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

// Unified Pointer Events drawing (with smart tap-to-select for placed symbols)
let pendingSymbolTap = null;

function beginStrokeAt(pointerId, pt) {
  activePointerId = pointerId;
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

function clearLongPressTimer() {
  if (longPressTimer) {
    clearTimeout(longPressTimer);
    longPressTimer = 0;
  }
}

function flushMoveStrokeSend() {
  moveSendRaf = 0;
  if (!movingStroke) return;
  sendWs({
    type: 'stroke:move',
    id: movingStroke.strokeId,
    points: movingStroke.currentPoints,
    commit: false,
  });
}

function onPointerDown(e) {
  if (!joined) return;
  if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
  if (activePointerId !== null || pendingSymbolTap !== null) return;

  lastPointerType = e.pointerType || 'mouse';
  toolbar.closePopovers();
  const pt = renderer.clientToLogical(e.clientX, e.clientY);
  if (!pt) return;

  if (lastPointerType === 'mouse') {
    cursorOverCanvas = true;
    cursorLogicalPt = pt;
    updateCanvasCursor();
  } else {
    cursorOverCanvas = false;
    updateLocalCursorVisual();
  }

  e.preventDefault();
  try {
    canvasEl.setPointerCapture(e.pointerId);
  } catch {
    // Safe fallback if pointer capture unavailable
  }

  // If tapping a placed symbol with pen, wait briefly to see if it's a tap (select) or drag (draw)
  const hitSym = activeTool === 'pen' ? hitTestSymbol(boardState.symbols, pt, 8) : null;
  if (hitSym) {
    pendingSymbolTap = { pointerId: e.pointerId, startPt: pt, symbolId: hitSym.id };
    return;
  }

  // Tapping empty canvas deselects any currently selected symbol
  if (symbolOverlay.getSelectedId()) {
    symbolOverlay.select(null);
  }

  beginStrokeAt(e.pointerId, pt);

  // If pressing on an existing drawn stroke with pen, arm long-press move mode.
  // Moving >= 7px before 380ms cancels immediately so drawing over existing ink is never blocked.
  if (activeTool === 'pen') {
    const hitLine = hitTestStroke(boardState.history, pt, 10);
    if (hitLine && Array.isArray(hitLine.points) && hitLine.points.length > 0) {
      const candidate = {
        pointerId: e.pointerId,
        strokeId: hitLine.id,
        startPt: pt,
        startClientX: e.clientX,
        startClientY: e.clientY,
        beforePoints: hitLine.points.map((p) => ({ ...p })),
      };
      longPressCandidate = candidate;
      clearLongPressTimer();
      longPressTimer = setTimeout(() => {
        longPressTimer = 0;
        if (
          !longPressCandidate ||
          longPressCandidate.pointerId !== candidate.pointerId ||
          activePointerId !== candidate.pointerId
        ) {
          return;
        }

        // Switch cleanly from dot-drawing to moving the target stroke
        const tempStrokeId = activeLocalStrokeId;
        if (flushPointsRaf) {
          cancelAnimationFrame(flushPointsRaf);
          flushPointsRaf = 0;
        }
        pendingSendPoints = [];
        if (tempStrokeId) {
          discardActiveStroke(boardState, tempStrokeId);
          sendWs({ type: 'stroke:cancel', id: tempStrokeId });
          activeLocalStrokeId = null;
        }

        movingStroke = {
          pointerId: candidate.pointerId,
          strokeId: candidate.strokeId,
          startPt: candidate.startPt,
          beforePoints: candidate.beforePoints,
          currentPoints: candidate.beforePoints.map((p) => ({ ...p })),
          moved: false,
        };
        longPressCandidate = null;
        renderer.setHighlightedStroke(movingStroke.strokeId);
        renderer.notifyActiveChanged();
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(15);
        }
        updateCanvasCursor();
        updateDrawingPopup();
        updateBodyState();
      }, LONG_PRESS_MS);
    }
  }
}

function onPointerMove(e) {
  lastPointerType = e.pointerType || 'mouse';
  const pt = renderer.clientToLogical(e.clientX, e.clientY);

  if (lastPointerType === 'mouse' && pt && joined) {
    const entered = !cursorOverCanvas;
    cursorOverCanvas = true;
    cursorLogicalPt = pt;
    if (entered) {
      updateCanvasCursor();
    } else {
      updateLocalCursorVisual();
    }
  }

  if (!joined) return;

  if (pendingSymbolTap && e.pointerId === pendingSymbolTap.pointerId) {
    if (pt && Math.hypot(pt.x - pendingSymbolTap.startPt.x, pt.y - pendingSymbolTap.startPt.y) >= 6) {
      const startPt = pendingSymbolTap.startPt;
      pendingSymbolTap = null;
      symbolOverlay.select(null);
      beginStrokeAt(e.pointerId, startPt);
      onPointerMove(e);
    }
    return;
  }

  if (movingStroke && e.pointerId === movingStroke.pointerId && pt) {
    e.preventDefault();
    const rawDx = pt.x - movingStroke.startPt.x;
    const rawDy = pt.y - movingStroke.startPt.y;
    const bounds = getStrokeBounds(movingStroke.beforePoints);
    let dx = rawDx;
    let dy = rawDy;
    if (bounds) {
      dx = Math.max(-bounds.minX, Math.min(CANVAS_WIDTH - bounds.maxX, rawDx));
      dy = Math.max(-bounds.minY, Math.min(CANVAS_HEIGHT - bounds.maxY, rawDy));
    }
    const shifted = movingStroke.beforePoints.map((p) => ({
      x: Math.round((p.x + dx) * 10) / 10,
      y: Math.round((p.y + dy) * 10) / 10,
    }));
    movingStroke.currentPoints = shifted;
    movingStroke.moved = true;
    moveStrokePoints(boardState, movingStroke.strokeId, shifted, false);
    renderer.invalidateCommitted();
    if (!moveSendRaf) {
      moveSendRaf = requestAnimationFrame(flushMoveStrokeSend);
    }
    return;
  }

  if (longPressCandidate && e.pointerId === longPressCandidate.pointerId) {
    const moveDist = Math.hypot(
      e.clientX - longPressCandidate.startClientX,
      e.clientY - longPressCandidate.startClientY
    );
    if (moveDist >= LONG_PRESS_MOVE_TOL_PX) {
      clearLongPressTimer();
      longPressCandidate = null;
    }
  }

  if (e.pointerId !== activePointerId || !activeLocalStrokeId) return;
  e.preventDefault();

  // Capture coalesced high-frequency events for ultra-smooth video-like curves
  // (fall back to [e] when a browser/synthetic event returns an empty coalesced list)
  const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : null;
  const events = coalesced && coalesced.length > 0 ? coalesced : [e];
  const logicalPoints = [];
  for (let i = 0; i < events.length; i++) {
    const evtPt = renderer.clientToLogical(events[i].clientX, events[i].clientY);
    if (evtPt) logicalPoints.push(evtPt);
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
  if (longPressCandidate && e.pointerId === longPressCandidate.pointerId) {
    clearLongPressTimer();
    longPressCandidate = null;
  }

  if (movingStroke && e.pointerId === movingStroke.pointerId) {
    if (moveSendRaf) {
      cancelAnimationFrame(moveSendRaf);
      moveSendRaf = 0;
    }
    try {
      canvasEl.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    if (movingStroke.moved) {
      moveStrokePoints(
        boardState,
        movingStroke.strokeId,
        movingStroke.currentPoints,
        true,
        movingStroke.beforePoints
      );
      sendWs({
        type: 'stroke:move',
        id: movingStroke.strokeId,
        points: movingStroke.currentPoints,
        beforePoints: movingStroke.beforePoints,
        commit: true,
      });
      canUndo = boardState.history.length > 0;
      canRedo = false;
    }
    movingStroke = null;
    activePointerId = null;
    renderer.setHighlightedStroke(null);
    renderer.invalidateCommitted();
    updateCanvasCursor();
    updateToolbarState();
    updateDrawingPopup();
    updateBodyState();
    return;
  }

  if (pendingSymbolTap && e.pointerId === pendingSymbolTap.pointerId) {
    const symId = pendingSymbolTap.symbolId;
    pendingSymbolTap = null;
    try {
      canvasEl.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    symbolOverlay.select(symId);
    return;
  }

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

  // Smart auto-beautify on release for pen strokes (circles, straight lines, high-probability right angles)
  const activeStroke = boardState.activeStrokes.get(strokeId);
  let overridePoints = null;
  let sharp = false;
  if (activeStroke && activeStroke.tool === 'pen') {
    const beautified = beautifyStrokePoints(activeStroke.points);
    if (beautified) {
      overridePoints = beautified.points;
      sharp = beautified.sharp;
    }
  }

  const committed = endStroke(boardState, strokeId, overridePoints, sharp);
  if (committed) {
    if (overridePoints) {
      renderer.invalidateCommitted();
    } else {
      renderer.appendCommittedStroke(committed);
    }
    canUndo = boardState.history.length > 0;
    canRedo = false;
  }

  activePointerId = null;
  activeLocalStrokeId = null;

  if (overridePoints) {
    sendWs({ type: 'stroke:end', id: strokeId, points: overridePoints, sharp });
  } else {
    sendWs({ type: 'stroke:end', id: strokeId });
  }
  updateToolbarState();
  updateDrawingPopup();
  updateBodyState();
}

canvasEl.addEventListener('pointerdown', onPointerDown);
canvasEl.addEventListener('pointermove', onPointerMove);
canvasEl.addEventListener('pointerup', finishLocalStroke);
canvasEl.addEventListener('pointercancel', finishLocalStroke);
canvasEl.addEventListener('pointerenter', (e) => {
  lastPointerType = e.pointerType || 'mouse';
  if (lastPointerType === 'mouse' && joined) {
    cursorOverCanvas = true;
    cursorLogicalPt = renderer.clientToLogical(e.clientX, e.clientY);
    updateCanvasCursor();
  }
});
canvasEl.addEventListener('pointerleave', (e) => {
  if ((e.pointerType || 'mouse') === 'mouse' && !movingStroke && activePointerId === null) {
    cursorOverCanvas = false;
    updateCanvasCursor();
  }
});

// Keyboard shortcuts for Undo / Redo / Delete selected symbol / Escape deselect
window.addEventListener('keydown', (e) => {
  if (!joined) return;
  const targetTag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
  const isTyping = targetTag === 'input' || targetTag === 'textarea';

  if (e.key === 'Escape' && symbolOverlay.getSelectedId()) {
    symbolOverlay.select(null);
    return;
  }

  if (!isTyping && (e.key === 'Delete' || e.key === 'Backspace') && symbolOverlay.getSelectedId()) {
    e.preventDefault();
    const id = symbolOverlay.getSelectedId();
    symbolOverlay.select(null);
    deleteSymbol(boardState, id, true);
    renderer.setSymbols(boardState.symbols);
    sendWs({ type: 'symbol:delete', id });
    updateBodyState();
    return;
  }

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

// Publisher-style symbol selection, resize squares, move, color bar & delete
const symbolOverlay = createSymbolOverlay(canvasFrame, {
  clientToLogical: (cx, cy) => renderer.clientToLogical(cx, cy),
  getSymbol: (id) => boardState.symbols.find((s) => s.id === id) || null,
  onLiveUpdate(id, patch) {
    const updated = updateSymbol(boardState, id, patch, false);
    if (!updated) return;
    renderer.setSymbols(boardState.symbols);
    sendWs({ type: 'symbol:update', id, patch, commit: false });
  },
  onCommitUpdate(id, patch, before) {
    const updated = updateSymbol(boardState, id, patch, true, before);
    if (!updated) return;
    renderer.setSymbols(boardState.symbols);
    symbolOverlay.sync();
    sendWs({ type: 'symbol:update', id, patch, before, commit: true });
    updateBodyState();
  },
  onDelete(id) {
    deleteSymbol(boardState, id, true);
    renderer.setSymbols(boardState.symbols);
    sendWs({ type: 'symbol:delete', id });
    updateBodyState();
  },
});

function placeSymbolOnBoard(symbolId, logicalX, logicalY) {
  if (!joined) return;
  const sym = validateSymbolPayload(
    {
      id: `sym-${generateStrokeId()}`,
      symbolId,
      x: logicalX,
      y: logicalY,
      color: DEFAULT_SYMBOL_COLOR,
    },
    selfName || 'You',
    selfId || 'local'
  );
  if (!sym) return;
  if (addSymbol(boardState, sym, true)) {
    renderer.setSymbols(boardState.symbols);
    symbolOverlay.select(sym.id);
    sendWs({ type: 'symbol:add', symbol: sym });
    updateBodyState();
  }
}

// Drag-and-drop electrical symbols straight from the Symbols panel onto the canvas
canvasFrame.addEventListener('dragover', (e) => {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
});

canvasFrame.addEventListener('drop', (e) => {
  e.preventDefault();
  const symbolId = e.dataTransfer ? e.dataTransfer.getData('text/plain') : '';
  if (!symbolId) return;
  const pt = renderer.clientToLogical(e.clientX, e.clientY);
  if (!pt) return;
  placeSymbolOnBoard(symbolId, pt.x, pt.y);
});

// Mount responsive electrical symbols panel (tap places neatly in visible canvas center)
createSymbolsPanel(symbolsPanelEl, symbolsToggleBtn, symbolsBackdrop, {
  onSelectSymbol(sym) {
    const vpRect = canvasViewport.getBoundingClientRect();
    const centerPt = renderer.clientToLogical(
      vpRect.left + vpRect.width / 2,
      vpRect.top + vpRect.height / 2
    );
    placeSymbolOnBoard(
      sym.id,
      centerPt ? centerPt.x : CANVAS_WIDTH / 2,
      centerPt ? centerPt.y : CANVAS_HEIGHT / 2
    );
  },
});

// Zoom state & layout management (preserves identical 3:2 proportion for everyone)
let currentZoom = MIN_ZOOM;
let baseCanvasW = 360;
let baseCanvasH = 240;
let zoomDragPointerId = null;
let zoomDragStartX = 0;
let zoomDragStartValue = 1;
let screenshotResetTimer = 0;

function measureBaseCanvasSize() {
  const pad = window.innerWidth >= 640 ? 32 : 16;
  const availW = Math.max(200, canvasViewport.clientWidth - pad);
  const availH = Math.max(120, canvasViewport.clientHeight - pad);
  const aspect = CANVAS_WIDTH / CANVAS_HEIGHT;
  let w = Math.min(availW, CANVAS_WIDTH);
  let h = w / aspect;
  if (h > availH) {
    h = availH;
    w = h * aspect;
  }
  baseCanvasW = Math.floor(w);
  baseCanvasH = Math.floor(h);
}

function updateZoomButtonVisual(clamped) {
  const pct = zoomToPercent(clamped);
  const ratio = ((clamped - MIN_ZOOM) / (MAX_ZOOM - MIN_ZOOM)) * 100;
  const clampedRatio = Math.max(0, Math.min(100, ratio));

  zoomMorphFill.style.width = `${clampedRatio}%`;
  zoomMorphTrackFill.style.width = `${clampedRatio}%`;
  zoomMorphThumb.style.left = `${clampedRatio}%`;
  zoomMorphReadout.textContent = `${pct}%`;

  btnZoom.setAttribute('aria-valuenow', String(pct));
  btnZoom.setAttribute('aria-valuetext', `${pct}%`);
}

function applyCanvasZoom(nextZoom, preserveCenter = true) {
  const clamped = clampZoom(nextZoom);
  const oldCenterRatioX =
    canvasViewport.scrollWidth > 0
      ? (canvasViewport.scrollLeft + canvasViewport.clientWidth / 2) / canvasViewport.scrollWidth
      : 0.5;
  const oldCenterRatioY =
    canvasViewport.scrollHeight > 0
      ? (canvasViewport.scrollTop + canvasViewport.clientHeight / 2) / canvasViewport.scrollHeight
      : 0.5;

  currentZoom = clamped;
  canvasFrame.style.width = `${Math.round(baseCanvasW * clamped)}px`;
  canvasFrame.style.height = `${Math.round(baseCanvasH * clamped)}px`;
  updateZoomButtonVisual(clamped);
  updateLocalCursorVisual();
  updateBodyState();

  if (preserveCenter && clamped > 1) {
    canvasViewport.scrollLeft = Math.max(
      0,
      oldCenterRatioX * canvasViewport.scrollWidth - canvasViewport.clientWidth / 2
    );
    canvasViewport.scrollTop = Math.max(
      0,
      oldCenterRatioY * canvasViewport.scrollHeight - canvasViewport.clientHeight / 2
    );
  }
}

// Pressing the Zoom button morphs the button itself into a horizontal slider;
// sliding left/right adjusts zoom live, and releasing returns it to a normal button.
btnZoom.addEventListener('pointerdown', (e) => {
  if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
  e.preventDefault();
  zoomDragPointerId = e.pointerId;
  zoomDragStartX = e.clientX;
  zoomDragStartValue = currentZoom;
  btnZoom.dataset.sliding = 'true';
  try {
    btnZoom.setPointerCapture(e.pointerId);
  } catch {
    // Safe fallback
  }
});

btnZoom.addEventListener('pointermove', (e) => {
  if (e.pointerId !== zoomDragPointerId) return;
  const dx = e.clientX - zoomDragStartX;
  const deltaZoom = (dx / 130) * (MAX_ZOOM - MIN_ZOOM);
  applyCanvasZoom(zoomDragStartValue + deltaZoom);
});

function finishBtnZoomDrag(e) {
  if (e.pointerId !== zoomDragPointerId) return;
  try {
    btnZoom.releasePointerCapture(e.pointerId);
  } catch {
    // Ignore
  }
  zoomDragPointerId = null;
  btnZoom.dataset.sliding = 'false';
}

btnZoom.addEventListener('pointerup', finishBtnZoomDrag);
btnZoom.addEventListener('pointercancel', finishBtnZoomDrag);

btnZoom.addEventListener('dblclick', () => {
  applyCanvasZoom(MIN_ZOOM, false);
});

btnZoom.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
    e.preventDefault();
    applyCanvasZoom(currentZoom + 0.1);
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
    e.preventDefault();
    applyCanvasZoom(currentZoom - 0.1);
  } else if (e.key === 'Home') {
    e.preventDefault();
    applyCanvasZoom(MIN_ZOOM, false);
  }
});

// Two-finger touch panning when zoomed in on mobile
let twoFingerPanLast = null;
canvasViewport.addEventListener(
  'touchstart',
  (e) => {
    if (e.touches.length === 2 && currentZoom > 1) {
      if (activePointerId !== null && activeLocalStrokeId) {
        const strokeId = activeLocalStrokeId;
        boardState.activeStrokes.delete(strokeId);
        activePointerId = null;
        activeLocalStrokeId = null;
        pendingSendPoints = [];
        renderer.notifyActiveChanged();
        updateDrawingPopup();
      }
      twoFingerPanLast = {
        x: (e.touches[0].clientX + e.touches[1].clientX) / 2,
        y: (e.touches[0].clientY + e.touches[1].clientY) / 2,
      };
    }
  },
  { passive: true }
);

canvasViewport.addEventListener(
  'touchmove',
  (e) => {
    if (e.touches.length === 2 && twoFingerPanLast && currentZoom > 1) {
      const mx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const my = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      canvasViewport.scrollLeft -= mx - twoFingerPanLast.x;
      canvasViewport.scrollTop -= my - twoFingerPanLast.y;
      twoFingerPanLast = { x: mx, y: my };
    }
  },
  { passive: true }
);

canvasViewport.addEventListener(
  'touchend',
  (e) => {
    if (e.touches.length < 2) {
      twoFingerPanLast = null;
    }
  },
  { passive: true }
);

// Screenshot download button
btnScreenshot.addEventListener('click', () => {
  const dataUrl = renderer.exportPng();
  if (!dataUrl) return;
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = formatScreenshotFilename();
  document.body.appendChild(link);
  link.click();
  link.remove();

  clearTimeout(screenshotResetTimer);
  btnScreenshotLabel.textContent = 'Saved';
  screenshotResetTimer = setTimeout(() => {
    btnScreenshotLabel.textContent = 'Screenshot';
  }, 1500);
});

const handleLayoutResize = () => {
  measureBaseCanvasSize();
  applyCanvasZoom(currentZoom, false);
};
window.addEventListener('resize', handleLayoutResize);
window.addEventListener('orientationchange', () => {
  setTimeout(handleLayoutResize, 120);
});

// Connect socket immediately so joining is instantaneous
measureBaseCanvasSize();
applyCanvasZoom(MIN_ZOOM, false);
connectWebSocket();
updateBodyState();
updateCanvasCursor();

// 24-hour remembered username helpers
function loadRememberedName() {
  try {
    const raw = window.localStorage.getItem(USERNAME_STORAGE_KEY);
    const saved = parseSavedUser(raw);
    if (!saved && raw) {
      window.localStorage.removeItem(USERNAME_STORAGE_KEY);
    }
    return saved;
  } catch {
    return null;
  }
}

function saveRememberedName(name) {
  try {
    const serialized = serializeSavedUser(name);
    if (serialized) {
      window.localStorage.setItem(USERNAME_STORAGE_KEY, serialized);
    }
  } catch {
    // Ignore storage quota/privacy mode failures
  }
}

// Handle name join flow (remembers username for 24 hours; supports ?autostart=1)
const params = new URLSearchParams(window.location.search);
let joinModal = null;

function completeJoin(name, persist = true) {
  selfName = name;
  joined = true;
  if (persist) {
    saveRememberedName(name);
  }
  if (joinModal) {
    joinModal.close();
    joinModal = null;
  }
  if (!sendWs({ type: 'user:join', name })) {
    reconnectBanner.hidden = false;
  }
  updateBodyState();
}

const rememberedName = params.get('autostart') === '1' ? 'Guest' : loadRememberedName();
if (rememberedName) {
  completeJoin(rememberedName, params.get('autostart') !== '1');
} else {
  joinModal = createJoinModal(appRoot, (name) => {
    completeJoin(name, true);
  });
}
