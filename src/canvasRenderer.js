import { CANVAS_WIDTH, CANVAS_HEIGHT, GRID_SPACING } from '../shared/boardLogic.js';
import { drawSymbolOnCanvas } from '../shared/symbolsDef.js';
import { getEditableVertices } from '../shared/shapeSnap.js';

function hexLuminance(hex) {
  if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) return 1;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function isDarkHex(hex) {
  return hexLuminance(hex) < 0.45;
}

function resolveStrokeColorForBg(color, darkBg) {
  const c = color || '#111827';
  if (darkBg && hexLuminance(c) < 0.16) {
    return '#F8FAFC';
  }
  return c;
}

/**
 * Draw a smooth stroke onto a 2D context using quadratic Bézier midpoints.
 * Preserves crisp visibility on dots, short flicks, and continuous curves.
 */
function renderStrokePath(ctx, stroke, darkBg = false) {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = stroke.size;

  if (stroke.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.fillStyle = 'rgba(0,0,0,1)';
  } else {
    const drawColor = resolveStrokeColorForBg(stroke.color, darkBg);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = typeof stroke.opacity === 'number' ? stroke.opacity : 1;
    ctx.strokeStyle = drawColor;
    ctx.fillStyle = drawColor;
  }

  if (pts.length === 1) {
    const p = pts[0];
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1, stroke.size / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (pts.length === 2) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[1].x, pts[1].y);
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (stroke.sharp) {
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) * 0.5;
      const midY = (pts[i].y + pts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw the canvas background and optional grid (plain, continuous lines, or soft dotted).
 * Automatically adapts grid ink contrast for light, dark, or custom-colored canvas backgrounds.
 */
function renderGridBackground(ctx, { gridStyle = 'dotted', canvasBg = '#FFFFFF' } = {}) {
  ctx.save();
  const bg = typeof canvasBg === 'string' && /^#[0-9a-fA-F]{6}$/.test(canvasBg) ? canvasBg : '#FFFFFF';
  const dark = isDarkHex(bg);

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  if (gridStyle === 'lines') {
    ctx.strokeStyle = dark ? 'rgba(226, 232, 240, 0.14)' : 'rgba(100, 116, 139, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = GRID_SPACING; x < CANVAS_WIDTH; x += GRID_SPACING) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, CANVAS_HEIGHT);
    }
    for (let y = GRID_SPACING; y < CANVAS_HEIGHT; y += GRID_SPACING) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(CANVAS_WIDTH, y + 0.5);
    }
    ctx.stroke();
  } else if (gridStyle !== 'plain') {
    // Soft dotted/dashed grid (default)
    ctx.strokeStyle = dark ? 'rgba(226, 232, 240, 0.16)' : 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 6]);

    ctx.beginPath();
    for (let x = GRID_SPACING; x < CANVAS_WIDTH; x += GRID_SPACING) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, CANVAS_HEIGHT);
    }
    for (let y = GRID_SPACING; y < CANVAS_HEIGHT; y += GRID_SPACING) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(CANVAS_WIDTH, y + 0.5);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Subtle soft dots at major intersections (every 2 cells = 80px)
    ctx.fillStyle = dark ? 'rgba(226, 232, 240, 0.26)' : 'rgba(100, 116, 139, 0.34)';
    for (let x = GRID_SPACING * 2; x < CANVAS_WIDTH; x += GRID_SPACING * 2) {
      for (let y = GRID_SPACING * 2; y < CANVAS_HEIGHT; y += GRID_SPACING * 2) {
        ctx.beginPath();
        ctx.arc(x + 0.5, y + 0.5, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

/**
 * Draw subtle remote live cursor rings with name tags so remote drawing feels like live video.
 */
function renderRemoteCursors(ctx, activeStrokes, selfId, darkBg = false) {
  for (const stroke of activeStrokes.values()) {
    if (stroke.authorId === selfId) continue;
    const pts = stroke.points;
    if (!pts || pts.length === 0) continue;
    const tip = pts[pts.length - 1];
    const isEraser = stroke.tool === 'eraser';
    const accent = isEraser ? '#64748B' : resolveStrokeColorForBg(stroke.color || '#111827', darkBg);

    ctx.save();
    // Outer ring at active tip
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, isEraser ? Math.max(10, stroke.size * 0.5) : Math.max(5, stroke.size * 0.6 + 2), 0, Math.PI * 2);
    ctx.fillStyle = isEraser ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.85)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = accent;
    ctx.stroke();

    // Small center ink dot for pens
    if (!isEraser) {
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, Math.max(2.5, stroke.size * 0.3), 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
    }

    // Compact name label above-right of cursor
    const label = stroke.authorName || 'Guest';
    ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
    const textWidth = ctx.measureText(label).width;
    const padX = 8;
    const boxW = textWidth + padX * 2;
    const boxH = 24;
    let lx = tip.x + 12;
    let ly = tip.y - boxH - 8;
    if (lx + boxW > CANVAS_WIDTH - 4) lx = tip.x - boxW - 12;
    if (ly < 4) ly = tip.y + 14;

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(lx, ly, boxW, boxH, 7);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, lx + padX, ly + boxH / 2 + 0.5);
    ctx.restore();
  }
}

/**
 * Dual-layer collaborative Canvas 2D renderer using a fixed logical size (1200x800)
 * so every drawing appears identically across phone, tablet, and desktop screens.
 */
export function createCanvasRenderer(canvasEl, getSelfId) {
  const ctx = canvasEl.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context.');
  }

  // Offscreen canvas holding the active grid / background style
  const gridLayer = document.createElement('canvas');
  gridLayer.width = CANVAS_WIDTH;
  gridLayer.height = CANVAS_HEIGHT;
  const gridCtx = gridLayer.getContext('2d');
  let bgOptions = { gridStyle: 'dotted', canvasBg: '#FFFFFF' };
  renderGridBackground(gridCtx, bgOptions);

  // Offscreen canvas holding cached committed ink strokes (transparent background so eraser leaves grid intact!)
  const committedInk = document.createElement('canvas');
  committedInk.width = CANVAS_WIDTH;
  committedInk.height = CANVAS_HEIGHT;
  const committedCtx = committedInk.getContext('2d');

  // Offscreen scratch canvas for compositing active live strokes (pen + live eraser)
  const liveInk = document.createElement('canvas');
  liveInk.width = CANVAS_WIDTH;
  liveInk.height = CANVAS_HEIGHT;
  const liveCtx = liveInk.getContext('2d');

  // Fixed logical resolution; CSS scales cleanly preserving 3:2 ratio identically on every device
  canvasEl.width = CANVAS_WIDTH;
  canvasEl.height = CANVAS_HEIGHT;

  let committedDirty = true;
  let frameDirty = true;
  let rafId = 0;
  let currentHistory = [];
  let currentActive = new Map();
  let currentSymbols = [];
  let highlightedStrokeId = null;
  let hoveredStrokeId = null;
  let selectedStrokeId = null;
  let activeHandleIndex = -1;

  function rebuildCommittedInk() {
    const darkBg = isDarkHex(bgOptions.canvasBg);
    committedCtx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    for (let i = 0; i < currentHistory.length; i++) {
      const item = currentHistory[i];
      if (!item || item.opType) continue;
      renderStrokePath(committedCtx, item, darkBg);
    }
    committedDirty = false;
  }

  function renderPlacedSymbols(targetCtx) {
    for (let i = 0; i < currentSymbols.length; i++) {
      drawSymbolOnCanvas(targetCtx, currentSymbols[i]);
    }
  }

  function traceStrokeSegments(targetCtx, stroke) {
    const pts = stroke.points;
    if (!pts || pts.length === 0) return false;
    targetCtx.beginPath();
    targetCtx.moveTo(pts[0].x, pts[0].y);
    if (pts.length === 1) {
      targetCtx.arc(pts[0].x, pts[0].y, Math.max(1, (stroke.size || 4) / 2), 0, Math.PI * 2);
      return true;
    }
    if (pts.length === 2 || stroke.sharp) {
      for (let i = 1; i < pts.length; i++) {
        targetCtx.lineTo(pts[i].x, pts[i].y);
      }
    } else {
      for (let i = 1; i < pts.length - 1; i++) {
        const midX = (pts[i].x + pts[i + 1].x) * 0.5;
        const midY = (pts[i].y + pts[i + 1].y) * 0.5;
        targetCtx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
      }
      targetCtx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    }
    return true;
  }

  function renderHoveredStrokeGlow(targetCtx) {
    if (!hoveredStrokeId || hoveredStrokeId === selectedStrokeId || hoveredStrokeId === highlightedStrokeId) {
      return;
    }
    const stroke = currentHistory.find((item) => item && !item.opType && item.id === hoveredStrokeId);
    if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) return;

    targetCtx.save();
    targetCtx.lineCap = 'round';
    targetCtx.lineJoin = 'round';
    targetCtx.strokeStyle = 'rgba(2, 132, 199, 0.28)';
    targetCtx.lineWidth = (stroke.size || 4) + 8;
    if (traceStrokeSegments(targetCtx, stroke)) {
      targetCtx.stroke();
    }
    targetCtx.restore();
  }

  function renderSelectedStrokeOverlay(targetCtx) {
    const activeId = selectedStrokeId || highlightedStrokeId;
    if (!activeId) return;
    const stroke = currentHistory.find((item) => item && !item.opType && item.id === activeId);
    if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) return;

    // 1. Soft cyan-blue halo hugging the exact stroke shape (never obscures empty space inside corners)
    targetCtx.save();
    targetCtx.lineCap = 'round';
    targetCtx.lineJoin = 'round';
    targetCtx.strokeStyle = 'rgba(2, 132, 199, 0.22)';
    targetCtx.lineWidth = (stroke.size || 4) + 10;
    if (traceStrokeSegments(targetCtx, stroke)) {
      targetCtx.stroke();
    }

    // 2. Crisp thin dashed guide right along the segments
    targetCtx.strokeStyle = '#0284C7';
    targetCtx.lineWidth = 1.6;
    targetCtx.setLineDash([5, 4]);
    if (traceStrokeSegments(targetCtx, stroke)) {
      targetCtx.stroke();
    }
    targetCtx.setLineDash([]);
    targetCtx.restore();

    // 3. Draw crisp interactive control handles at every end (circle) and corner (square)
    if (selectedStrokeId && stroke.id === selectedStrokeId) {
      const vertices = getEditableVertices(stroke);
      for (let i = 0; i < vertices.length; i++) {
        const v = vertices[i];
        const isHot = v.index === activeHandleIndex;
        targetCtx.save();
        targetCtx.shadowColor = 'rgba(15, 23, 42, 0.24)';
        targetCtx.shadowBlur = isHot ? 6 : 4;
        targetCtx.shadowOffsetY = 1;
        targetCtx.fillStyle = isHot ? '#0284C7' : '#FFFFFF';
        targetCtx.strokeStyle = isHot ? '#FFFFFF' : '#0284C7';
        targetCtx.lineWidth = 2.4;

        if (v.kind === 'corner') {
          const half = isHot ? 7 : 6;
          targetCtx.beginPath();
          targetCtx.roundRect(v.x - half, v.y - half, half * 2, half * 2, 2);
          targetCtx.fill();
          targetCtx.stroke();
        } else {
          const r = isHot ? 7.5 : 6.5;
          targetCtx.beginPath();
          targetCtx.arc(v.x, v.y, r, 0, Math.PI * 2);
          targetCtx.fill();
          targetCtx.stroke();
        }
        targetCtx.restore();
      }
    }
  }

  function renderFrame() {
    rafId = 0;
    if (!frameDirty && !committedDirty) return;

    if (committedDirty) {
      rebuildCommittedInk();
    }

    // 1. Draw soft grid background
    ctx.drawImage(gridLayer, 0, 0);

    // 2. Check if any active stroke is an eraser (needs transparent composite layer)
    let hasActiveEraser = false;
    for (const stroke of currentActive.values()) {
      if (stroke.tool === 'eraser') {
        hasActiveEraser = true;
        break;
      }
    }

    // 2b. Subtle hover glow directly under the stroke being hovered
    renderHoveredStrokeGlow(ctx);

    const darkBg = isDarkHex(bgOptions.canvasBg);
    if (currentActive.size === 0) {
      ctx.drawImage(committedInk, 0, 0);
    } else if (!hasActiveEraser) {
      ctx.drawImage(committedInk, 0, 0);
      for (const stroke of currentActive.values()) {
        renderStrokePath(ctx, stroke, darkBg);
      }
    } else {
      liveCtx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      liveCtx.drawImage(committedInk, 0, 0);
      for (const stroke of currentActive.values()) {
        renderStrokePath(liveCtx, stroke, darkBg);
      }
      ctx.drawImage(liveInk, 0, 0);
    }

    // 3. Draw placed electronic symbols crisply on top of ink
    renderPlacedSymbols(ctx);

    // 4. Draw crisp selection outline and end/corner handles on the selected/moving line
    renderSelectedStrokeOverlay(ctx);

    // 5. Draw live remote drawer cursor rings and name tags
    renderRemoteCursors(ctx, currentActive, getSelfId(), darkBg);
    frameDirty = false;
  }

  function setHighlightedStroke(id) {
    highlightedStrokeId = id || null;
    scheduleRender();
  }

  function setHoveredStroke(id) {
    const next = id || null;
    if (hoveredStrokeId === next) return;
    hoveredStrokeId = next;
    scheduleRender();
  }

  function setSelectedStroke(id) {
    const next = id || null;
    if (selectedStrokeId === next) return;
    selectedStrokeId = next;
    activeHandleIndex = -1;
    scheduleRender();
  }

  function setActiveHandleIndex(idx) {
    const next = typeof idx === 'number' ? idx : -1;
    if (activeHandleIndex === next) return;
    activeHandleIndex = next;
    scheduleRender();
  }

  function scheduleRender() {
    frameDirty = true;
    if (!rafId) {
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  function setState(history, activeStrokes, symbols = []) {
    currentHistory = history;
    currentActive = activeStrokes;
    currentSymbols = symbols;
    committedDirty = true;
    scheduleRender();
  }

  function setSymbols(symbols) {
    currentSymbols = symbols;
    scheduleRender();
  }

  function notifyActiveChanged() {
    scheduleRender();
  }

  function appendCommittedStroke(stroke) {
    if (!committedDirty) {
      renderStrokePath(committedCtx, stroke, isDarkHex(bgOptions.canvasBg));
    }
    scheduleRender();
  }

  function invalidateCommitted() {
    committedDirty = true;
    scheduleRender();
  }

  /**
   * Convert a DOM pointer event into clamped logical canvas coordinates (0..1200, 0..800).
   */
  function clientToLogical(clientX, clientY) {
    const rect = canvasEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = ((clientX - rect.left) / rect.width) * CANVAS_WIDTH;
    const y = ((clientY - rect.top) / rect.height) * CANVAS_HEIGHT;
    return {
      x: Math.round(Math.max(0, Math.min(CANVAS_WIDTH, x)) * 10) / 10,
      y: Math.round(Math.max(0, Math.min(CANVAS_HEIGHT, y)) * 10) / 10,
    };
  }

  function exportPng() {
    if (committedDirty) {
      rebuildCommittedInk();
    }
    const out = document.createElement('canvas');
    out.width = CANVAS_WIDTH;
    out.height = CANVAS_HEIGHT;
    const outCtx = out.getContext('2d');
    if (!outCtx) return null;

    outCtx.drawImage(gridLayer, 0, 0);

    // Include committed ink plus any live strokes, excluding remote cursor name badges
    let hasActiveEraser = false;
    for (const stroke of currentActive.values()) {
      if (stroke.tool === 'eraser') {
        hasActiveEraser = true;
        break;
      }
    }

    const darkBg = isDarkHex(bgOptions.canvasBg);
    if (currentActive.size === 0) {
      outCtx.drawImage(committedInk, 0, 0);
    } else if (!hasActiveEraser) {
      outCtx.drawImage(committedInk, 0, 0);
      for (const stroke of currentActive.values()) {
        renderStrokePath(outCtx, stroke, darkBg);
      }
    } else {
      liveCtx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      liveCtx.drawImage(committedInk, 0, 0);
      for (const stroke of currentActive.values()) {
        renderStrokePath(liveCtx, stroke, darkBg);
      }
      outCtx.drawImage(liveInk, 0, 0);
    }

    renderPlacedSymbols(outCtx);

    return out.toDataURL('image/png');
  }

  function destroy() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function setBackgroundOptions(next = {}) {
    const prevDark = isDarkHex(bgOptions.canvasBg);
    bgOptions = {
      gridStyle: next.gridStyle === 'plain' || next.gridStyle === 'lines' ? next.gridStyle : 'dotted',
      canvasBg: typeof next.canvasBg === 'string' && /^#[0-9a-fA-F]{6}$/.test(next.canvasBg) ? next.canvasBg : '#FFFFFF',
    };
    const nextDark = isDarkHex(bgOptions.canvasBg);
    if (prevDark !== nextDark) {
      committedDirty = true;
    }
    renderGridBackground(gridCtx, bgOptions);
    scheduleRender();
  }

  // Paint initial empty grid right away
  scheduleRender();

  return {
    setState,
    setSymbols,
    setBackgroundOptions,
    setHighlightedStroke,
    setHoveredStroke,
    setSelectedStroke,
    setActiveHandleIndex,
    notifyActiveChanged,
    appendCommittedStroke,
    invalidateCommitted,
    clientToLogical,
    exportPng,
    destroy,
  };
}
