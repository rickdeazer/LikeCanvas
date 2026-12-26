import { CANVAS_WIDTH, CANVAS_HEIGHT } from './boardLogic.js';

function dist(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function clampPt(x, y) {
  return {
    x: Math.round(Math.max(0, Math.min(CANVAS_WIDTH, x)) * 10) / 10,
    y: Math.round(Math.max(0, Math.min(CANVAS_HEIGHT, y)) * 10) / 10,
  };
}

function pathLength(points) {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += dist(points[i - 1], points[i]);
  }
  return len;
}

function perpendicularDistance(pt, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return dist(pt, a);
  let t = ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
}

function resamplePoints(points, count = 48) {
  const total = pathLength(points);
  if (total === 0 || points.length < 2) return points.slice();
  const step = total / (count - 1);
  const out = [points[0]];
  let accum = 0;
  let i = 1;
  let prev = points[0];

  while (i < points.length && out.length < count - 1) {
    const curr = points[i];
    const segLen = dist(prev, curr);
    if (accum + segLen >= step && segLen > 0) {
      const remain = step - accum;
      const ratio = remain / segLen;
      const next = { x: prev.x + (curr.x - prev.x) * ratio, y: prev.y + (curr.y - prev.y) * ratio };
      out.push(next);
      prev = next;
      accum = 0;
    } else {
      accum += segLen;
      prev = curr;
      i++;
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

function simplifyRDP(points, epsilon) {
  if (points.length <= 2) return points.slice();
  let maxDist = 0;
  let index = 0;
  const start = points[0];
  const end = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDistance(points[i], start, end);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }

  if (maxDist > epsilon) {
    const left = simplifyRDP(points.slice(0, index + 1), epsilon);
    const right = simplifyRDP(points.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [start, end];
}

/**
 * Detect a high-probability hand-drawn circle and return smooth round circle points.
 */
export function detectCircle(points) {
  if (!Array.isArray(points) || points.length < 10) return null;
  const totalLen = pathLength(points);
  if (totalLen < 60) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const bboxW = maxX - minX;
  const bboxH = maxY - minY;
  if (bboxW < 18 || bboxH < 18) return null;
  const aspect = bboxW / bboxH;
  if (aspect < 0.62 || aspect > 1.6) return null;

  const avgDia = (bboxW + bboxH) * 0.5;
  const gap = dist(points[0], points[points.length - 1]);
  if (gap > Math.max(30, avgDia * 0.36)) return null;

  // Resample uniformly so pausing never biases the centroid
  const sample = resamplePoints(points, 48);
  let cx = 0;
  let cy = 0;
  for (const p of sample) {
    cx += p.x;
    cy += p.y;
  }
  cx /= sample.length;
  cy /= sample.length;

  let meanR = 0;
  const radii = sample.map((p) => {
    const r = Math.hypot(p.x - cx, p.y - cy);
    meanR += r;
    return r;
  });
  meanR /= sample.length;
  if (meanR < 10) return null;

  let variance = 0;
  for (const r of radii) {
    variance += (r - meanR) * (r - meanR);
  }
  const relStd = Math.sqrt(variance / radii.length) / meanR;
  if (relStd > 0.16) return null;

  // Ensure angular sweep actually travels around a full circle (not an arc/C-shape)
  let totalAngle = 0;
  let prevAngle = Math.atan2(sample[0].y - cy, sample[0].x - cx);
  for (let i = 1; i < sample.length; i++) {
    const angle = Math.atan2(sample[i].y - cy, sample[i].x - cx);
    let delta = angle - prevAngle;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    totalAngle += delta;
    prevAngle = angle;
  }
  if (Math.abs(totalAngle) < Math.PI * 1.55) return null;

  const segments = 64;
  const circlePts = [];
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    circlePts.push(clampPt(cx + Math.cos(theta) * meanR, cy + Math.sin(theta) * meanR));
  }
  return { kind: 'circle', points: circlePts, sharp: false };
}

/**
 * Detect a straight line and optionally snap near-horizontal / near-vertical lines perfectly level.
 */
export function detectStraightLine(points) {
  if (!Array.isArray(points) || points.length < 2) return null;
  const start = points[0];
  const end = points[points.length - 1];
  const chord = dist(start, end);
  if (chord < 16) return null;

  const totalLen = pathLength(points);
  if (totalLen > chord * 1.2) return null;

  let maxDev = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDistance(points[i], start, end);
    if (d > maxDev) maxDev = d;
  }
  if (maxDev / chord > 0.1) return null;

  let endX = end.x;
  let endY = end.y;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const angleDeg = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI);

  // Gently lock near-horizontal or near-vertical lines (within 9 degrees)
  if (angleDeg <= 9 || angleDeg >= 171) {
    endY = start.y;
  } else if (Math.abs(angleDeg - 90) <= 9) {
    endX = start.x;
  }

  return { kind: 'line', points: [clampPt(start.x, start.y), clampPt(endX, endY)], sharp: true };
}

/**
 * Detect high-probability orthogonal / right-angle polylines (L-bends, U-routes, Z-wires, rectangles)
 * and snap corners cleanly to crisp 90-degree angles.
 */
export function detectRightAnglePolyline(points) {
  if (!Array.isArray(points) || points.length < 5) return null;
  const totalLen = pathLength(points);
  if (totalLen < 50) return null;

  const epsilon = Math.max(8, Math.min(20, totalLen * 0.032));
  let verts = simplifyRDP(points, epsilon);
  if (verts.length < 3 || verts.length > 8) return null;

  // Drop tiny hook stubs at the very start or end
  while (verts.length > 3 && dist(verts[0], verts[1]) < 14) {
    verts = verts.slice(1);
  }
  while (verts.length > 3 && dist(verts[verts.length - 2], verts[verts.length - 1]) < 14) {
    verts = verts.slice(0, -1);
  }
  if (verts.length < 3) return null;

  const segCount = verts.length - 1;
  const orientations = [];

  for (let i = 0; i < segCount; i++) {
    const a = verts[i];
    const b = verts[i + 1];
    const len = dist(a, b);
    if (len < 16) return null;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const deg = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI);
    const offH = Math.min(deg, Math.abs(180 - deg));
    const offV = Math.abs(90 - deg);

    if (offH <= 22) {
      orientations.push('H');
    } else if (offV <= 22) {
      orientations.push('V');
    } else {
      // Segment is distinctly diagonal — do NOT force right angles!
      return null;
    }
  }

  // Require alternating H/V segments so every interior corner is genuinely intended to be ~90 degrees
  for (let i = 1; i < orientations.length; i++) {
    if (orientations[i] === orientations[i - 1]) {
      return null;
    }
  }

  // Construct exact axis-aligned corners sharing precise intersections
  const snapped = [clampPt(verts[0].x, verts[0].y)];
  for (let i = 0; i < segCount; i++) {
    const prev = snapped[i];
    const target = verts[i + 1];
    if (orientations[i] === 'H') {
      snapped.push(clampPt(target.x, prev.y));
    } else {
      snapped.push(clampPt(prev.x, target.y));
    }
  }

  // If the polyline nearly closes (e.g. a hand-drawn rectangle), close the final corner cleanly!
  if (segCount === 4 && dist(snapped[0], snapped[snapped.length - 1]) <= Math.max(36, totalLen * 0.1)) {
    const lastOrient = orientations[orientations.length - 1];
    const prevCorner = snapped[snapped.length - 2];
    if (lastOrient === 'H') {
      snapped[snapped.length - 1] = clampPt(snapped[0].x, prevCorner.y);
    } else {
      snapped[snapped.length - 1] = clampPt(prevCorner.x, snapped[0].y);
    }
    snapped.push({ ...snapped[0] });
  }

  // Deduplicate zero-length consecutive points
  const cleaned = [snapped[0]];
  for (let i = 1; i < snapped.length; i++) {
    if (dist(cleaned[cleaned.length - 1], snapped[i]) >= 1) {
      cleaned.push(snapped[i]);
    }
  }
  if (cleaned.length < 3) return null;

  return { kind: 'orthogonal', points: cleaned, sharp: true };
}

/**
 * Beautify a freehand pen stroke on pointer release.
 * Priority: Round Circle -> Straight Line -> High-Probability Right-Angle Polyline -> Original untouched.
 */
export function beautifyStrokePoints(points) {
  if (!Array.isArray(points) || points.length < 2) return null;

  const circle = detectCircle(points);
  if (circle) return circle;

  const line = detectStraightLine(points);
  if (line) return line;

  const ortho = detectRightAnglePolyline(points);
  if (ortho) return ortho;

  return null;
}

/**
 * Compute bounding box of a stroke's points array.
 */
export function getStrokeBounds(points, padding = 0) {
  if (!Array.isArray(points) || points.length === 0) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    minX: minX - padding,
    minY: minY - padding,
    maxX: maxX + padding,
    maxY: maxY + padding,
    width: maxX - minX + padding * 2,
    height: maxY - minY + padding * 2,
  };
}

/**
 * Find the topmost drawn pen stroke within `threshold` logical pixels of `point`.
 */
export function hitTestStroke(history, point, threshold = 10) {
  if (!Array.isArray(history) || !point) return null;
  for (let i = history.length - 1; i >= 0; i--) {
    const stroke = history[i];
    if (!stroke || stroke.opType || stroke.tool === 'eraser' || !Array.isArray(stroke.points) || stroke.points.length === 0) {
      continue;
    }
    const tol = threshold + (stroke.size || 4) * 0.5;
    if (stroke.points.length === 1) {
      if (dist(point, stroke.points[0]) <= tol) return stroke;
      continue;
    }
    for (let j = 1; j < stroke.points.length; j++) {
      if (perpendicularDistance(point, stroke.points[j - 1], stroke.points[j]) <= tol) {
        return stroke;
      }
    }
  }
  return null;
}

/**
 * Strict hit-test right on the painted stroke line (not clearly above or below it).
 */
export function hitTestStrokeExact(history, point, extraTolerance = 2.5) {
  return hitTestStroke(history, point, extraTolerance);
}

/**
 * Return editable control points (ends and corners) for a selected stroke.
 * For sharp lines and polylines every end and corner is editable with adjacent corners acting as fixed pivots.
 * For open curved strokes the start and end points are editable with the opposite end acting as pivot.
 */
export function getEditableVertices(stroke) {
  if (!stroke || stroke.opType || stroke.tool === 'eraser' || !Array.isArray(stroke.points)) {
    return [];
  }
  const pts = stroke.points;
  const len = pts.length;
  if (len === 0) return [];
  if (len === 1) {
    return [{ index: 0, closedPairIndex: -1, warpPivotIndex: -1, x: pts[0].x, y: pts[0].y, kind: 'end' }];
  }
  if (len === 2) {
    return [
      { index: 0, closedPairIndex: -1, warpPivotIndex: -1, x: pts[0].x, y: pts[0].y, kind: 'end' },
      { index: 1, closedPairIndex: -1, warpPivotIndex: -1, x: pts[1].x, y: pts[1].y, kind: 'end' },
    ];
  }

  const isClosed = dist(pts[0], pts[len - 1]) <= 2.5;
  if (stroke.sharp) {
    const out = [];
    const lastIdx = isClosed ? len - 2 : len - 1;
    for (let i = 0; i <= lastIdx; i++) {
      const closedPairIndex = isClosed && i === 0 ? len - 1 : -1;
      const kind = !isClosed && (i === 0 || i === len - 1) ? 'end' : 'corner';
      out.push({
        index: i,
        closedPairIndex,
        warpPivotIndex: -1,
        x: pts[i].x,
        y: pts[i].y,
        kind,
      });
    }
    return out;
  }

  // Non-sharp closed loop (e.g. smooth circle): don't expose tearing corner handles
  if (isClosed) {
    return [];
  }

  // Non-sharp open freehand curve: allow stretching either end while opposite end stays pinned
  return [
    { index: 0, closedPairIndex: -1, warpPivotIndex: len - 1, x: pts[0].x, y: pts[0].y, kind: 'end' },
    { index: len - 1, closedPairIndex: -1, warpPivotIndex: 0, x: pts[len - 1].x, y: pts[len - 1].y, kind: 'end' },
  ];
}

/**
 * Hit-test editable vertex handles of a selected stroke.
 * Returns the closest handle within `hitRadius` logical pixels, or null.
 */
export function hitTestStrokeHandle(stroke, point, hitRadius = 12) {
  if (!stroke || !point) return null;
  const vertices = getEditableVertices(stroke);
  let best = null;
  let bestDist = hitRadius;
  for (let i = 0; i < vertices.length; i++) {
    const v = vertices[i];
    const d = dist(point, v);
    if (d <= bestDist) {
      bestDist = d;
      best = v;
    }
  }
  return best;
}

/**
 * Move one editable vertex (end or corner) to `newPoint` while leaving adjacent corners/pivots fixed.
 * For open non-sharp curves (`warpPivotIndex >= 0`), linearly interpolates displacement so the pivot stays pinned.
 */
export function applyVertexDrag(beforePoints, vertex, newPoint) {
  if (!Array.isArray(beforePoints) || beforePoints.length === 0 || !vertex || !newPoint) {
    return Array.isArray(beforePoints) ? beforePoints.map((p) => ({ ...p })) : [];
  }
  const target = clampPt(newPoint.x, newPoint.y);
  const out = beforePoints.map((p) => ({ x: p.x, y: p.y }));

  if (vertex.warpPivotIndex >= 0 && beforePoints.length > 2) {
    const pivotIdx = vertex.warpPivotIndex;
    const origEnd = beforePoints[vertex.index];
    const dx = target.x - origEnd.x;
    const dy = target.y - origEnd.y;
    const span = Math.abs(vertex.index - pivotIdx) || 1;
    for (let i = 0; i < out.length; i++) {
      const weight = 1 - Math.abs(i - vertex.index) / span;
      out[i] = clampPt(beforePoints[i].x + dx * weight, beforePoints[i].y + dy * weight);
    }
    return out;
  }

  out[vertex.index] = target;
  if (vertex.closedPairIndex >= 0 && vertex.closedPairIndex < out.length) {
    out[vertex.closedPairIndex] = { ...target };
  }
  return out;
}

/**
 * Convert any stroke into a crisp straight line strictly from its first point to its last point.
 */
export function straightenStrokeEndToEnd(points) {
  if (!Array.isArray(points) || points.length < 2) return null;
  const start = clampPt(points[0].x, points[0].y);
  const end = clampPt(points[points.length - 1].x, points[points.length - 1].y);
  if (dist(start, end) < 0.5) return null;
  return { points: [start, end], sharp: true };
}

/**
 * Convert any stroke into a crisp 90-degree right-angled path.
 * Uses detected orthogonal corners if present; otherwise picks the closest L-bend corner connecting start to end.
 */
export function makeStrokeRightAngled(points) {
  if (!Array.isArray(points) || points.length < 2) return null;
  const detected = detectRightAnglePolyline(points);
  if (detected) {
    return { points: detected.points, sharp: true };
  }

  const start = clampPt(points[0].x, points[0].y);
  const end = clampPt(points[points.length - 1].x, points[points.length - 1].y);
  if (Math.abs(end.x - start.x) < 4 || Math.abs(end.y - start.y) < 4) {
    if (dist(start, end) < 0.5) return null;
    return { points: [start, end], sharp: true };
  }

  const cornerHFirst = clampPt(end.x, start.y);
  const cornerVFirst = clampPt(start.x, end.y);

  let errH = 0;
  let errV = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    errH += Math.min(perpendicularDistance(p, start, cornerHFirst), perpendicularDistance(p, cornerHFirst, end));
    errV += Math.min(perpendicularDistance(p, start, cornerVFirst), perpendicularDistance(p, cornerVFirst, end));
  }

  const bestCorner = errH <= errV ? cornerHFirst : cornerVFirst;
  return { points: [start, bestCorner, end], sharp: true };
}


