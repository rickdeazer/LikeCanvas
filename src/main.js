import './index.css';
import {
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  MIN_ZOOM,
  MAX_ZOOM,
  USERNAME_STORAGE_KEY,
  PEN_PRESETS,
  ALL_COLORS,
  ERASER_SIZE,
  createBoardState,
  startStroke,
  appendPoints,
  discardActiveStroke,
  endStroke,
  moveStrokePoints,
  updateStrokeStyle,
  deleteStroke,
  addSymbol,
  updateSymbol,
  deleteSymbol,
  hitTestSymbol,
  validateSymbolPayload,
  undoAction,
  redoAction,
  clearBoard,
  hasBoardContent,
  formatDrawingBanner,
  clampZoom,
  zoomToPercent,
  computeJoystickVector,
  formatScreenshotFilename,
  serializeSavedUser,
  parseSavedUser,
  normalizeRoomCode,
  ARROW_TAP_STEP,
  ARROW_FAST_TAP_STEP,
  ARROW_GLIDE_SPEED,
  ARROW_FAST_GLIDE_SPEED,
  computeArrowDirection,
  stepPointByArrow,
  shiftPointsByDelta,
  nudgeSymbolPosition,
} from '../shared/boardLogic.js';
import {
  beautifyStrokePoints,
  hitTestStroke,
  hitTestStrokeExact,
  hitTestStrokeHandle,
  applyVertexDrag,
  straightenStrokeEndToEnd,
  makeStrokeRightAngled,
  getStrokeBounds,
} from '../shared/shapeSnap.js';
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

      <!-- Sparse horizontal coordinate ruler pinned at top so joystick navigation shows current position -->
      <div id="canvas-ruler" data-testid="canvas-ruler" class="canvas-ruler" aria-hidden="true">
        <div id="canvas-ruler-track" class="canvas-ruler-track"></div>
      </div>

      <!-- Scrollable viewport so zoomed-in canvas can pan smoothly to any detail -->
      <div
        id="canvas-viewport"
        data-zoomed="false"
        class="canvas-viewport flex-1 min-h-0 w-full overflow-auto flex"
      >
        <div id="canvas-stage-pad" class="canvas-stage-pad m-auto shrink-0">
          <!-- Shared fixed-proportion canvas container (3:2 ratio, identical coordinate space for everyone) -->
          <div
            id="canvas-frame"
            class="canvas-frame relative bg-white rounded-lg"
          >
            <canvas
              id="board-canvas"
              data-testid="board-canvas"
              class="canvas-surface block w-full h-full cursor-crosshair rounded-lg"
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

      <!-- Game-style pan joystick: shown only in zoom mode so users can navigate freely without drawing -->
      <div
        id="pan-joystick"
        data-testid="pan-joystick"
        role="application"
        aria-label="Pan canvas joystick"
        title="Drag to move around the zoomed canvas"
        data-active="false"
        hidden
        class="pan-joystick"
      >
        <svg class="pan-joystick-arrows" viewBox="0 0 88 88" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="40 13 44 9 48 13" />
          <polyline points="40 75 44 79 48 75" />
          <polyline points="13 40 9 44 13 48" />
          <polyline points="75 40 79 44 75 48" />
        </svg>
        <div id="pan-joystick-knob" class="pan-joystick-knob" aria-hidden="true"></div>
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

      <!-- Grid & Theme (#) button directly next to Zoom -->
      <button
        type="button"
        id="btn-grid-menu"
        data-testid="btn-grid-menu"
        aria-label="Grid and theme options"
        aria-haspopup="true"
        aria-expanded="false"
        title="Grid style and theme"
        class="grid-menu-btn shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1"
      >#</button>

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

  <!-- Right-click / long-press floating line options menu -->
  <div
    id="line-context-menu"
    data-testid="line-context-menu"
    role="menu"
    aria-label="Line options"
    hidden
    class="fixed z-50 min-w-[216px] rounded-xl bg-white/98 backdrop-blur-md border border-slate-200 shadow-[0_12px_32px_rgba(15,23,42,0.16)] p-2 text-sm text-slate-800"
  >
    <div class="px-1.5 pt-1 pb-2 border-b border-slate-100">
      <p class="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-2">Line color</p>
      <div id="line-menu-colors" class="flex items-center gap-2"></div>
    </div>
    <div class="py-1 flex flex-col gap-0.5">
      <button
        type="button"
        id="line-menu-right-angle"
        role="menuitem"
        class="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-[13px] font-medium text-slate-800 hover:bg-slate-100 active:bg-slate-200 cursor-pointer transition-colors"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="4 6 18 6 18 20" />
          <path d="M13 6v5h5" opacity="0.55" />
        </svg>
        <span>Make right-angled</span>
      </button>
      <button
        type="button"
        id="line-menu-straight"
        role="menuitem"
        class="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-[13px] font-medium text-slate-800 hover:bg-slate-100 active:bg-slate-200 cursor-pointer transition-colors"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <line x1="4" y1="18" x2="20" y2="6" />
          <circle cx="4" cy="18" r="2" fill="currentColor" />
          <circle cx="20" cy="6" r="2" fill="currentColor" />
        </svg>
        <span>Straight end to end</span>
      </button>
    </div>
    <div class="pt-1 border-t border-slate-100">
      <button
        type="button"
        id="line-menu-delete"
        role="menuitem"
        class="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-[13px] font-medium text-red-600 hover:bg-red-50 active:bg-red-100 cursor-pointer transition-colors"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="3 6 5 6 21 6" />
          <path d="M19 6l-1 14H6L5 6" />
          <path d="M10 11v6" />
          <path d="M14 11v6" />
          <path d="M9 6V4h6v2" />
        </svg>
        <span>Delete line</span>
      </button>
    </div>
  </div>

  <!-- Floating # Grid & Theme popover (Theme options stay nested inside the Theme button) -->
  <div
    id="grid-theme-popover"
    data-testid="grid-theme-popover"
    role="menu"
    aria-label="Grid and theme menu"
    hidden
    class="grid-theme-popover"
  >
    <div id="grid-menu-main" class="flex flex-col gap-0.5">
      <p class="px-2.5 pt-1 pb-1 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Grid</p>
      <button type="button" class="grid-theme-item" data-grid-choice="plain" role="menuitemradio">
        <span>Plain</span>
        <span class="grid-check text-xs" aria-hidden="true"></span>
      </button>
      <button type="button" class="grid-theme-item" data-grid-choice="lines" role="menuitemradio">
        <span>Continuous lines</span>
        <span class="grid-check text-xs" aria-hidden="true"></span>
      </button>
      <button type="button" class="grid-theme-item" data-grid-choice="dotted" role="menuitemradio">
        <span>Dotted</span>
        <span class="grid-check text-xs" aria-hidden="true"></span>
      </button>
      <div class="my-1 border-t border-slate-200/70"></div>
      <button type="button" id="btn-open-theme-menu" data-testid="btn-open-theme-menu" class="grid-theme-item" role="menuitem">
        <span class="flex items-center gap-2">
          <span id="theme-preview-dot" class="w-3 h-3 rounded-full border border-slate-300/80 shrink-0" aria-hidden="true"></span>
          <span>Theme</span>
        </span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
      </button>
    </div>

    <div id="grid-menu-themes" class="flex flex-col gap-0.5" hidden>
      <button type="button" id="btn-back-grid-menu" class="grid-theme-item font-semibold" role="menuitem">
        <span class="flex items-center gap-1.5">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
          <span>Theme</span>
        </span>
      </button>
      <div class="my-0.5 border-t border-slate-200/70"></div>
      <button type="button" class="grid-theme-item" data-theme-choice="light" role="menuitem">
        <span>Light</span>
        <span class="theme-check text-xs" aria-hidden="true"></span>
      </button>
      <button type="button" class="grid-theme-item" data-theme-choice="light-canvas" role="menuitem">
        <span>Light canvas</span>
        <span class="theme-check text-xs" aria-hidden="true"></span>
      </button>
      <button type="button" class="grid-theme-item" data-theme-choice="dark" role="menuitem">
        <span>Dark</span>
        <span class="theme-check text-xs" aria-hidden="true"></span>
      </button>
      <button type="button" class="grid-theme-item" data-theme-choice="dark-canvas" role="menuitem">
        <span>Dark canvas</span>
        <span class="theme-check text-xs" aria-hidden="true"></span>
      </button>
      <div class="my-0.5 border-t border-slate-200/70"></div>
      <label class="grid-theme-item grid-theme-color-row" role="menuitem">
        <span>Color</span>
        <input type="color" id="input-theme-color" value="#e0f2fe" aria-label="Pick app and canvas color" class="grid-theme-color-input" />
      </label>
      <label class="grid-theme-item grid-theme-color-row" role="menuitem">
        <span>Color canvas</span>
        <input type="color" id="input-canvas-color" value="#fefce8" aria-label="Pick canvas color" class="grid-theme-color-input" />
      </label>
    </div>
  </div>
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
const panJoystick = document.getElementById('pan-joystick');
const panJoystickKnob = document.getElementById('pan-joystick-knob');
const btnZoom = document.getElementById('btn-zoom');
const zoomMorphFill = document.getElementById('zoom-morph-fill');
const zoomMorphTrackFill = document.getElementById('zoom-morph-track-fill');
const zoomMorphThumb = document.getElementById('zoom-morph-thumb');
const zoomMorphReadout = document.getElementById('zoom-morph-readout');
const btnScreenshot = document.getElementById('btn-screenshot');
const btnScreenshotLabel = document.getElementById('btn-screenshot-label');
const canvasRulerTrack = document.getElementById('canvas-ruler-track');
const canvasAreaEl = document.getElementById('canvas-area');
const btnGridMenu = document.getElementById('btn-grid-menu');
const gridThemePopover = document.getElementById('grid-theme-popover');
const gridMenuMain = document.getElementById('grid-menu-main');
const gridMenuThemes = document.getElementById('grid-menu-themes');
const btnOpenThemeMenu = document.getElementById('btn-open-theme-menu');
const btnBackGridMenu = document.getElementById('btn-back-grid-menu');
const themePreviewDot = document.getElementById('theme-preview-dot');
const inputThemeColor = document.getElementById('input-theme-color');
const inputCanvasColor = document.getElementById('input-canvas-color');
const lineContextMenu = document.getElementById('line-context-menu');
const lineMenuColors = document.getElementById('line-menu-colors');
const lineMenuRightAngle = document.getElementById('line-menu-right-angle');
const lineMenuStraight = document.getElementById('line-menu-straight');
const lineMenuDelete = document.getElementById('line-menu-delete');

// Local client state
const boardState = createBoardState();
let selfId = null;
let selfName = '';
let currentRoomCode = null;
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

// Long-press stroke moving state (touch fallback) + PC hover/select/vertex editing state
const LONG_PRESS_MS = 380;
const LONG_PRESS_MOVE_TOL_PX = 7;
let longPressTimer = 0;
let longPressCandidate = null;
let movingStroke = null;
let draggingVertex = null;
let selectedStrokeId = null;
let hoveredStrokeId = null;
let hoveredHandleIndex = -1;
let moveSendRaf = 0;

// High-contrast PC mouse cursor state
let cursorOverCanvas = false;
let cursorLogicalPt = null;
let lastPointerType = 'mouse';

// D draw-override lock, S cursor-shift, & precision keyboard Arrow drawing / nudging / panning state
const KBD_GLIDE_HOLD_DELAY_MS = 180;
const ARROW_CURSOR_GLIDE_SPEED = 140;
const ARROW_CURSOR_FAST_GLIDE_SPEED = 320;
const ARROW_PAN_SPEED_PX_S = 520;
const ARROW_PAN_FAST_SPEED_PX_S = 980;
let isDKeyHeld = false;
let isSKeyHeld = false;
let usedKeyboardDraw = false;
const heldArrowKeys = new Set();
let kbdGlideMode = null; // 'draw' | 'cursor' | 'symbol' | 'stroke' | 'pan' | null
let kbdGlideRaf = 0;
let kbdGlideStartTs = 0;
let kbdGlideLastTs = 0;
let kbdShiftHeld = false;
let kbdDrawPosFloat = null; // { x, y } sub-pixel accumulator for smooth slow straight glide
let kbdMoveSession = null; // { kind: 'symbol' | 'stroke', id, before, current, moved, fx, fy }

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
    if (tool === 'eraser') {
      selectedStrokeId = null;
      hoveredStrokeId = null;
      hoveredHandleIndex = -1;
      renderer.setSelectedStroke(null);
      renderer.setHoveredStroke(null);
      renderer.setActiveHandleIndex(-1);
    }
    updateCanvasCursor();
    updateBodyState();
  },
  onUndo() {
    sendWs({ type: 'board:undo' });
  },
  onRedo() {
    sendWs({ type: 'board:redo' });
  },
  onClear() {
    if (!hasBoardContent(boardState)) return;
    if (flushPointsRaf) {
      cancelAnimationFrame(flushPointsRaf);
      flushPointsRaf = 0;
    }
    pendingSendPoints = [];
    activeLocalStrokeId = null;
    activePointerId = null;
    closeLineContextMenu();
    setSelectedStroke(null);
    clearHoverState();
    symbolOverlay.select(null);
    clearBoard(boardState, true);
    renderer.setState(boardState.history, boardState.activeStrokes, boardState.symbols);
    renderer.invalidateCommitted();
    symbolOverlay.sync();
    sendWs({ type: 'board:clear' });
    canUndo = boardState.history.length > 0;
    canRedo = false;
    updateCanvasCursor();
    updateToolbarState();
    updateDrawingPopup();
    updateBodyState();
  },
});

function getPenPreset() {
  return PEN_PRESETS.find((p) => p.id === activePenId) || PEN_PRESETS[1];
}

function getStrokeById(id) {
  if (!id) return null;
  return boardState.history.find((item) => item && !item.opType && item.id === id) || null;
}

function setSelectedStroke(id) {
  const next = id || null;
  if (selectedStrokeId === next) return;
  selectedStrokeId = next;
  if (!next) {
    hoveredHandleIndex = -1;
    renderer.setActiveHandleIndex(-1);
  }
  renderer.setSelectedStroke(selectedStrokeId);
  updateCanvasCursor();
  updateBodyState();
}

function clearHoverState() {
  if (hoveredStrokeId !== null || hoveredHandleIndex !== -1) {
    hoveredStrokeId = null;
    hoveredHandleIndex = -1;
    renderer.setHoveredStroke(null);
    renderer.setActiveHandleIndex(-1);
  }
}

function updateStrokeHover(pt) {
  if (movingStroke || draggingVertex) {
    return false;
  }
  if (isDKeyHeld || isSKeyHeld || activeTool !== 'pen' || lastPointerType !== 'mouse' || !joined || activeLocalStrokeId) {
    clearHoverState();
    return false;
  }

  let nextStrokeId = null;
  let nextHandleIdx = -1;

  if (selectedStrokeId) {
    const selected = getStrokeById(selectedStrokeId);
    if (selected) {
      const handle = hitTestStrokeHandle(selected, pt, 13);
      if (handle) {
        nextStrokeId = selected.id;
        nextHandleIdx = handle.index;
      }
    }
  }

  if (!nextStrokeId) {
    const hit = hitTestStrokeExact(boardState.history, pt, 2.5);
    if (hit) {
      nextStrokeId = hit.id;
    }
  }

  const changed = nextStrokeId !== hoveredStrokeId || nextHandleIdx !== hoveredHandleIndex;
  if (changed) {
    hoveredStrokeId = nextStrokeId;
    hoveredHandleIndex = nextHandleIdx;
    renderer.setHoveredStroke(hoveredStrokeId);
    renderer.setActiveHandleIndex(hoveredHandleIndex);
  }
  return changed;
}

function updateCanvasCursor() {
  if ((isDKeyHeld || isSKeyHeld) && joined) {
    canvasEl.style.cursor = cursorOverCanvas || activePointerId === 'kbd' ? 'none' : 'crosshair';
  } else if (movingStroke || draggingVertex) {
    canvasEl.style.cursor = 'grabbing';
  } else if (
    activeTool === 'pen' &&
    cursorOverCanvas &&
    lastPointerType === 'mouse' &&
    joined &&
    hoveredHandleIndex >= 0
  ) {
    canvasEl.style.cursor = 'move';
  } else if (
    activeTool === 'pen' &&
    cursorOverCanvas &&
    lastPointerType === 'mouse' &&
    joined &&
    hoveredStrokeId
  ) {
    canvasEl.style.cursor = hoveredStrokeId === selectedStrokeId ? 'grab' : 'pointer';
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
  const usingNativeSelectCursor =
    !isDKeyHeld &&
    !isSKeyHeld &&
    (Boolean(movingStroke || draggingVertex) ||
      (activeTool === 'pen' && Boolean(hoveredStrokeId || hoveredHandleIndex >= 0)));
  const showForKeyboard = (isDKeyHeld || isSKeyHeld || activePointerId === 'kbd') && Boolean(cursorLogicalPt);
  if (
    (!cursorOverCanvas && !showForKeyboard) ||
    (lastPointerType !== 'mouse' && !showForKeyboard) ||
    !joined ||
    !cursorLogicalPt ||
    usingNativeSelectCursor
  ) {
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
  const ringStroke = isDKeyHeld ? '#0284C7' : isSKeyHeld ? '#059669' : '#0F172A';
  localCursorEl.style.backgroundColor = isDKeyHeld
    ? 'rgba(2, 132, 199, 0.12)'
    : isSKeyHeld
      ? 'rgba(5, 150, 105, 0.12)'
      : 'rgba(255, 255, 255, 0.45)';
  localCursorEl.style.border = `1.8px solid ${ringStroke}`;
  localCursorEl.style.boxShadow = '0 0 0 2px rgba(255,255,255,0.94), 0 2px 6px rgba(15,23,42,0.22)';
  const dotColor =
    typeof resolveCanvasBgColor === 'function' &&
    hexLuminance(resolveCanvasBgColor()) < 0.45 &&
    hexLuminance(activeColor) < 0.16
      ? '#F8FAFC'
      : activeColor;
  localCursorEl.innerHTML = `<span style="position:relative;display:block;width:${dotPx}px;height:${dotPx}px;border-radius:9999px;background:${dotColor};opacity:${dotOpacity};box-shadow:0 0 0 1px rgba(255,255,255,0.85);"></span><span style="position:absolute;top:-5px;left:50%;width:1.5px;height:6px;transform:translateX(-50%);background:${ringStroke};border-radius:1px;"></span><span style="position:absolute;bottom:-5px;left:50%;width:1.5px;height:6px;transform:translateX(-50%);background:${ringStroke};border-radius:1px;"></span><span style="position:absolute;left:-5px;top:50%;height:1.5px;width:6px;transform:translateY(-50%);background:${ringStroke};border-radius:1px;"></span><span style="position:absolute;right:-5px;top:50%;height:1.5px;width:6px;transform:translateY(-50%);background:${ringStroke};border-radius:1px;"></span>`;
}

function updateToolbarState() {
  toolbar.update({
    tool: activeTool,
    penId: activePenId,
    color: activeColor,
    canUndo,
    canRedo,
    canClear: hasBoardContent(boardState),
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
  document.body.dataset.selectedStroke = selectedStrokeId || '';
  document.body.dataset.hoveredStroke = hoveredStrokeId || '';
  document.body.dataset.draggingVertex = draggingVertex ? String(draggingVertex.vertex.index) : '';
  document.body.dataset.drawLock = String(isDKeyHeld);
  document.body.dataset.cursorShift = String(isSKeyHeld);
  document.body.dataset.kbdDrawing = String(activePointerId === 'kbd' || usedKeyboardDraw);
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
      if (msg.roomCode) currentRoomCode = msg.roomCode;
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

    case 'board:clear': {
      const s = msg.state;
      closeLineContextMenu();
      setSelectedStroke(null);
      clearHoverState();
      symbolOverlay.select(null);
      boardState.history = s && Array.isArray(s.history) ? s.history : [];
      boardState.redoStack = [];
      boardState.symbols = s && Array.isArray(s.symbols) ? s.symbols : [];
      boardState.seenIds = new Set(boardState.history.map((item) => item.id));
      boardState.activeStrokes = new Map();
      canUndo = s ? Boolean(s.canUndo) : boardState.history.length > 0;
      canRedo = s ? Boolean(s.canRedo) : false;
      renderer.setState(boardState.history, boardState.activeStrokes, boardState.symbols);
      renderer.invalidateCommitted();
      symbolOverlay.sync();
      updateCanvasCursor();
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
        const locallyEditing =
          (movingStroke && movingStroke.strokeId === msg.id) ||
          (draggingVertex && draggingVertex.strokeId === msg.id);
        if (!locallyEditing) {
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

    case 'stroke:update': {
      if (msg.id) {
        updateStrokeStyle(
          boardState,
          msg.id,
          { color: msg.color, points: msg.points, sharp: msg.sharp },
          false
        );
        renderer.invalidateCommitted();
      }
      canUndo = Boolean(msg.canUndo);
      canRedo = Boolean(msg.canRedo);
      updateToolbarState();
      updateBodyState();
      break;
    }

    case 'stroke:delete': {
      if (msg.id) {
        deleteStroke(boardState, msg.id, false);
        if (selectedStrokeId === msg.id) setSelectedStroke(null);
        if (contextMenuStrokeId === msg.id) closeLineContextMenu();
        renderer.invalidateCommitted();
      }
      canUndo = Boolean(msg.canUndo);
      canRedo = Boolean(msg.canRedo);
      updateToolbarState();
      updateBodyState();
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
      if (msg.fullState) {
        const s = msg.fullState;
        closeLineContextMenu();
        setSelectedStroke(null);
        clearHoverState();
        symbolOverlay.select(null);
        boardState.history = Array.isArray(s.history) ? s.history : [];
        boardState.symbols = Array.isArray(s.symbols) ? s.symbols : [];
        boardState.seenIds = new Set(boardState.history.map((item) => item.id));
        boardState.activeStrokes = new Map();
        renderer.setState(boardState.history, boardState.activeStrokes, boardState.symbols);
        renderer.invalidateCommitted();
        symbolOverlay.sync();
      } else if (msg.movedStroke && msg.movedStroke.id && Array.isArray(msg.movedStroke.points)) {
        moveStrokePoints(boardState, msg.movedStroke.id, msg.movedStroke.points, false);
        renderer.invalidateCommitted();
      } else if (msg.updatedStroke && msg.updatedStroke.id) {
        updateStrokeStyle(boardState, msg.updatedStroke.id, msg.updatedStroke, false);
        renderer.invalidateCommitted();
      } else if (msg.restoredStroke && msg.restoredStroke.stroke) {
        const restore = msg.restoredStroke.stroke;
        if (!boardState.history.some((s) => s && !s.opType && s.id === restore.id)) {
          const insertAt = Math.max(
            0,
            Math.min(boardState.history.length, msg.restoredStroke.index ?? boardState.history.length)
          );
          boardState.history.splice(insertAt, 0, restore);
          boardState.seenIds.add(restore.id);
        }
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
          if (selectedStrokeId === targetId) setSelectedStroke(null);
        } else {
          const undone = undoAction(boardState);
          if (undone && undone.id === selectedStrokeId) setSelectedStroke(null);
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
      if (msg.fullState) {
        const s = msg.fullState;
        closeLineContextMenu();
        setSelectedStroke(null);
        clearHoverState();
        symbolOverlay.select(null);
        boardState.history = Array.isArray(s.history) ? s.history : [];
        boardState.symbols = Array.isArray(s.symbols) ? s.symbols : [];
        boardState.seenIds = new Set(boardState.history.map((item) => item.id));
        boardState.activeStrokes = new Map();
        renderer.setState(boardState.history, boardState.activeStrokes, boardState.symbols);
        renderer.invalidateCommitted();
        symbolOverlay.sync();
      } else if (msg.movedStroke && msg.movedStroke.id && Array.isArray(msg.movedStroke.points)) {
        moveStrokePoints(boardState, msg.movedStroke.id, msg.movedStroke.points, false);
        renderer.invalidateCommitted();
      } else if (msg.updatedStroke && msg.updatedStroke.id) {
        updateStrokeStyle(boardState, msg.updatedStroke.id, msg.updatedStroke, false);
        renderer.invalidateCommitted();
      } else if (msg.deletedStrokeId) {
        deleteStroke(boardState, msg.deletedStrokeId, false);
        if (selectedStrokeId === msg.deletedStrokeId) setSelectedStroke(null);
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
      sendWs({ type: 'user:join', name: selfName, roomCode: currentRoomCode || '10000' });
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
  const active = draggingVertex || movingStroke;
  if (!active) return;
  sendWs({
    type: 'stroke:move',
    id: active.strokeId,
    points: active.currentPoints,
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
  cancelAutoZoom();

  // Escape symbol focus cleanly on tap without drawing a dot (unless holding D to force drawing over it)
  if (symbolOverlay.getSelectedId() && !isDKeyHeld) {
    symbolOverlay.select(null);
    clearHoverState();
    updateCanvasCursor();
    return;
  }

  try {
    canvasEl.setPointerCapture(e.pointerId);
  } catch {
    // Safe fallback if pointer capture unavailable
  }

  // While holding D, skip symbol and line hit-testing so the user can draw right on top of them
  if (!isDKeyHeld) {
    // If tapping a placed symbol with pen, wait briefly to see if it's a tap (select) or drag (draw)
    const hitSym = activeTool === 'pen' ? hitTestSymbol(boardState.symbols, pt, 8) : null;
    if (hitSym) {
      setSelectedStroke(null);
      pendingSymbolTap = { pointerId: e.pointerId, startPt: pt, symbolId: hitSym.id };
      return;
    }

    // With pen tool: handle selected vertex drag, selected line drag, or exact click-to-select/move on mouse
    if (activeTool === 'pen') {
    const currentSelected = getStrokeById(selectedStrokeId);
    if (currentSelected) {
      const handle = hitTestStrokeHandle(currentSelected, pt, 13);
      if (handle) {
        if (symbolOverlay.getSelectedId()) symbolOverlay.select(null);
        activePointerId = e.pointerId;
        draggingVertex = {
          pointerId: e.pointerId,
          strokeId: currentSelected.id,
          vertex: handle,
          beforePoints: currentSelected.points.map((p) => ({ ...p })),
          currentPoints: currentSelected.points.map((p) => ({ ...p })),
          moved: false,
        };
        hoveredStrokeId = currentSelected.id;
        hoveredHandleIndex = handle.index;
        renderer.setHoveredStroke(currentSelected.id);
        renderer.setActiveHandleIndex(handle.index);
        updateCanvasCursor();
        updateBodyState();
        return;
      }

      const hitSelectedBody = hitTestStrokeExact([currentSelected], pt, 3);
      if (hitSelectedBody) {
        if (symbolOverlay.getSelectedId()) symbolOverlay.select(null);
        activePointerId = e.pointerId;
        movingStroke = {
          pointerId: e.pointerId,
          strokeId: currentSelected.id,
          startPt: pt,
          startClientX: e.clientX,
          startClientY: e.clientY,
          beforePoints: currentSelected.points.map((p) => ({ ...p })),
          currentPoints: currentSelected.points.map((p) => ({ ...p })),
          moved: false,
        };
        clearLongPressTimer();
        longPressTimer = setTimeout(() => {
          longPressTimer = 0;
          if (movingStroke && movingStroke.pointerId === e.pointerId && !movingStroke.moved) {
            const id = movingStroke.strokeId;
            try {
              canvasEl.releasePointerCapture(e.pointerId);
            } catch {
              // Ignore
            }
            movingStroke = null;
            activePointerId = null;
            renderer.setHighlightedStroke(null);
            updateCanvasCursor();
            updateBodyState();
            openLineContextMenu(id, e.clientX, e.clientY);
          }
        }, 420);
        updateCanvasCursor();
        updateBodyState();
        return;
      }
    }

    // On mouse (with hover), clicking *directly* on any drawn line selects it and allows immediate mm-accurate drag
    if (lastPointerType === 'mouse') {
      const exactHit = hitTestStrokeExact(boardState.history, pt, 2.5);
      if (exactHit && Array.isArray(exactHit.points) && exactHit.points.length > 0) {
        if (symbolOverlay.getSelectedId()) symbolOverlay.select(null);
        setSelectedStroke(exactHit.id);
        hoveredStrokeId = exactHit.id;
        hoveredHandleIndex = -1;
        renderer.setHoveredStroke(exactHit.id);
        renderer.setActiveHandleIndex(-1);
        activePointerId = e.pointerId;
        movingStroke = {
          pointerId: e.pointerId,
          strokeId: exactHit.id,
          startPt: pt,
          startClientX: e.clientX,
          startClientY: e.clientY,
          beforePoints: exactHit.points.map((p) => ({ ...p })),
          currentPoints: exactHit.points.map((p) => ({ ...p })),
          moved: false,
        };
        clearLongPressTimer();
        longPressTimer = setTimeout(() => {
          longPressTimer = 0;
          if (movingStroke && movingStroke.pointerId === e.pointerId && !movingStroke.moved) {
            const id = movingStroke.strokeId;
            try {
              canvasEl.releasePointerCapture(e.pointerId);
            } catch {
              // Ignore
            }
            movingStroke = null;
            activePointerId = null;
            renderer.setHighlightedStroke(null);
            updateCanvasCursor();
            updateBodyState();
            openLineContextMenu(id, e.clientX, e.clientY);
          }
        }, 420);
        updateCanvasCursor();
        updateBodyState();
        return;
      }
    }
  }

  }

  // Clicking/tapping empty canvas (or forcing draw with D held) deselects any currently selected symbol or line
  if (symbolOverlay.getSelectedId()) {
    symbolOverlay.select(null);
  }
  if (selectedStrokeId) {
    setSelectedStroke(null);
  }
  clearHoverState();
  updateCanvasCursor();

  beginStrokeAt(e.pointerId, pt);

  // On touchscreens (no hover), holding still on a line selects & moves it; dragging right away draws over it.
  if (!isDKeyHeld && activeTool === 'pen' && lastPointerType !== 'mouse') {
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

        // Switch cleanly from dot-drawing to selecting/moving the target stroke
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

        setSelectedStroke(candidate.strokeId);
        movingStroke = {
          pointerId: candidate.pointerId,
          strokeId: candidate.strokeId,
          startPt: candidate.startPt,
          beforePoints: candidate.beforePoints,
          currentPoints: candidate.beforePoints.map((p) => ({ ...p })),
          moved: false,
          fromLongPress: true,
          menuClientX: candidate.startClientX,
          menuClientY: candidate.startClientY,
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
    const hoverChanged = updateStrokeHover(pt);
    if (entered || hoverChanged) {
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

  if (draggingVertex && e.pointerId === draggingVertex.pointerId && pt) {
    e.preventDefault();
    const nextPts = applyVertexDrag(draggingVertex.beforePoints, draggingVertex.vertex, pt);
    draggingVertex.currentPoints = nextPts;
    draggingVertex.moved = true;
    moveStrokePoints(boardState, draggingVertex.strokeId, nextPts, false);
    renderer.invalidateCommitted();
    if (!moveSendRaf) {
      moveSendRaf = requestAnimationFrame(flushMoveStrokeSend);
    }
    return;
  }

  if (movingStroke && e.pointerId === movingStroke.pointerId && pt) {
    e.preventDefault();
    if (
      longPressTimer &&
      movingStroke.startClientX !== undefined &&
      Math.hypot(e.clientX - movingStroke.startClientX, e.clientY - movingStroke.startClientY) >= 3
    ) {
      clearLongPressTimer();
    }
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

  if (draggingVertex && e.pointerId === draggingVertex.pointerId) {
    if (moveSendRaf) {
      cancelAnimationFrame(moveSendRaf);
      moveSendRaf = 0;
    }
    try {
      canvasEl.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    if (draggingVertex.moved) {
      moveStrokePoints(
        boardState,
        draggingVertex.strokeId,
        draggingVertex.currentPoints,
        true,
        draggingVertex.beforePoints
      );
      sendWs({
        type: 'stroke:move',
        id: draggingVertex.strokeId,
        points: draggingVertex.currentPoints,
        beforePoints: draggingVertex.beforePoints,
        commit: true,
      });
      canUndo = boardState.history.length > 0;
      canRedo = false;
    }
    draggingVertex = null;
    activePointerId = null;
    renderer.invalidateCommitted();
    if (lastPointerType === 'mouse' && cursorLogicalPt) {
      updateStrokeHover(cursorLogicalPt);
    }
    updateCanvasCursor();
    updateToolbarState();
    updateDrawingPopup();
    updateBodyState();
    return;
  }

  if (movingStroke && e.pointerId === movingStroke.pointerId) {
    clearLongPressTimer();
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
    const wasLongPressNoDrag = movingStroke.fromLongPress && !movingStroke.moved;
    const menuStrokeId = movingStroke.strokeId;
    const menuX = movingStroke.menuClientX;
    const menuY = movingStroke.menuClientY;
    movingStroke = null;
    activePointerId = null;
    renderer.setHighlightedStroke(null);
    renderer.invalidateCommitted();
    if (lastPointerType === 'mouse' && cursorLogicalPt) {
      updateStrokeHover(cursorLogicalPt);
    }
    updateCanvasCursor();
    updateToolbarState();
    updateDrawingPopup();
    updateBodyState();
    if (wasLongPressNoDrag) {
      openLineContextMenu(menuStrokeId, menuX, menuY);
    }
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
  if (kbdGlideMode === 'draw') {
    stopKbdGlide();
    heldArrowKeys.clear();
  }
  const strokeId = activeLocalStrokeId;
  const keepExactSharp = usedKeyboardDraw;
  usedKeyboardDraw = false;
  kbdDrawPosFloat = null;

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

  // Smart auto-beautify on release for pen strokes (keep exact sharp corners for keyboard-drawn lines)
  const activeStroke = boardState.activeStrokes.get(strokeId);
  let overridePoints = null;
  let sharp = false;
  if (keepExactSharp) {
    sharp = true;
  } else if (activeStroke && activeStroke.tool === 'pen') {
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
  } else if (sharp) {
    sendWs({ type: 'stroke:end', id: strokeId, sharp: true });
  } else {
    sendWs({ type: 'stroke:end', id: strokeId });
  }
  updateCanvasCursor();
  updateToolbarState();
  updateDrawingPopup();
  updateBodyState();
}

// Right-click / long-press floating Line Options Menu helpers
let contextMenuStrokeId = null;

function closeLineContextMenu() {
  contextMenuStrokeId = null;
  if (lineContextMenu) lineContextMenu.hidden = true;
}

function renderLineMenuColors(currentColorHex) {
  if (!lineMenuColors) return;
  const activeUpper = (currentColorHex || '#111827').toUpperCase();
  lineMenuColors.innerHTML = '';
  for (const col of ALL_COLORS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('role', 'menuitemradio');
    const isCurrent = col.hex.toUpperCase() === activeUpper;
    btn.setAttribute('aria-checked', String(isCurrent));
    btn.setAttribute('aria-label', `Change line color to ${col.label}`);
    btn.dataset.colorHex = col.hex;
    btn.style.backgroundColor = col.hex;
    btn.className = `w-7 h-7 rounded-full cursor-pointer transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1 ${
      isCurrent ? 'ring-2 ring-offset-2 ring-slate-900 scale-105' : 'border border-black/10'
    }`;
    btn.addEventListener('click', () => {
      if (!contextMenuStrokeId) return;
      const targetId = contextMenuStrokeId;
      updateStrokeStyle(boardState, targetId, { color: col.hex }, true);
      renderer.invalidateCommitted();
      sendWs({ type: 'stroke:update', id: targetId, color: col.hex });
      canUndo = boardState.history.length > 0;
      canRedo = false;
      closeLineContextMenu();
      updateToolbarState();
      updateBodyState();
    });
    lineMenuColors.appendChild(btn);
  }
}

function openLineContextMenu(strokeId, clientX, clientY) {
  const stroke = getStrokeById(strokeId);
  if (!stroke || !lineContextMenu) return;
  contextMenuStrokeId = strokeId;
  setSelectedStroke(strokeId);
  renderLineMenuColors(stroke.color);

  lineContextMenu.hidden = false;
  const mw = lineContextMenu.offsetWidth || 216;
  const mh = lineContextMenu.offsetHeight || 190;
  const x = Math.max(8, Math.min(window.innerWidth - mw - 8, clientX + 6));
  const y = Math.max(8, Math.min(window.innerHeight - mh - 8, clientY + 6));
  lineContextMenu.style.left = `${Math.round(x)}px`;
  lineContextMenu.style.top = `${Math.round(y)}px`;
}

if (lineMenuRightAngle) {
  lineMenuRightAngle.addEventListener('click', () => {
    if (!contextMenuStrokeId) return;
    const stroke = getStrokeById(contextMenuStrokeId);
    if (!stroke) return closeLineContextMenu();
    const res = makeStrokeRightAngled(stroke.points);
    if (res) {
      updateStrokeStyle(boardState, stroke.id, { points: res.points, sharp: true }, true);
      renderer.invalidateCommitted();
      sendWs({ type: 'stroke:update', id: stroke.id, points: res.points, sharp: true });
      canUndo = boardState.history.length > 0;
      canRedo = false;
      updateToolbarState();
      updateBodyState();
    }
    closeLineContextMenu();
  });
}

if (lineMenuStraight) {
  lineMenuStraight.addEventListener('click', () => {
    if (!contextMenuStrokeId) return;
    const stroke = getStrokeById(contextMenuStrokeId);
    if (!stroke) return closeLineContextMenu();
    const res = straightenStrokeEndToEnd(stroke.points);
    if (res) {
      updateStrokeStyle(boardState, stroke.id, { points: res.points, sharp: true }, true);
      renderer.invalidateCommitted();
      sendWs({ type: 'stroke:update', id: stroke.id, points: res.points, sharp: true });
      canUndo = boardState.history.length > 0;
      canRedo = false;
      updateToolbarState();
      updateBodyState();
    }
    closeLineContextMenu();
  });
}

if (lineMenuDelete) {
  lineMenuDelete.addEventListener('click', () => {
    if (!contextMenuStrokeId) return;
    const targetId = contextMenuStrokeId;
    closeLineContextMenu();
    setSelectedStroke(null);
    clearHoverState();
    deleteStroke(boardState, targetId, true);
    renderer.invalidateCommitted();
    sendWs({ type: 'stroke:delete', id: targetId });
    canUndo = boardState.history.length > 0;
    canRedo = false;
    updateCanvasCursor();
    updateToolbarState();
    updateBodyState();
  });
}

// Dismiss line options menu when clicking anywhere outside it
window.addEventListener('pointerdown', (e) => {
  if (lineContextMenu && !lineContextMenu.hidden && !lineContextMenu.contains(e.target)) {
    closeLineContextMenu();
  }
});

// Right-click on any drawn line opens the Line Options Menu right at the cursor
canvasEl.addEventListener('contextmenu', (e) => {
  if (!joined) return;
  const pt = renderer.clientToLogical(e.clientX, e.clientY);
  if (!pt) return;
  const hit = hitTestStrokeExact(boardState.history, pt, 6);
  if (!hit) return;
  e.preventDefault();
  if (symbolOverlay.getSelectedId()) symbolOverlay.select(null);
  openLineContextMenu(hit.id, e.clientX, e.clientY);
});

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
  if ((e.pointerType || 'mouse') === 'mouse' && !movingStroke && !draggingVertex && activePointerId === null) {
    cursorOverCanvas = false;
    clearHoverState();
    updateCanvasCursor();
  }
});

// Helpers for D draw-lock, precision keyboard Arrow drawing, and Arrow nudging of selected lines/symbols
function getHeldArrowVector() {
  let vx = 0;
  let vy = 0;
  for (const k of heldArrowKeys) {
    const dir = computeArrowDirection(k);
    if (dir) {
      vx += dir.dx;
      vy += dir.dy;
    }
  }
  if (vx === 0 && vy === 0) return null;
  const len = Math.hypot(vx, vy);
  return { nx: vx / len, ny: vy / len };
}

function stopKbdGlide() {
  if (kbdGlideRaf) {
    cancelAnimationFrame(kbdGlideRaf);
    kbdGlideRaf = 0;
  }
  kbdGlideMode = null;
  kbdGlideStartTs = 0;
  kbdGlideLastTs = 0;
}

function commitKbdMoveSession() {
  if (!kbdMoveSession) return;
  const session = kbdMoveSession;
  kbdMoveSession = null;
  if (!session.moved) return;

  if (session.kind === 'symbol') {
    const updated = updateSymbol(
      boardState,
      session.id,
      { x: session.current.x, y: session.current.y },
      true,
      session.before
    );
    if (updated) {
      renderer.setSymbols(boardState.symbols);
      symbolOverlay.sync();
      sendWs({
        type: 'symbol:update',
        id: session.id,
        patch: { x: updated.x, y: updated.y },
        before: session.before,
        commit: true,
      });
      canUndo = boardState.history.length > 0;
      canRedo = false;
      updateToolbarState();
      updateBodyState();
    }
  } else if (session.kind === 'stroke') {
    moveStrokePoints(boardState, session.id, session.current, true, session.before);
    renderer.invalidateCommitted();
    sendWs({
      type: 'stroke:move',
      id: session.id,
      points: session.current,
      beforePoints: session.before,
      commit: true,
    });
    canUndo = boardState.history.length > 0;
    canRedo = false;
    updateToolbarState();
    updateBodyState();
  }
}

function ensureKbdDrawStarted() {
  if (activeLocalStrokeId) return true;
  if (longPressTimer) clearLongPressTimer();
  const startPt = cursorLogicalPt
    ? { x: cursorLogicalPt.x, y: cursorLogicalPt.y }
    : { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 };
  cursorLogicalPt = startPt;
  cursorOverCanvas = true;
  lastPointerType = 'mouse';
  if (symbolOverlay.getSelectedId()) symbolOverlay.select(null);
  if (selectedStrokeId) setSelectedStroke(null);
  clearHoverState();
  beginStrokeAt('kbd', startPt);
  kbdDrawPosFloat = { x: startPt.x, y: startPt.y };
  usedKeyboardDraw = true;
  updateCanvasCursor();
  updateBodyState();
  return true;
}

function appendKeyboardDrawPoint(nextPt) {
  if (!activeLocalStrokeId || !nextPt) return;
  if (longPressTimer) {
    clearLongPressTimer();
    longPressCandidate = null;
  }
  cursorLogicalPt = nextPt;
  usedKeyboardDraw = true;
  const accepted = appendPoints(boardState, activeLocalStrokeId, [nextPt]);
  if (accepted.length > 0) {
    renderer.notifyActiveChanged();
    pendingSendPoints.push(...accepted);
    if (!flushPointsRaf) {
      flushPointsRaf = requestAnimationFrame(flushPointBatch);
    }
  }
  updateLocalCursorVisual();
}

function applyKeyboardMoveDelta(kind, id, dx, dy) {
  if (kind === 'symbol') {
    const sym = boardState.symbols.find((s) => s.id === id);
    if (!sym) return false;
    if (!kbdMoveSession || kbdMoveSession.kind !== 'symbol' || kbdMoveSession.id !== id) {
      commitKbdMoveSession();
      kbdMoveSession = {
        kind: 'symbol',
        id,
        before: { ...sym },
        current: { x: sym.x, y: sym.y },
        fx: sym.x,
        fy: sym.y,
        moved: false,
      };
    }
    kbdMoveSession.fx += dx;
    kbdMoveSession.fy += dy;
    const nudged = nudgeSymbolPosition(
      { ...sym, x: kbdMoveSession.fx, y: kbdMoveSession.fy },
      0,
      0
    );
    if (!nudged) return false;
    kbdMoveSession.fx = nudged.x;
    kbdMoveSession.fy = nudged.y;
    if (nudged.x === sym.x && nudged.y === sym.y) return false;
    kbdMoveSession.current = nudged;
    kbdMoveSession.moved = true;
    updateSymbol(boardState, id, { x: nudged.x, y: nudged.y }, false);
    renderer.setSymbols(boardState.symbols);
    symbolOverlay.sync();
    sendWs({ type: 'symbol:update', id, patch: { x: nudged.x, y: nudged.y }, commit: false });
    return true;
  }

  if (kind === 'stroke') {
    const stroke = getStrokeById(id);
    if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) return false;
    if (!kbdMoveSession || kbdMoveSession.kind !== 'stroke' || kbdMoveSession.id !== id) {
      commitKbdMoveSession();
      kbdMoveSession = {
        kind: 'stroke',
        id,
        before: stroke.points.map((p) => ({ ...p })),
        current: stroke.points.map((p) => ({ ...p })),
        fx: 0,
        fy: 0,
        moved: false,
      };
    }
    const nextPts = shiftPointsByDelta(kbdMoveSession.before, kbdMoveSession.fx + dx, kbdMoveSession.fy + dy);
    if (nextPts.length === 0) return false;
    const appliedDx = nextPts[0].x - kbdMoveSession.before[0].x;
    const appliedDy = nextPts[0].y - kbdMoveSession.before[0].y;
    kbdMoveSession.fx = appliedDx;
    kbdMoveSession.fy = appliedDy;
    const changed = nextPts.some(
      (p, idx) => p.x !== stroke.points[idx].x || p.y !== stroke.points[idx].y
    );
    if (!changed) return false;
    kbdMoveSession.current = nextPts;
    kbdMoveSession.moved = true;
    moveStrokePoints(boardState, id, nextPts, false);
    renderer.invalidateCommitted();
    if (!moveSendRaf) {
      moveSendRaf = requestAnimationFrame(() => {
        moveSendRaf = 0;
        if (kbdMoveSession && kbdMoveSession.kind === 'stroke') {
          sendWs({
            type: 'stroke:move',
            id: kbdMoveSession.id,
            points: kbdMoveSession.current,
            commit: false,
          });
        }
      });
    }
    return true;
  }
  return false;
}

function stepKbdGlide(ts) {
  if (!kbdGlideMode || heldArrowKeys.size === 0 || !joined) {
    stopKbdGlide();
    return;
  }
  if (!kbdGlideStartTs) {
    kbdGlideStartTs = ts;
    kbdGlideLastTs = ts;
  }
  const elapsed = ts - kbdGlideStartTs;
  const dt = Math.min(0.05, Math.max(0, (ts - kbdGlideLastTs) / 1000));
  kbdGlideLastTs = ts;

  const isPanMode = kbdGlideMode === 'pan';
  if ((isPanMode || elapsed >= KBD_GLIDE_HOLD_DELAY_MS) && dt > 0) {
    const vec = getHeldArrowVector();
    if (vec) {
      if (isPanMode) {
        if (currentZoom <= MIN_ZOOM) {
          stopKbdGlide();
          return;
        }
        const panSpeed = kbdShiftHeld ? ARROW_PAN_FAST_SPEED_PX_S : ARROW_PAN_SPEED_PX_S;
        canvasViewport.scrollLeft += vec.nx * panSpeed * dt;
        canvasViewport.scrollTop += vec.ny * panSpeed * dt;
      } else if (kbdGlideMode === 'cursor') {
        const curSpeed = kbdShiftHeld ? ARROW_CURSOR_FAST_GLIDE_SPEED : ARROW_CURSOR_GLIDE_SPEED;
        if (!kbdDrawPosFloat) {
          kbdDrawPosFloat = cursorLogicalPt
            ? { x: cursorLogicalPt.x, y: cursorLogicalPt.y }
            : { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 };
        }
        const rawX = Math.max(0, Math.min(CANVAS_WIDTH, kbdDrawPosFloat.x + vec.nx * curSpeed * dt));
        const rawY = Math.max(0, Math.min(CANVAS_HEIGHT, kbdDrawPosFloat.y + vec.ny * curSpeed * dt));
        kbdDrawPosFloat = { x: rawX, y: rawY };
        cursorLogicalPt = {
          x: Math.round(rawX * 10) / 10,
          y: Math.round(rawY * 10) / 10,
        };
        cursorOverCanvas = true;
        lastPointerType = 'mouse';
        updateLocalCursorVisual();
      } else {
        const speed = kbdShiftHeld ? ARROW_FAST_GLIDE_SPEED : ARROW_GLIDE_SPEED;
        const dx = vec.nx * speed * dt;
        const dy = vec.ny * speed * dt;
        if (kbdGlideMode === 'draw' && activeLocalStrokeId) {
          if (!kbdDrawPosFloat) {
            kbdDrawPosFloat = cursorLogicalPt
              ? { x: cursorLogicalPt.x, y: cursorLogicalPt.y }
              : { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 };
          }
          const rawX = Math.max(0, Math.min(CANVAS_WIDTH, kbdDrawPosFloat.x + dx));
          const rawY = Math.max(0, Math.min(CANVAS_HEIGHT, kbdDrawPosFloat.y + dy));
          kbdDrawPosFloat = { x: rawX, y: rawY };
          const rounded = {
            x: Math.round(rawX * 10) / 10,
            y: Math.round(rawY * 10) / 10,
          };
          if (!cursorLogicalPt || rounded.x !== cursorLogicalPt.x || rounded.y !== cursorLogicalPt.y) {
            appendKeyboardDrawPoint(rounded);
          }
        } else if (kbdGlideMode === 'symbol') {
          const symId = symbolOverlay.getSelectedId();
          if (symId) applyKeyboardMoveDelta('symbol', symId, dx, dy);
        } else if (kbdGlideMode === 'stroke') {
          if (selectedStrokeId) applyKeyboardMoveDelta('stroke', selectedStrokeId, dx, dy);
        }
      }
    }
  }
  kbdGlideRaf = requestAnimationFrame(stepKbdGlide);
}

function startKbdGlide(mode) {
  if (kbdGlideMode !== mode) {
    stopKbdGlide();
    kbdGlideMode = mode;
    kbdGlideStartTs = 0;
    kbdGlideLastTs = 0;
  }
  if (!kbdGlideRaf) {
    kbdGlideRaf = requestAnimationFrame(stepKbdGlide);
  }
}

function finishActiveKeyboardStroke() {
  if (activePointerId === 'kbd' && activeLocalStrokeId) {
    finishLocalStroke({ pointerId: 'kbd' });
  }
}

function releaseDrawLock() {
  if (!isDKeyHeld && activePointerId !== 'kbd') return;
  isDKeyHeld = false;
  if (kbdGlideMode === 'draw' && activePointerId === 'kbd') {
    heldArrowKeys.clear();
    stopKbdGlide();
  }
  finishActiveKeyboardStroke();
  updateCanvasCursor();
  updateBodyState();
}

function releaseCursorShift() {
  if (!isSKeyHeld) return;
  isSKeyHeld = false;
  if (kbdGlideMode === 'cursor') {
    heldArrowKeys.clear();
    stopKbdGlide();
    kbdDrawPosFloat = null;
  }
  updateCanvasCursor();
  updateBodyState();
}

function resetKeyboardInteractionState() {
  heldArrowKeys.clear();
  stopKbdGlide();
  kbdDrawPosFloat = null;
  commitKbdMoveSession();
  releaseCursorShift();
  releaseDrawLock();
}

// Keyboard shortcuts: Undo / Redo / Delete / Escape / D draw-lock / S cursor-shift / Arrow pan, draw & nudge
window.addEventListener('keydown', (e) => {
  if (!joined) return;
  const targetTag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
  const isTyping = targetTag === 'input' || targetTag === 'textarea';
  const isMod = e.ctrlKey || e.metaKey;
  kbdShiftHeld = Boolean(e.shiftKey);

  if (e.key === 'Escape' && (symbolOverlay.getSelectedId() || selectedStrokeId || contextMenuStrokeId || isDKeyHeld || isSKeyHeld)) {
    closeLineContextMenu();
    resetKeyboardInteractionState();
    if (symbolOverlay.getSelectedId()) symbolOverlay.select(null);
    if (selectedStrokeId) setSelectedStroke(null);
    return;
  }

  // Hold 'D' to force drawing mode: disables line/shape selection & enables D + Arrow precision drawing
  if (!isTyping && !isMod && !e.altKey && (e.key === 'd' || e.key === 'D')) {
    if (!isDKeyHeld) {
      e.preventDefault();
      commitKbdMoveSession();
      isDKeyHeld = true;
      clearHoverState();
      updateCanvasCursor();
      updateBodyState();
    }
    return;
  }

  // Hold 'S' + Arrow keys to shift the cursor position on the screen without drawing
  if (!isTyping && !isMod && !e.altKey && (e.key === 's' || e.key === 'S')) {
    if (!isSKeyHeld) {
      e.preventDefault();
      commitKbdMoveSession();
      isSKeyHeld = true;
      if (!cursorLogicalPt) {
        cursorLogicalPt = { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 };
      }
      cursorOverCanvas = true;
      lastPointerType = 'mouse';
      clearHoverState();
      updateCanvasCursor();
      updateBodyState();
    }
    return;
  }

  if (!isTyping && (e.key === 'Delete' || e.key === 'Backspace') && symbolOverlay.getSelectedId()) {
    e.preventDefault();
    stopKbdGlide();
    kbdMoveSession = null;
    const id = symbolOverlay.getSelectedId();
    symbolOverlay.select(null);
    deleteSymbol(boardState, id, true);
    renderer.setSymbols(boardState.symbols);
    sendWs({ type: 'symbol:delete', id });
    updateBodyState();
    return;
  }

  // Arrow keys: (1) draw straight when mouse-down or D held, (2) move selected symbol/line freely, (3) pan when zoomed
  const arrowDir = computeArrowDirection(e.key);
  if (arrowDir && !isTyping && !isMod && !e.altKey) {
    // 1. Precision keyboard drawing: active mouse-down stroke OR D key held
    if (activeLocalStrokeId !== null || isDKeyHeld) {
      e.preventDefault();
      if (!activeLocalStrokeId) {
        ensureKbdDrawStarted();
      } else if (!kbdDrawPosFloat) {
        const curStroke = boardState.activeStrokes.get(activeLocalStrokeId);
        const lastPt =
          curStroke && curStroke.points.length > 0
            ? curStroke.points[curStroke.points.length - 1]
            : cursorLogicalPt || { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 };
        kbdDrawPosFloat = { x: lastPt.x, y: lastPt.y };
        cursorLogicalPt = { x: lastPt.x, y: lastPt.y };
      }

      if (!e.repeat) {
        const stepSize = e.shiftKey ? ARROW_FAST_TAP_STEP : ARROW_TAP_STEP;
        const nextPt = stepPointByArrow(kbdDrawPosFloat || cursorLogicalPt, e.key, stepSize);
        if (nextPt) {
          kbdDrawPosFloat = { x: nextPt.x, y: nextPt.y };
          appendKeyboardDrawPoint(nextPt);
        }
      }
      heldArrowKeys.add(e.key);
      startKbdGlide('draw');
      return;
    }

    // 1b. Shift cursor freely on screen without drawing while 'S' is held
    if (isSKeyHeld) {
      e.preventDefault();
      if (!cursorLogicalPt) {
        cursorLogicalPt = { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 };
      }
      if (!kbdDrawPosFloat) {
        kbdDrawPosFloat = { x: cursorLogicalPt.x, y: cursorLogicalPt.y };
      }
      if (!e.repeat) {
        const stepSize = e.shiftKey ? ARROW_FAST_TAP_STEP : ARROW_TAP_STEP;
        const nextPt = stepPointByArrow(kbdDrawPosFloat, e.key, stepSize);
        if (nextPt) {
          kbdDrawPosFloat = { x: nextPt.x, y: nextPt.y };
          cursorLogicalPt = nextPt;
        }
      }
      cursorOverCanvas = true;
      lastPointerType = 'mouse';
      updateLocalCursorVisual();
      heldArrowKeys.add(e.key);
      startKbdGlide('cursor');
      return;
    }

    // 2. Move selected electrical symbol freely with Arrow keys
    const selSymId = symbolOverlay.getSelectedId();
    if (selSymId) {
      e.preventDefault();
      if (!e.repeat) {
        const stepSize = e.shiftKey ? ARROW_FAST_TAP_STEP : ARROW_TAP_STEP;
        applyKeyboardMoveDelta('symbol', selSymId, arrowDir.dx * stepSize, arrowDir.dy * stepSize);
      }
      heldArrowKeys.add(e.key);
      startKbdGlide('symbol');
      return;
    }

    // 3. Move selected drawn line/stroke freely with Arrow keys
    if (selectedStrokeId) {
      e.preventDefault();
      if (!e.repeat) {
        const stepSize = e.shiftKey ? ARROW_FAST_TAP_STEP : ARROW_TAP_STEP;
        applyKeyboardMoveDelta('stroke', selectedStrokeId, arrowDir.dx * stepSize, arrowDir.dy * stepSize);
      }
      heldArrowKeys.add(e.key);
      startKbdGlide('stroke');
      return;
    }

    // 4. Default when nothing is selected: move the canvas smoothly just like the joystick
    if (e.target !== btnZoom && currentZoom > MIN_ZOOM) {
      e.preventDefault();
      heldArrowKeys.add(e.key);
      startKbdGlide('pan');
      return;
    }
  }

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

window.addEventListener('keyup', (e) => {
  kbdShiftHeld = Boolean(e.shiftKey);
  if (e.key === 'd' || e.key === 'D') {
    releaseDrawLock();
    return;
  }
  if (e.key === 's' || e.key === 'S') {
    releaseCursorShift();
    return;
  }
  if (heldArrowKeys.has(e.key)) {
    heldArrowKeys.delete(e.key);
    if (heldArrowKeys.size === 0) {
      const prevMode = kbdGlideMode;
      stopKbdGlide();
      if (prevMode === 'symbol' || prevMode === 'stroke') {
        commitKbdMoveSession();
      }
    }
  }
});

window.addEventListener('blur', resetKeyboardInteractionState);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) resetKeyboardInteractionState();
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
  const isZoomed = clamped > MIN_ZOOM;
  canvasViewport.dataset.zoomed = isZoomed ? 'true' : 'false';
  canvasFrame.style.width = `${Math.round(baseCanvasW * clamped)}px`;
  canvasFrame.style.height = `${Math.round(baseCanvasH * clamped)}px`;
  if (panJoystick) {
    panJoystick.hidden = !isZoomed;
    if (!isZoomed) {
      resetPanJoystick();
    }
  }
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
  syncCanvasRuler();
}

// Sparse horizontal coordinate ruler (only 7 numbers: 0, 200, 400, 600, 800, 1000, 1200)
const RULER_TICKS = [0, 200, 400, 600, 800, 1000, 1200];
if (canvasRulerTrack) {
  canvasRulerTrack.innerHTML = RULER_TICKS.map((val, idx) => {
    const edge = idx === 0 ? ' data-edge="start"' : idx === RULER_TICKS.length - 1 ? ' data-edge="end"' : '';
    return `<span class="canvas-ruler-mark"${edge} style="left: ${(val / CANVAS_WIDTH) * 100}%">${val}</span>`;
  }).join('');
}

function syncCanvasRuler() {
  if (!canvasRulerTrack || !canvasAreaEl || !canvasFrame) return;
  const areaRect = canvasAreaEl.getBoundingClientRect();
  const frameRect = canvasFrame.getBoundingClientRect();
  const offsetX = frameRect.left - areaRect.left;
  canvasRulerTrack.style.width = `${frameRect.width}px`;
  canvasRulerTrack.style.transform = `translate3d(${offsetX}px, 0, 0)`;
}

// Grid style & Theme preferences (persisted in localStorage)
const PREFS_STORAGE_KEY = 'likecanvas_prefs';
let uiPrefs = {
  gridStyle: 'dotted', // 'plain' | 'lines' | 'dotted'
  appTheme: 'light', // 'light' | 'dark' | 'color'
  appColor: '#e0f2fe',
  canvasTheme: 'light', // 'light' | 'dark' | 'color'
  canvasColor: '#fefce8',
};

function loadUiPrefs() {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    if (parsed.gridStyle === 'plain' || parsed.gridStyle === 'lines' || parsed.gridStyle === 'dotted') {
      uiPrefs.gridStyle = parsed.gridStyle;
    }
    if (parsed.appTheme === 'light' || parsed.appTheme === 'dark' || parsed.appTheme === 'color') {
      uiPrefs.appTheme = parsed.appTheme;
    }
    if (parsed.canvasTheme === 'light' || parsed.canvasTheme === 'dark' || parsed.canvasTheme === 'color') {
      uiPrefs.canvasTheme = parsed.canvasTheme;
    }
    if (typeof parsed.appColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.appColor)) {
      uiPrefs.appColor = parsed.appColor;
    }
    if (typeof parsed.canvasColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.canvasColor)) {
      uiPrefs.canvasColor = parsed.canvasColor;
    }
  } catch {
    // Ignore invalid storage
  }
}

function saveUiPrefs() {
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(uiPrefs));
  } catch {
    // Ignore storage quota/privacy failures
  }
}

function hexLuminance(hex) {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return 1;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function resolveCanvasBgColor() {
  if (uiPrefs.canvasTheme === 'dark') return '#0f172a';
  if (uiPrefs.canvasTheme === 'color') return uiPrefs.canvasColor;
  return '#FFFFFF';
}

function applyUiPrefs(persist = true) {
  const root = document.documentElement;
  if (uiPrefs.appTheme === 'dark') {
    root.dataset.appTheme = 'dark';
    root.style.removeProperty('--app-bg');
    root.style.removeProperty('--app-surface');
    root.style.removeProperty('--app-card');
    root.style.removeProperty('--app-border');
    root.style.removeProperty('--app-text');
  } else if (uiPrefs.appTheme === 'color') {
    const hex = uiPrefs.appColor;
    const dark = hexLuminance(hex) < 0.45;
    root.dataset.appTheme = 'color';
    root.style.setProperty('--app-bg', hex);
    root.style.setProperty('--app-surface', dark ? 'rgba(15, 23, 42, 0.72)' : 'rgba(255, 255, 255, 0.78)');
    root.style.setProperty('--app-card', dark ? 'rgba(30, 41, 59, 0.85)' : 'rgba(255, 255, 255, 0.88)');
    root.style.setProperty('--app-border', dark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(15, 23, 42, 0.16)');
    root.style.setProperty('--app-text', dark ? '#f1f5f9' : '#0f172a');
  } else {
    root.removeAttribute('data-app-theme');
    root.style.removeProperty('--app-bg');
    root.style.removeProperty('--app-surface');
    root.style.removeProperty('--app-card');
    root.style.removeProperty('--app-border');
    root.style.removeProperty('--app-text');
  }

  const canvasBg = resolveCanvasBgColor();
  renderer.setBackgroundOptions({ gridStyle: uiPrefs.gridStyle, canvasBg });

  if (themePreviewDot) {
    themePreviewDot.style.backgroundColor =
      uiPrefs.appTheme === 'dark' ? '#0f172a' : uiPrefs.appTheme === 'color' ? uiPrefs.appColor : '#ffffff';
  }
  if (inputThemeColor) inputThemeColor.value = uiPrefs.appColor;
  if (inputCanvasColor) inputCanvasColor.value = uiPrefs.canvasColor;

  if (gridThemePopover) {
    gridThemePopover.querySelectorAll('[data-grid-choice]').forEach((btn) => {
      const active = btn.dataset.gridChoice === uiPrefs.gridStyle;
      btn.dataset.active = String(active);
      btn.setAttribute('aria-checked', String(active));
      const check = btn.querySelector('.grid-check');
      if (check) check.textContent = active ? '✓' : '';
    });
    const activeChecks = {
      light: uiPrefs.appTheme === 'light' && uiPrefs.canvasTheme === 'light',
      'light-canvas': uiPrefs.canvasTheme === 'light' && uiPrefs.appTheme !== 'light',
      dark: uiPrefs.appTheme === 'dark' && uiPrefs.canvasTheme === 'dark',
      'dark-canvas': uiPrefs.canvasTheme === 'dark' && uiPrefs.appTheme !== 'dark',
    };
    gridThemePopover.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      const active = Boolean(activeChecks[btn.dataset.themeChoice]);
      btn.dataset.active = String(active);
      const check = btn.querySelector('.theme-check');
      if (check) check.textContent = active ? '✓' : '';
    });
  }

  if (persist) saveUiPrefs();
}

function positionGridThemePopover() {
  if (!btnGridMenu || !gridThemePopover || gridThemePopover.hidden) return;
  const br = btnGridMenu.getBoundingClientRect();
  const popW = gridThemePopover.offsetWidth || 212;
  const popH = gridThemePopover.offsetHeight || 200;
  let left = br.left + br.width / 2 - popW / 2;
  left = Math.max(8, Math.min(window.innerWidth - popW - 8, left));
  const top = Math.max(8, br.top - popH - 10);
  gridThemePopover.style.left = `${Math.round(left)}px`;
  gridThemePopover.style.top = `${Math.round(top)}px`;
}

function setGridMenuOpen(open, showThemes = false) {
  if (!btnGridMenu || !gridThemePopover) return;
  gridThemePopover.hidden = !open;
  btnGridMenu.setAttribute('aria-expanded', String(open));
  if (open) {
    if (gridMenuMain) gridMenuMain.hidden = showThemes;
    if (gridMenuThemes) gridMenuThemes.hidden = !showThemes;
    positionGridThemePopover();
  }
}

if (btnGridMenu && gridThemePopover) {
  btnGridMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    setGridMenuOpen(gridThemePopover.hidden, false);
  });

  if (btnOpenThemeMenu) {
    btnOpenThemeMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      if (gridMenuMain) gridMenuMain.hidden = true;
      if (gridMenuThemes) gridMenuThemes.hidden = false;
      positionGridThemePopover();
    });
  }

  if (btnBackGridMenu) {
    btnBackGridMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      if (gridMenuMain) gridMenuMain.hidden = false;
      if (gridMenuThemes) gridMenuThemes.hidden = true;
      positionGridThemePopover();
    });
  }

  gridThemePopover.querySelectorAll('[data-grid-choice]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      uiPrefs.gridStyle = btn.dataset.gridChoice;
      applyUiPrefs(true);
    });
  });

  gridThemePopover.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const choice = btn.dataset.themeChoice;
      if (choice === 'light') {
        uiPrefs.appTheme = 'light';
        uiPrefs.canvasTheme = 'light';
      } else if (choice === 'light-canvas') {
        uiPrefs.canvasTheme = 'light';
      } else if (choice === 'dark') {
        uiPrefs.appTheme = 'dark';
        uiPrefs.canvasTheme = 'dark';
      } else if (choice === 'dark-canvas') {
        uiPrefs.canvasTheme = 'dark';
      }
      applyUiPrefs(true);
    });
  });

  if (inputThemeColor) {
    inputThemeColor.addEventListener('input', () => {
      uiPrefs.appTheme = 'color';
      uiPrefs.appColor = inputThemeColor.value;
      uiPrefs.canvasTheme = 'color';
      uiPrefs.canvasColor = inputThemeColor.value;
      applyUiPrefs(true);
    });
  }

  if (inputCanvasColor) {
    inputCanvasColor.addEventListener('input', () => {
      uiPrefs.canvasTheme = 'color';
      uiPrefs.canvasColor = inputCanvasColor.value;
      applyUiPrefs(true);
    });
  }

  document.addEventListener('pointerdown', (e) => {
    if (gridThemePopover.hidden) return;
    if (!gridThemePopover.contains(e.target) && !btnGridMenu.contains(e.target)) {
      setGridMenuOpen(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !gridThemePopover.hidden) {
      setGridMenuOpen(false);
    }
  });
}

loadUiPrefs();
applyUiPrefs(false);

// Floating game-style pan joystick (smooth continuous 360-degree scrolling in zoom mode)
const JOYSTICK_MAX_RADIUS = 26;
const JOYSTICK_PAN_SPEED_PX_S = 900;
let joystickPointerId = null;
let joystickVec = { nx: 0, ny: 0 };
let joystickRaf = 0;
let joystickLastTs = 0;

function stopJoystickLoop() {
  if (joystickRaf) {
    cancelAnimationFrame(joystickRaf);
    joystickRaf = 0;
  }
  joystickLastTs = 0;
}

function resetPanJoystick() {
  joystickPointerId = null;
  joystickVec = { nx: 0, ny: 0 };
  stopJoystickLoop();
  if (panJoystick) panJoystick.dataset.active = 'false';
  if (panJoystickKnob) panJoystickKnob.style.transform = 'translate(0px, 0px)';
}

function stepJoystickPan(ts) {
  if (joystickPointerId === null || currentZoom <= MIN_ZOOM) {
    joystickRaf = 0;
    joystickLastTs = 0;
    return;
  }
  const dt = joystickLastTs ? Math.min(0.05, (ts - joystickLastTs) / 1000) : 0.016;
  joystickLastTs = ts;
  if (joystickVec.nx !== 0 || joystickVec.ny !== 0) {
    canvasViewport.scrollLeft += joystickVec.nx * JOYSTICK_PAN_SPEED_PX_S * dt;
    canvasViewport.scrollTop += joystickVec.ny * JOYSTICK_PAN_SPEED_PX_S * dt;
  }
  joystickRaf = requestAnimationFrame(stepJoystickPan);
}

function updateJoystickFromClient(clientX, clientY) {
  if (!panJoystick || !panJoystickKnob) return;
  const rect = panJoystick.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const res = computeJoystickVector(clientX - cx, clientY - cy, JOYSTICK_MAX_RADIUS, 3);
  joystickVec = { nx: res.nx, ny: res.ny };
  panJoystickKnob.style.transform = `translate(${res.knobX}px, ${res.knobY}px)`;
}

if (panJoystick) {
  panJoystick.addEventListener('pointerenter', () => {
    if (cursorOverCanvas) {
      cursorOverCanvas = false;
      clearHoverState();
      updateCanvasCursor();
    }
  });

  panJoystick.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    if (currentZoom <= MIN_ZOOM) return;
    e.preventDefault();
    e.stopPropagation();
    joystickPointerId = e.pointerId;
    panJoystick.dataset.active = 'true';
    try {
      panJoystick.setPointerCapture(e.pointerId);
    } catch {
      // Safe fallback
    }
    updateJoystickFromClient(e.clientX, e.clientY);
    if (!joystickRaf) {
      joystickLastTs = 0;
      joystickRaf = requestAnimationFrame(stepJoystickPan);
    }
  });

  panJoystick.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joystickPointerId) return;
    e.preventDefault();
    e.stopPropagation();
    updateJoystickFromClient(e.clientX, e.clientY);
  });

  const finishJoystickDrag = (e) => {
    if (e.pointerId !== joystickPointerId) return;
    try {
      panJoystick.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    resetPanJoystick();
  };
  panJoystick.addEventListener('pointerup', finishJoystickDrag);
  panJoystick.addEventListener('pointercancel', finishJoystickDrag);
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

// Slow mobile startup auto-zoom: opens in normal mode (100%), then gently zooms to top-left
// so placed symbols match the exact visual scale seen in the mobile symbols strip.
let autoZoomDelayTimer = 0;
let autoZoomRaf = 0;
let mobileAutoZoomDone = false;

function cancelAutoZoom() {
  if (autoZoomDelayTimer) {
    clearTimeout(autoZoomDelayTimer);
    autoZoomDelayTimer = 0;
  }
  if (autoZoomRaf) {
    cancelAnimationFrame(autoZoomRaf);
    autoZoomRaf = 0;
  }
}

function computeMobileSymbolMatchZoom() {
  const resistorSvg = symbolsPanelEl
    ? symbolsPanelEl.querySelector('[data-symbol-id="resistor"] svg')
    : null;
  const previewW =
    resistorSvg && resistorSvg.getBoundingClientRect().width > 20
      ? resistorSvg.getBoundingClientRect().width
      : 54;
  const previewScale = previewW / 120; // resistor defaultW is 120 logical px
  const desiredCanvasW = CANVAS_WIDTH * previewScale;
  return clampZoom(desiredCanvasW / Math.max(1, baseCanvasW));
}

function scheduleMobileAutoZoom() {
  if (mobileAutoZoomDone) return;
  if (window.innerWidth >= 640 || window.innerHeight <= 540) return;
  mobileAutoZoomDone = true;

  autoZoomDelayTimer = setTimeout(() => {
    autoZoomDelayTimer = 0;
    if (window.innerWidth >= 640 || window.innerHeight <= 540) return;
    if (currentZoom > MIN_ZOOM + 0.01) return;

    measureBaseCanvasSize();
    const targetZoom = computeMobileSymbolMatchZoom();
    if (targetZoom <= MIN_ZOOM + 0.05) return;

    const stagePad = document.getElementById('canvas-stage-pad');
    const durationMs = 1800;
    const startTs = performance.now();

    function step(now) {
      const t = Math.min(1, (now - startTs) / durationMs);
      // Smooth easeInOutCubic so the user clearly watches the zoom move into top-left
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const z = MIN_ZOOM + (targetZoom - MIN_ZOOM) * ease;
      applyCanvasZoom(z, false);

      const padLeft = stagePad ? parseFloat(getComputedStyle(stagePad).paddingLeft) || 0 : 0;
      const padTop = stagePad ? parseFloat(getComputedStyle(stagePad).paddingTop) || 0 : 0;
      const targetScrollL = Math.max(0, padLeft - 10);
      const targetScrollT = Math.max(0, padTop - 10);
      canvasViewport.scrollLeft = targetScrollL * ease;
      canvasViewport.scrollTop = targetScrollT * ease;
      syncCanvasRuler();

      if (t < 1) {
        autoZoomRaf = requestAnimationFrame(step);
      } else {
        autoZoomRaf = 0;
      }
    }

    autoZoomRaf = requestAnimationFrame(step);
  }, 350);
}

// Cancel auto-zoom immediately on any manual zoom or pan interaction
if (btnZoom) btnZoom.addEventListener('pointerdown', cancelAutoZoom, { passive: true });
if (panJoystick) panJoystick.addEventListener('pointerdown', cancelAutoZoom, { passive: true });
if (canvasViewport) canvasViewport.addEventListener('touchstart', (e) => {
  if (e.touches.length >= 2) cancelAutoZoom();
}, { passive: true });
if (symbolsPanelEl) symbolsPanelEl.addEventListener('pointerdown', cancelAutoZoom, { passive: true });

const handleLayoutResize = () => {
  measureBaseCanvasSize();
  applyCanvasZoom(currentZoom, false);
  symbolOverlay.sync();
  syncCanvasRuler();
  positionGridThemePopover();
};
window.addEventListener('resize', handleLayoutResize);
if (canvasViewport) {
  canvasViewport.addEventListener('scroll', () => {
    syncCanvasRuler();
    if (symbolOverlay.getSelectedId()) symbolOverlay.sync();
  }, { passive: true });
}
window.addEventListener('orientationchange', () => {
  setTimeout(handleLayoutResize, 120);
});

// Connect socket immediately so joining is instantaneous
measureBaseCanvasSize();
applyCanvasZoom(MIN_ZOOM, false);
syncCanvasRuler();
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

// Handle name + room code join flow (supports ?room=12345 and ?autostart=1)
const params = new URLSearchParams(window.location.search);
const urlRoomParam = params.get('room');
const parsedUrlRoom = urlRoomParam ? normalizeRoomCode(urlRoomParam) : { ok: false, code: null };
const initialRoomCode = parsedUrlRoom.ok ? parsedUrlRoom.code : null;
let joinModal = null;

function completeJoin(name, roomCode, persist = true) {
  const safeCode = normalizeRoomCode(roomCode).ok ? normalizeRoomCode(roomCode).code : '10000';
  selfName = name;
  currentRoomCode = safeCode;
  joined = true;
  if (persist) {
    saveRememberedName(name);
  }
  if (joinModal) {
    joinModal.close();
    joinModal = null;
  }
  if (window.history && typeof window.history.replaceState === 'function') {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('room', safeCode);
    window.history.replaceState({}, '', `${nextUrl.pathname}${nextUrl.search}`);
  }
  if (!sendWs({ type: 'user:join', name, roomCode: safeCode })) {
    reconnectBanner.hidden = false;
  }
  updateBodyState();
  scheduleMobileAutoZoom();
}

const rememberedName = loadRememberedName();
if (params.get('autostart') === '1') {
  completeJoin(params.get('name') || 'Guest', initialRoomCode || '10000', false);
} else {
  joinModal = createJoinModal(appRoot, {
    initialName: rememberedName || '',
    initialRoomCode,
    onJoin(name, roomCode) {
      completeJoin(name, roomCode, true);
    },
  });
}
