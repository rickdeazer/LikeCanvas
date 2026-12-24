export const CANVAS_WIDTH = 1200;
export const CANVAS_HEIGHT = 800;
export const GRID_SPACING = 40;
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;
export const MAX_HISTORY = 500;
export const MAX_NAME_LENGTH = 24;
export const MAX_POINTS_PER_BATCH = 64;
export const MAX_POINTS_PER_STROKE = 6000;

export const PEN_PRESETS = [
  { id: 'fine', label: 'Fine pen', size: 3, previewWidth: 2, description: 'Crisp notes & detail' },
  { id: 'pen', label: 'Medium pen', size: 6, previewWidth: 4, description: 'Balanced everyday ink' },
  { id: 'marker', label: 'Marker', size: 14, previewWidth: 8, description: 'Bold strokes & fills' },
  { id: 'highlighter', label: 'Highlighter', size: 24, opacity: 0.32, previewWidth: 11, description: 'Soft translucent wash' },
];

export const MAIN_COLORS = [
  { id: 'black', label: 'Black', hex: '#111827' },
  { id: 'red', label: 'Red', hex: '#DC2626' },
  { id: 'blue', label: 'Blue', hex: '#2563EB' },
];

export const EXTRA_COLORS = [
  { id: 'green', label: 'Green', hex: '#16A34A' },
  { id: 'orange', label: 'Orange', hex: '#EA580C' },
];

export const ALL_COLORS = [...MAIN_COLORS, ...EXTRA_COLORS];
export const ALLOWED_COLOR_HEX = new Set(ALL_COLORS.map((c) => c.hex.toUpperCase()));
export const ERASER_SIZE = 28;
export const ALLOWED_TOOLS = new Set(['pen', 'eraser']);

const PEN_PRESET_MAP = new Map(PEN_PRESETS.map((p) => [p.id, p]));

/**
 * Clean and validate a user's display name.
 * Returns { ok: true, name } or { ok: false, error }.
 */
export function normalizeName(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Please enter your name.' };
  }
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length === 0) {
    return { ok: false, error: 'Please enter your name.' };
  }
  if (cleaned.length > MAX_NAME_LENGTH) {
    return { ok: true, name: cleaned.slice(0, MAX_NAME_LENGTH).trim() };
  }
  return { ok: true, name: cleaned };
}

/**
 * Clamp a point strictly into the shared logical canvas coordinate space.
 * Coordinates are rounded to 1 decimal place to keep payloads compact and crisp.
 */
export function clampPoint(point) {
  if (!point || typeof point.x !== 'number' || typeof point.y !== 'number') {
    return null;
  }
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    return null;
  }
  const x = Math.round(Math.max(0, Math.min(CANVAS_WIDTH, point.x)) * 10) / 10;
  const y = Math.round(Math.max(0, Math.min(CANVAS_HEIGHT, point.y)) * 10) / 10;
  return { x, y };
}

/**
 * Validate a batch of points.
 */
export function validatePointsBatch(rawPoints) {
  if (!Array.isArray(rawPoints)) return [];
  const limit = Math.min(rawPoints.length, MAX_POINTS_PER_BATCH);
  const valid = [];
  for (let i = 0; i < limit; i++) {
    const pt = clampPoint(rawPoints[i]);
    if (pt) valid.push(pt);
  }
  return valid;
}

/**
 * Validate and normalize incoming stroke metadata.
 */
export function validateStrokeStart(payload, fallbackAuthor = 'Guest', authorId = 'local') {
  if (!payload || typeof payload.id !== 'string' || payload.id.trim().length === 0) {
    return null;
  }
  const id = payload.id.trim().slice(0, 64);
  const tool = ALLOWED_TOOLS.has(payload.tool) ? payload.tool : 'pen';
  const preset = PEN_PRESET_MAP.get(payload.penId) || PEN_PRESETS[1];
  const colorUpper = typeof payload.color === 'string' ? payload.color.toUpperCase() : '#111827';
  const color = ALLOWED_COLOR_HEX.has(colorUpper) ? colorUpper : '#111827';
  const sizeRaw = typeof payload.size === 'number' && Number.isFinite(payload.size) ? payload.size : tool === 'eraser' ? ERASER_SIZE : preset.size;
  const size = Math.max(1, Math.min(64, sizeRaw));
  const opacity = tool === 'eraser' ? 1 : (preset.opacity ?? 1);
  const startPoint = clampPoint(payload.point);
  if (!startPoint) return null;

  const authorCheck = normalizeName(payload.authorName || fallbackAuthor);
  const authorName = authorCheck.ok ? authorCheck.name : fallbackAuthor;

  return {
    id,
    tool,
    penId: tool === 'eraser' ? 'eraser' : preset.id,
    color: tool === 'eraser' ? '#FFFFFF' : color,
    size,
    opacity,
    authorId,
    authorName,
    points: [startPoint],
    startedAt: typeof payload.startedAt === 'number' ? payload.startedAt : Date.now(),
  };
}

/**
 * Create a fresh shared board state.
 */
export function createBoardState() {
  return {
    /** @type {Array<any>} */
    history: [],
    /** @type {Array<any>} */
    redoStack: [],
    /** @type {Map<string, any>} */
    activeStrokes: new Map(),
    /** @type {Set<string>} */
    seenIds: new Set(),
  };
}

/**
 * Idempotently begin a stroke in the shared board state.
 * Returns { added: boolean, stroke: object | null }.
 */
export function startStroke(state, stroke) {
  if (!stroke || !stroke.id) return { added: false, stroke: null };
  if (state.seenIds.has(stroke.id) || state.activeStrokes.has(stroke.id)) {
    return { added: false, stroke: state.activeStrokes.get(stroke.id) || null };
  }
  state.activeStrokes.set(stroke.id, stroke);
  return { added: true, stroke };
}

/**
 * Append validated points to an active stroke.
 * Returns the accepted points array (empty if stroke not found or full).
 */
export function appendPoints(state, strokeId, rawPoints) {
  const stroke = state.activeStrokes.get(strokeId);
  if (!stroke) return [];
  const valid = validatePointsBatch(rawPoints);
  if (valid.length === 0) return [];

  const remaining = MAX_POINTS_PER_STROKE - stroke.points.length;
  if (remaining <= 0) return [];

  const accepted = [];
  for (let i = 0; i < Math.min(valid.length, remaining); i++) {
    const pt = valid[i];
    const last = stroke.points[stroke.points.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 0.4) {
      stroke.points.push(pt);
      accepted.push(pt);
    }
  }
  return accepted;
}

/**
 * Finalize an active stroke, pushing it to the shared history stack and clearing redo.
 * Idempotent: returns null if the stroke was already committed or doesn't exist.
 */
export function endStroke(state, strokeId) {
  const stroke = state.activeStrokes.get(strokeId);
  if (!stroke) return null;
  state.activeStrokes.delete(strokeId);
  if (state.seenIds.has(stroke.id)) return null;

  state.seenIds.add(stroke.id);
  state.history.push(stroke);
  state.redoStack = [];

  if (state.history.length > MAX_HISTORY) {
    const evicted = state.history.shift();
    if (evicted) state.seenIds.delete(evicted.id);
  }
  return stroke;
}

/**
 * Cancel/discard an active stroke (e.g. if a user disconnects mid-stroke).
 */
export function cancelActiveStrokesByAuthor(state, authorId) {
  const committed = [];
  for (const [id, stroke] of state.activeStrokes.entries()) {
    if (stroke.authorId === authorId) {
      if (stroke.points.length > 0) {
        const done = endStroke(state, id);
        if (done) committed.push(done);
      } else {
        state.activeStrokes.delete(id);
      }
    }
  }
  return committed;
}

/**
 * Undo the most recent completed stroke equally for everyone on the board.
 * Returns the undone stroke, or null if history is empty.
 */
export function undoAction(state) {
  if (state.history.length === 0) return null;
  const stroke = state.history.pop();
  state.redoStack.push(stroke);
  return stroke;
}

/**
 * Redo the most recently undone stroke equally for everyone on the board.
 * Returns the redone stroke, or null if redoStack is empty.
 */
export function redoAction(state) {
  if (state.redoStack.length === 0) return null;
  const stroke = state.redoStack.pop();
  state.history.push(stroke);
  return stroke;
}

/**
 * Format a clean human-readable popup message for currently active drawers.
 */
export function formatDrawingBanner(activeEntries, selfClientId) {
  if (!Array.isArray(activeEntries) || activeEntries.length === 0) {
    return null;
  }

  // Group by unique authorId (latest action wins)
  const byAuthor = new Map();
  for (const entry of activeEntries) {
    if (!entry || !entry.authorId) continue;
    byAuthor.set(entry.authorId, entry);
  }

  const others = [];
  let selfEntry = null;
  for (const entry of byAuthor.values()) {
    if (entry.authorId === selfClientId) {
      selfEntry = entry;
    } else {
      others.push(entry);
    }
  }

  const targetList = others.length > 0 ? others : selfEntry ? [selfEntry] : [];
  if (targetList.length === 0) return null;

  const isSelfOnly = others.length === 0 && Boolean(selfEntry);
  const verbSingle = (tool) => (tool === 'eraser' ? 'erasing' : 'drawing');

  if (targetList.length === 1) {
    const entry = targetList[0];
    const action = verbSingle(entry.tool);
    return {
      text: isSelfOnly ? `You are ${action}` : `${entry.authorName} is ${action}`,
      color: entry.tool === 'eraser' ? '#64748B' : entry.color || '#111827',
      tool: entry.tool,
      isSelf: isSelfOnly,
      count: 1,
    };
  }

  const allErasing = targetList.every((e) => e.tool === 'eraser');
  const verb = allErasing ? 'erasing' : 'drawing';
  const names = targetList.map((e) => e.authorName);
  const label =
    names.length === 2
      ? `${names[0]} & ${names[1]}`
      : `${names[0]}, ${names[1]} +${names.length - 2}`;

  return {
    text: `${label} are ${verb}`,
    color: targetList[0].tool === 'eraser' ? '#64748B' : targetList[0].color || '#111827',
    tool: allErasing ? 'eraser' : 'pen',
    isSelf: false,
    count: targetList.length,
  };
}

/**
 * Clamp a zoom scale strictly between MIN_ZOOM and MAX_ZOOM, rounded to 2 decimal places.
 */
export function clampZoom(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return MIN_ZOOM;
  return Math.round(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, value)) * 100) / 100;
}

/**
 * Convert a zoom factor (1..3) to a slider percentage integer (100..300).
 */
export function zoomToPercent(zoom) {
  return Math.round(clampZoom(zoom) * 100);
}

/**
 * Convert a slider percentage integer (100..300) to a clamped zoom factor (1..3).
 */
export function percentToZoom(percent) {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return MIN_ZOOM;
  return clampZoom(percent / 100);
}

/**
 * Format a clean deterministic filename for exported canvas screenshots.
 */
export function formatScreenshotFilename(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const h = pad(date.getHours());
  const min = pad(date.getMinutes());
  return `likecanvas-${y}-${m}-${d}-${h}${min}.png`;
}

/**
 * Serialize full board state for initial client sync / reconnect sync.
 */
export function getSerializableState(state) {
  return {
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    history: state.history,
    activeStrokes: Array.from(state.activeStrokes.values()),
    canUndo: state.history.length > 0,
    canRedo: state.redoStack.length > 0,
  };
}
