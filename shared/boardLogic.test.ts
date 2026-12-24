import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  normalizeName,
  clampPoint,
  validateStrokeStart,
  createBoardState,
  startStroke,
  appendPoints,
  endStroke,
  undoAction,
  redoAction,
  formatDrawingBanner,
  cancelActiveStrokesByAuthor,
  clampZoom,
  zoomToPercent,
  percentToZoom,
  formatScreenshotFilename,
} from './boardLogic.js';

test('normalizeName trims whitespace and rejects empty strings', () => {
  assert.deepEqual(normalizeName(''), { ok: false, error: 'Please enter your name.' });
  assert.deepEqual(normalizeName('   '), { ok: false, error: 'Please enter your name.' });
  assert.deepEqual(normalizeName('  Alice   Smith  '), { ok: true, name: 'Alice Smith' });
  const long = normalizeName('A'.repeat(40));
  assert.equal(long.ok, true);
  if (long.ok) assert.equal(long.name?.length, 24);
});

test('clampPoint keeps coordinates strictly within shared canvas bounds', () => {
  assert.deepEqual(clampPoint({ x: -12, y: 900.44 }), { x: 0, y: CANVAS_HEIGHT });
  assert.deepEqual(clampPoint({ x: 1500, y: -5 }), { x: CANVAS_WIDTH, y: 0 });
  assert.deepEqual(clampPoint({ x: 123.456, y: 456.789 }), { x: 123.5, y: 456.8 });
  assert.equal(clampPoint({ x: NaN, y: 10 }), null);
});

test('shared board supports idempotent startStroke, live point append, and global undo/redo', () => {
  const board = createBoardState();

  const s1 = validateStrokeStart(
    { id: 's1', tool: 'pen', penId: 'pen', color: '#DC2626', point: { x: 100, y: 100 } },
    'Alice',
    'u1'
  );
  assert.ok(s1);

  assert.equal(startStroke(board, s1).added, true);
  // Duplicate id should be ignored idempotently
  assert.equal(startStroke(board, s1).added, false);

  const accepted = appendPoints(board, 's1', [
    { x: 100.1, y: 100.1 }, // too close, deduplicated
    { x: 110, y: 120 },
    { x: 130, y: 140 },
  ]);
  assert.equal(accepted.length, 2);

  const committed = endStroke(board, 's1');
  assert.ok(committed);
  assert.equal(board.history.length, 1);
  assert.equal(board.activeStrokes.size, 0);

  // Double endStroke is idempotent no-op
  assert.equal(endStroke(board, 's1'), null);

  // Second user draws
  const s2 = validateStrokeStart(
    { id: 's2', tool: 'eraser', point: { x: 110, y: 120 } },
    'Bob',
    'u2'
  );
  assert.ok(s2);
  startStroke(board, s2);
  endStroke(board, 's2');
  assert.equal(board.history.length, 2);

  // Undo pops Bob's stroke first (shared equal stack)
  const undone1 = undoAction(board);
  assert.equal(undone1.id, 's2');
  assert.equal(board.history.length, 1);
  assert.equal(board.redoStack.length, 1);

  // Undo again pops Alice's stroke
  const undone2 = undoAction(board);
  assert.equal(undone2.id, 's1');
  assert.equal(board.history.length, 0);

  // Redo restores Alice's stroke
  const redone = redoAction(board);
  assert.equal(redone.id, 's1');
  assert.equal(board.history.length, 1);

  // Starting and committing a new stroke clears redo stack
  const s3 = validateStrokeStart(
    { id: 's3', tool: 'pen', penId: 'marker', color: '#2563EB', point: { x: 50, y: 50 } },
    'Alice',
    'u1'
  );
  startStroke(board, s3);
  endStroke(board, 's3');
  assert.equal(board.redoStack.length, 0);
});

test('formatDrawingBanner prioritizes remote drawers and describes erasing clearly', () => {
  assert.equal(formatDrawingBanner([], 'u1'), null);

  const selfOnly = formatDrawingBanner(
    [{ authorId: 'u1', authorName: 'Alice', tool: 'pen', color: '#DC2626' }],
    'u1'
  );
  assert.equal(selfOnly?.text, 'You are drawing');

  const remoteOne = formatDrawingBanner(
    [
      { authorId: 'u1', authorName: 'Alice', tool: 'pen', color: '#DC2626' },
      { authorId: 'u2', authorName: 'Bob', tool: 'eraser', color: '#FFFFFF' },
    ],
    'u1'
  );
  assert.equal(remoteOne?.text, 'Bob is erasing');

  const remoteTwo = formatDrawingBanner(
    [
      { authorId: 'u2', authorName: 'Bob', tool: 'pen', color: '#2563EB' },
      { authorId: 'u3', authorName: 'Maya', tool: 'pen', color: '#DC2626' },
    ],
    'u1'
  );
  assert.equal(remoteTwo?.text, 'Bob & Maya are drawing');
});

test('cancelActiveStrokesByAuthor commits dangling stroke on disconnect', () => {
  const board = createBoardState();
  const s1 = validateStrokeStart(
    { id: 's-disc', tool: 'pen', penId: 'fine', color: '#111827', point: { x: 20, y: 20 } },
    'Sam',
    'u9'
  );
  startStroke(board, s1);
  appendPoints(board, 's-disc', [{ x: 40, y: 50 }]);
  const committed = cancelActiveStrokesByAuthor(board, 'u9');
  assert.equal(committed.length, 1);
  assert.equal(board.activeStrokes.size, 0);
  assert.equal(board.history.length, 1);
});

test('zoom helpers clamp cleanly and map between slider percent and scale factor', () => {
  assert.equal(clampZoom(0.2), 1);
  assert.equal(clampZoom(4.5), 3);
  assert.equal(clampZoom(1.746), 1.75);
  assert.equal(clampZoom(NaN), 1);
  assert.equal(zoomToPercent(2.25), 225);
  assert.equal(percentToZoom(150), 1.5);
  assert.equal(percentToZoom(500), 3);
  assert.equal(
    formatScreenshotFilename(new Date(2026, 11, 24, 9, 5)),
    'likecanvas-2026-12-24-0905.png'
  );
});
