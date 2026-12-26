import { CANVAS_WIDTH, CANVAS_HEIGHT, GRID_SPACING } from '../shared/boardLogic.js';
import { drawSymbolOnCanvas } from '../shared/symbolsDef.js';

/**
 * Draw a smooth stroke onto a 2D context using quadratic Bézier midpoints.
 * Preserves crisp visibility on dots, short flicks, and continuous curves.
 */
function renderStrokePath(ctx, stroke) {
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
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = typeof stroke.opacity === 'number' ? stroke.opacity : 1;
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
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
 * Draw a soft, non-rigid grid background (delicate dotted lines & gentle intersection marks)
 * so drawing ink stays crisp and highly visible on every screen.
 */
function renderSoftGrid(ctx) {
  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Very gentle hairline dashed grid lines (non-rigid feel, clear visibility)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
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
  ctx.fillStyle = 'rgba(100, 116, 139, 0.34)';
  for (let x = GRID_SPACING * 2; x < CANVAS_WIDTH; x += GRID_SPACING * 2) {
    for (let y = GRID_SPACING * 2; y < CANVAS_HEIGHT; y += GRID_SPACING * 2) {
      ctx.beginPath();
      ctx.arc(x + 0.5, y + 0.5, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Draw subtle remote live cursor rings with name tags so remote drawing feels like live video.
 */
function renderRemoteCursors(ctx, activeStrokes, selfId) {
  for (const stroke of activeStrokes.values()) {
    if (stroke.authorId === selfId) continue;
    const pts = stroke.points;
    if (!pts || pts.length === 0) continue;
    const tip = pts[pts.length - 1];
    const isEraser = stroke.tool === 'eraser';
    const accent = isEraser ? '#64748B' : stroke.color || '#111827';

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

  // Offscreen canvas holding the non-rigid grid background
  const gridLayer = document.createElement('canvas');
  gridLayer.width = CANVAS_WIDTH;
  gridLayer.height = CANVAS_HEIGHT;
  const gridCtx = gridLayer.getContext('2d');
  renderSoftGrid(gridCtx);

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

  function rebuildCommittedInk() {
    committedCtx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    for (let i = 0; i < currentHistory.length; i++) {
      const item = currentHistory[i];
      if (!item || item.opType) continue;
      renderStrokePath(committedCtx, item);
    }
    committedDirty = false;
  }

  function renderPlacedSymbols(targetCtx) {
    for (let i = 0; i < currentSymbols.length; i++) {
      drawSymbolOnCanvas(targetCtx, currentSymbols[i]);
    }
  }

  function renderHighlightedStrokeOutline(targetCtx) {
    if (!highlightedStrokeId) return;
    const stroke = currentHistory.find((item) => item && !item.opType && item.id === highlightedStrokeId);
    if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) return;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of stroke.points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const pad = Math.max(10, (stroke.size || 4) + 6);
    targetCtx.save();
    targetCtx.strokeStyle = '#0284C7';
    targetCtx.lineWidth = 1.8;
    targetCtx.setLineDash([6, 4]);
    targetCtx.fillStyle = 'rgba(2, 132, 199, 0.06)';
    targetCtx.beginPath();
    targetCtx.roundRect(minX - pad, minY - pad, maxX - minX + pad * 2, maxY - minY + pad * 2, 10);
    targetCtx.fill();
    targetCtx.stroke();
    targetCtx.restore();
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

    if (currentActive.size === 0) {
      ctx.drawImage(committedInk, 0, 0);
    } else if (!hasActiveEraser) {
      ctx.drawImage(committedInk, 0, 0);
      for (const stroke of currentActive.values()) {
        renderStrokePath(ctx, stroke);
      }
    } else {
      liveCtx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      liveCtx.drawImage(committedInk, 0, 0);
      for (const stroke of currentActive.values()) {
        renderStrokePath(liveCtx, stroke);
      }
      ctx.drawImage(liveInk, 0, 0);
    }

    // 3. Draw placed electronic symbols crisply on top of ink
    renderPlacedSymbols(ctx);

    // 4. Draw subtle highlight frame around a line/shape while moving via long-press
    renderHighlightedStrokeOutline(ctx);

    // 5. Draw live remote drawer cursor rings and name tags
    renderRemoteCursors(ctx, currentActive, getSelfId());
    frameDirty = false;
  }

  function setHighlightedStroke(id) {
    highlightedStrokeId = id || null;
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
      renderStrokePath(committedCtx, stroke);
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

    if (currentActive.size === 0) {
      outCtx.drawImage(committedInk, 0, 0);
    } else if (!hasActiveEraser) {
      outCtx.drawImage(committedInk, 0, 0);
      for (const stroke of currentActive.values()) {
        renderStrokePath(outCtx, stroke);
      }
    } else {
      liveCtx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      liveCtx.drawImage(committedInk, 0, 0);
      for (const stroke of currentActive.values()) {
        renderStrokePath(liveCtx, stroke);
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

  // Paint initial empty grid right away
  scheduleRender();

  return {
    setState,
    setSymbols,
    setHighlightedStroke,
    notifyActiveChanged,
    appendCommittedStroke,
    invalidateCommitted,
    clientToLogical,
    exportPng,
    destroy,
  };
}
