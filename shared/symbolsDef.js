/**
 * Exact vector definitions for the user's custom electronic component symbols.
 * Default stroke/fill color is cyan+blue (#0284C7).
 */
export const DEFAULT_SYMBOL_COLOR = '#0284C7';

export const SYMBOL_COLOR_CHOICES = [
  { id: 'cyan-blue', label: 'Cyan blue', hex: '#0284C7' },
  { id: 'black', label: 'Black', hex: '#111827' },
  { id: 'red', label: 'Red', hex: '#DC2626' },
  { id: 'blue', label: 'Blue', hex: '#2563EB' },
  { id: 'green', label: 'Green', hex: '#16A34A' },
  { id: 'orange', label: 'Orange', hex: '#EA580C' },
];

export const ALLOWED_SYMBOL_COLORS = new Set(SYMBOL_COLOR_CHOICES.map((c) => c.hex.toUpperCase()));

/**
 * Each symbol uses normalized viewBox coordinates (vw x vh) and clean vector primitives
 * so both the SVG panel previews and the Canvas 2D renderer/PNG export match 100%.
 */
export const CUSTOM_SYMBOLS = [
  {
    id: 'relay',
    label: 'Relay',
    vw: 100,
    vh: 140,
    defaultW: 90,
    defaultH: 126,
    primitives: [
      { kind: 'polyline', pts: [[14, 8], [14, 60], [86, 60], [86, 8]] },
      { kind: 'line', x1: 50, y1: 60, x2: 50, y2: 98 },
      { kind: 'line', x1: 14, y1: 98, x2: 86, y2: 98 },
      { kind: 'line', x1: 14, y1: 114, x2: 86, y2: 114 },
      { kind: 'line', x1: 14, y1: 130, x2: 86, y2: 130 },
      { kind: 'cubic', x0: 50, y0: 114, cx1: 50, cy1: 123, cx2: 60, cy2: 121, x1: 60, y1: 130 },
    ],
  },
  {
    id: 'battery',
    label: 'Battery',
    vw: 120,
    vh: 90,
    defaultW: 120,
    defaultH: 90,
    primitives: [
      { kind: 'line', x1: 4, y1: 45, x2: 40, y2: 45 },
      { kind: 'line', x1: 40, y1: 12, x2: 40, y2: 78 },
      { kind: 'line', x1: 53, y1: 28, x2: 53, y2: 62 },
      { kind: 'line', x1: 66, y1: 12, x2: 66, y2: 78 },
      { kind: 'line', x1: 79, y1: 28, x2: 79, y2: 62 },
      { kind: 'line', x1: 79, y1: 45, x2: 116, y2: 45 },
    ],
  },
  {
    id: 'resistor',
    label: 'Resistor',
    vw: 120,
    vh: 60,
    defaultW: 120,
    defaultH: 60,
    primitives: [
      { kind: 'line', x1: 4, y1: 30, x2: 30, y2: 30 },
      { kind: 'rect', x: 30, y: 18, w: 60, h: 24 },
      { kind: 'line', x1: 90, y1: 30, x2: 116, y2: 30 },
    ],
  },
  {
    id: 'diode',
    label: 'Diode',
    vw: 110,
    vh: 64,
    defaultW: 110,
    defaultH: 64,
    primitives: [
      { kind: 'line', x1: 4, y1: 32, x2: 44, y2: 32 },
      { kind: 'polygon', pts: [[44, 16], [66, 32], [44, 48]] },
      { kind: 'line', x1: 66, y1: 16, x2: 66, y2: 48 },
      { kind: 'line', x1: 66, y1: 32, x2: 106, y2: 32 },
    ],
  },
  {
    id: 'capacitor',
    label: 'Capacitor',
    vw: 120,
    vh: 80,
    defaultW: 120,
    defaultH: 80,
    primitives: [
      { kind: 'line', x1: 4, y1: 40, x2: 48, y2: 40 },
      { kind: 'line', x1: 48, y1: 12, x2: 48, y2: 68 },
      { kind: 'line', x1: 72, y1: 12, x2: 72, y2: 68 },
      { kind: 'line', x1: 72, y1: 40, x2: 116, y2: 40 },
    ],
  },
  {
    id: 'button',
    label: 'Button',
    vw: 120,
    vh: 80,
    defaultW: 120,
    defaultH: 80,
    primitives: [
      { kind: 'line', x1: 4, y1: 40, x2: 38, y2: 40 },
      { kind: 'rect', x: 38, y: 18, w: 44, h: 44 },
      { kind: 'line', x1: 38, y1: 51, x2: 71, y2: 18 },
      { kind: 'line', x1: 49, y1: 62, x2: 82, y2: 29 },
      { kind: 'line', x1: 82, y1: 40, x2: 116, y2: 40 },
    ],
  },
  {
    id: 'switch',
    label: 'Switch',
    vw: 130,
    vh: 64,
    defaultW: 130,
    defaultH: 64,
    primitives: [
      { kind: 'line', x1: 4, y1: 46, x2: 46, y2: 46 },
      { kind: 'line', x1: 46, y1: 46, x2: 78, y2: 18 },
      { kind: 'line', x1: 84, y1: 46, x2: 126, y2: 46 },
    ],
  },
  {
    id: 'bulb',
    label: 'Bulb',
    vw: 140,
    vh: 90,
    defaultW: 140,
    defaultH: 90,
    primitives: [
      { kind: 'circle', cx: 70, cy: 45, r: 32, fill: false },
      { kind: 'line', x1: 4, y1: 45, x2: 63.5, y2: 45 },
      { kind: 'line', x1: 76.5, y1: 45, x2: 136, y2: 45 },
      { kind: 'arcTop', cx: 70, cy: 45, r: 11 },
      { kind: 'arcTop', cx: 70, cy: 45, r: 6.5 },
    ],
  },
  {
    id: 'connected',
    label: 'Connected',
    vw: 120,
    vh: 50,
    defaultW: 120,
    defaultH: 50,
    hasMovableMarker: true,
    markerMin: 0.12,
    markerMax: 0.88,
    markerLabel: 'dot',
    primitives: [
      { kind: 'line', x1: 4, y1: 25, x2: 116, y2: 25 },
      { kind: 'circle', cx: 60, cy: 25, r: 5.5, fill: true },
    ],
  },
  {
    id: 'bridge',
    label: 'Jump over',
    vw: 120,
    vh: 56,
    defaultW: 120,
    defaultH: 56,
    hasMovableMarker: true,
    markerMin: 0.18,
    markerMax: 0.82,
    markerLabel: 'bump',
    primitives: [
      { kind: 'line', x1: 4, y1: 34, x2: 48, y2: 34 },
      { kind: 'arcTop', cx: 60, cy: 34, r: 12 },
      { kind: 'line', x1: 72, y1: 34, x2: 116, y2: 34 },
    ],
  },
  {
    id: 'cross',
    label: 'Cross',
    vw: 90,
    vh: 90,
    defaultW: 86,
    defaultH: 86,
    primitives: [
      { kind: 'line', x1: 45, y1: 6, x2: 45, y2: 84 },
      { kind: 'line', x1: 6, y1: 45, x2: 84, y2: 45 },
    ],
  },
];

export const SYMBOL_MAP = new Map(CUSTOM_SYMBOLS.map((s) => [s.id, s]));

/**
 * Normalize a symbol rotation angle to a clean multiple of 90 degrees (0, 90, 180, or 270).
 */
export function normalizeSymbolRotation(rawRotation) {
  if (typeof rawRotation !== 'number' || !Number.isFinite(rawRotation)) return 0;
  const snapped = Math.round(rawRotation / 90) * 90;
  return ((snapped % 360) + 360) % 360;
}

/**
 * Clamp a normalized marker offset (0..1) along the horizontal wire for movable-marker symbols.
 */
export function clampMarkerOffset(def, rawOffset) {
  const min = typeof def?.markerMin === 'number' ? def.markerMin : 0.12;
  const max = typeof def?.markerMax === 'number' ? def.markerMax : 0.88;
  const val = typeof rawOffset === 'number' && Number.isFinite(rawOffset) ? rawOffset : 0.5;
  return Math.round(Math.max(min, Math.min(max, val)) * 1000) / 1000;
}

/**
 * Compute the marker geometry in normalized symbol viewBox coordinates for Connected/Jump over.
 */
export function getSymbolMarkerGeometry(def, rawOffset = 0.5) {
  if (!def || !def.hasMovableMarker) return null;
  const offset = clampMarkerOffset(def, rawOffset);
  const wireStart = 4;
  const wireEnd = def.vw - 4;
  const markerX = wireStart + (wireEnd - wireStart) * offset;

  if (def.id === 'connected') {
    return {
      offset,
      wireStart,
      wireEnd,
      wireY: 25,
      markerX,
      markerY: 25,
      handleX: markerX,
      handleY: 25,
      r: 5.5,
    };
  }
  if (def.id === 'bridge') {
    const r = 12;
    return {
      offset,
      wireStart,
      wireEnd,
      wireY: 34,
      markerX,
      markerY: 34,
      handleX: markerX,
      handleY: 34 - r,
      r,
    };
  }
  return null;
}

/**
 * Return the effective drawing primitives for a symbol (applying movable markerOffset if applicable).
 */
export function getSymbolPrimitives(def, markerOffset = 0.5) {
  const geo = getSymbolMarkerGeometry(def, markerOffset);
  if (!geo) return def.primitives;

  if (def.id === 'connected') {
    return [
      { kind: 'line', x1: geo.wireStart, y1: geo.wireY, x2: geo.wireEnd, y2: geo.wireY },
      { kind: 'circle', cx: geo.markerX, cy: geo.markerY, r: geo.r, fill: true },
    ];
  }
  if (def.id === 'bridge') {
    return [
      { kind: 'line', x1: geo.wireStart, y1: geo.wireY, x2: Math.max(geo.wireStart, geo.markerX - geo.r), y2: geo.wireY },
      { kind: 'arcTop', cx: geo.markerX, cy: geo.markerY, r: geo.r },
      { kind: 'line', x1: Math.min(geo.wireEnd, geo.markerX + geo.r), y1: geo.wireY, x2: geo.wireEnd, y2: geo.wireY },
    ];
  }
  return def.primitives;
}

/**
 * Render a symbol definition as a crisp inline SVG markup string.
 */
export function renderSymbolSvg(def, color = DEFAULT_SYMBOL_COLOR, strokeWidth = 2.4, markerOffset = 0.5) {
  const primitives = getSymbolPrimitives(def, markerOffset);
  const parts = primitives.map((p) => {
    switch (p.kind) {
      case 'line':
        return `<line x1="${p.x1}" y1="${p.y1}" x2="${p.x2}" y2="${p.y2}" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" />`;
      case 'polyline': {
        const pts = p.pts.map(([x, y]) => `${x},${y}`).join(' ');
        return `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" />`;
      }
      case 'polygon': {
        const pts = p.pts.map(([x, y]) => `${x},${y}`).join(' ');
        return `<polygon points="${pts}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linejoin="round" />`;
      }
      case 'rect':
        return `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linejoin="miter" />`;
      case 'circle':
        return p.fill
          ? `<circle cx="${p.cx}" cy="${p.cy}" r="${p.r}" fill="${color}" />`
          : `<circle cx="${p.cx}" cy="${p.cy}" r="${p.r}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" />`;
      case 'arcTop':
        return `<path d="M ${p.cx - p.r} ${p.cy} A ${p.r} ${p.r} 0 0 1 ${p.cx + p.r} ${p.cy}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" />`;
      case 'cubic':
        return `<path d="M ${p.x0} ${p.y0} C ${p.cx1} ${p.cy1}, ${p.cx2} ${p.cy2}, ${p.x1} ${p.y1}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" />`;
      default:
        return '';
    }
  });

  return `<svg viewBox="0 0 ${def.vw} ${def.vh}" class="w-full h-full pointer-events-none" aria-hidden="true">${parts.join('')}</svg>`;
}

/**
 * Draw a placed symbol onto a Canvas 2D context scaled cleanly to its width/height box.
 */
export function drawSymbolOnCanvas(ctx, placed) {
  const def = SYMBOL_MAP.get(placed.symbolId);
  if (!def) return;

  const color = placed.color || DEFAULT_SYMBOL_COLOR;
  const rotation = normalizeSymbolRotation(placed.rotation);
  const quarterTurn = rotation === 90 || rotation === 270;
  const drawW = quarterTurn ? placed.height : placed.width;
  const drawH = quarterTurn ? placed.width : placed.height;
  const scaleX = drawW / def.vw;
  const scaleY = drawH / def.vh;
  // Keep stroke thickness crisp and balanced when resizing symbols
  const avgScale = (scaleX + scaleY) * 0.5;
  const strokeW = Math.max(1.8, Math.min(4.5, 2.2 * Math.sqrt(Math.max(0.3, avgScale))));
  const primitives = getSymbolPrimitives(def, placed.markerOffset);

  ctx.save();
  ctx.translate(placed.x, placed.y);
  if (rotation !== 0) {
    ctx.rotate((rotation * Math.PI) / 180);
  }
  ctx.translate(-drawW / 2, -drawH / 2);
  ctx.scale(scaleX, scaleY);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = strokeW / Math.max(0.25, avgScale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const p of primitives) {
    switch (p.kind) {
      case 'line':
        ctx.beginPath();
        ctx.moveTo(p.x1, p.y1);
        ctx.lineTo(p.x2, p.y2);
        ctx.stroke();
        break;
      case 'polyline':
        if (p.pts.length > 0) {
          ctx.beginPath();
          ctx.moveTo(p.pts[0][0], p.pts[0][1]);
          for (let i = 1; i < p.pts.length; i++) {
            ctx.lineTo(p.pts[i][0], p.pts[i][1]);
          }
          ctx.stroke();
        }
        break;
      case 'polygon':
        if (p.pts.length > 0) {
          ctx.beginPath();
          ctx.moveTo(p.pts[0][0], p.pts[0][1]);
          for (let i = 1; i < p.pts.length; i++) {
            ctx.lineTo(p.pts[i][0], p.pts[i][1]);
          }
          ctx.closePath();
          ctx.stroke();
        }
        break;
      case 'rect':
        ctx.strokeRect(p.x, p.y, p.w, p.h);
        break;
      case 'circle':
        ctx.beginPath();
        ctx.arc(p.cx, p.cy, p.r, 0, Math.PI * 2);
        if (p.fill) ctx.fill();
        else ctx.stroke();
        break;
      case 'arcTop':
        ctx.beginPath();
        ctx.arc(p.cx, p.cy, p.r, Math.PI, 0, false);
        ctx.stroke();
        break;
      case 'cubic':
        ctx.beginPath();
        ctx.moveTo(p.x0, p.y0);
        ctx.bezierCurveTo(p.cx1, p.cy1, p.cx2, p.cy2, p.x1, p.y1);
        ctx.stroke();
        break;
      default:
        break;
    }
  }
  ctx.restore();
}
