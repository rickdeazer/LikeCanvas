import test from 'node:test';
import assert from 'node:assert/strict';
import {
  beautifyStrokePoints,
  detectCircle,
  detectStraightLine,
  detectRightAnglePolyline,
  hitTestStroke,
} from './shapeSnap.js';

test('detectStraightLine straightens wobbly near-horizontal line perfectly level', () => {
  const pts = [
    { x: 100, y: 200 },
    { x: 160, y: 205 },
    { x: 220, y: 196 },
    { x: 280, y: 204 },
    { x: 340, y: 208 },
  ];
  const res = detectStraightLine(pts);
  assert.ok(res);
  assert.equal(res.kind, 'line');
  assert.equal(res.points.length, 2);
  assert.equal(res.points[0].y, res.points[1].y);
});

test('detectRightAnglePolyline snaps L-bend to exact 90 degree corner and rejects diagonals', () => {
  // Slightly wobbly L-shape going right then down
  const lShape = [
    { x: 100, y: 100 },
    { x: 180, y: 104 },
    { x: 260, y: 98 },
    { x: 265, y: 150 },
    { x: 262, y: 220 },
    { x: 268, y: 280 },
  ];
  const snapped = detectRightAnglePolyline(lShape);
  assert.ok(snapped);
  assert.equal(snapped.kind, 'orthogonal');
  assert.equal(snapped.sharp, true);
  assert.equal(snapped.points.length, 3);
  // First segment perfectly horizontal, second perfectly vertical
  assert.equal(snapped.points[0].y, snapped.points[1].y);
  assert.equal(snapped.points[1].x, snapped.points[2].x);

  // Acute diagonal triangle-like V should NOT snap to right angle
  const vShape = [
    { x: 100, y: 100 },
    { x: 150, y: 200 },
    { x: 200, y: 300 },
    { x: 250, y: 200 },
    { x: 300, y: 100 },
  ];
  assert.equal(detectRightAnglePolyline(vShape), null);
});

test('detectCircle converts wobbly hand-drawn circle into a smooth round circle', () => {
  const pts = [];
  const cx = 400;
  const cy = 300;
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const wobble = 60 + Math.sin(i * 3) * 4;
    pts.push({ x: cx + Math.cos(a) * wobble, y: cy + Math.sin(a) * wobble });
  }
  const circle = detectCircle(pts);
  assert.ok(circle);
  assert.equal(circle.kind, 'circle');
  assert.ok(circle.points.length >= 60);
  // Every point should lie roughly equal distance from center (~60px)
  const firstR = Math.hypot(circle.points[0].x - cx, circle.points[0].y - cy);
  const midR = Math.hypot(circle.points[16].x - cx, circle.points[16].y - cy);
  assert.ok(Math.abs(firstR - midR) < 2);
});

test('beautifyStrokePoints leaves organic curvy scribble untouched', () => {
  const wave = [];
  for (let i = 0; i < 20; i++) {
    wave.push({ x: 100 + i * 20, y: 300 + Math.sin(i * 0.9) * 80 });
  }
  assert.equal(beautifyStrokePoints(wave), null);
});

test('hitTestStroke finds topmost drawn pen line accurately and skips eraser', () => {
  const history = [
    { id: 's1', tool: 'pen', size: 4, points: [{ x: 100, y: 100 }, { x: 300, y: 100 }] },
    { id: 's2', tool: 'eraser', size: 28, points: [{ x: 200, y: 100 }, { x: 210, y: 100 }] },
    { id: 's3', tool: 'pen', size: 6, points: [{ x: 200, y: 80 }, { x: 200, y: 200 }] },
  ];
  assert.equal(hitTestStroke(history, { x: 202, y: 100 })?.id, 's3');
  assert.equal(hitTestStroke(history, { x: 130, y: 104 })?.id, 's1');
  assert.equal(hitTestStroke(history, { x: 500, y: 500 }), null);
});
