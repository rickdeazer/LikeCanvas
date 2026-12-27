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
  updateStrokeStyle,
  deleteStroke,
  undoAction,
  redoAction,
  formatDrawingBanner,
  cancelActiveStrokesByAuthor,
  clampZoom,
  zoomToPercent,
  percentToZoom,
  computeJoystickVector,
  formatScreenshotFilename,
  USERNAME_TTL_MS,
  serializeSavedUser,
  parseSavedUser,
  normalizeRoomCode,
  generateRoomCode,
  validateSymbolPayload,
  addSymbol,
  updateSymbol,
  deleteSymbol,
  hitTestSymbol,
  clearBoard,
  hasBoardContent,
  ARROW_TAP_STEP,
  computeArrowDirection,
  stepPointByArrow,
  shiftPointsByDelta,
  nudgeSymbolPosition,
} from './boardLogic.js';
import { SYMBOL_MAP, getSymbolPrimitives, getSymbolMarkerGeometry, normalizeSymbolRotation } from './symbolsDef.js';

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

test('saved username persists for 24 hours and expires cleanly thereafter', () => {
  const baseTime = 1_700_000_000_000;
  const serialized = serializeSavedUser('  Maya  ', baseTime);
  assert.ok(serialized);
  assert.equal(parseSavedUser(serialized, baseTime + 1000), 'Maya');
  assert.equal(parseSavedUser(serialized, baseTime + USERNAME_TTL_MS - 1), 'Maya');
  assert.equal(parseSavedUser(serialized, baseTime + USERNAME_TTL_MS), null);
  assert.equal(parseSavedUser(serialized, baseTime - 1000), null);
  assert.equal(parseSavedUser('not-json', baseTime), null);
  assert.equal(parseSavedUser(null, baseTime), null);
  assert.equal(serializeSavedUser('   ', baseTime), null);
});

test('placed symbols default to cyan+blue, hit-test cleanly, and participate in shared undo/redo', () => {
  const board = createBoardState();
  const sym = validateSymbolPayload(
    { id: 'sym-1', symbolId: 'relay', x: 300, y: 250 },
    'Maya',
    'u1'
  );
  assert.ok(sym);
  assert.equal(sym.color, '#0284C7');
  assert.equal(addSymbol(board, sym, true), true);
  assert.equal(addSymbol(board, sym, true), false); // idempotent
  assert.equal(board.symbols.length, 1);

  const hit = hitTestSymbol(board.symbols, { x: 300, y: 250 });
  assert.equal(hit?.id, 'sym-1');
  assert.equal(hitTestSymbol(board.symbols, { x: 900, y: 700 }), null);

  const beforeMove = { ...sym };
  const moved = updateSymbol(board, 'sym-1', { x: 500, y: 400, width: 140, color: '#DC2626' }, true, beforeMove);
  assert.ok(moved);
  assert.equal(moved.x, 500);
  assert.equal(moved.width, 140);
  assert.equal(moved.color, '#DC2626');

  // Undo reverts move/resize/recolor back to cyan+blue original
  undoAction(board);
  assert.equal(board.symbols[0].x, 300);
  assert.equal(board.symbols[0].color, '#0284C7');

  // Redo reapplies update
  redoAction(board);
  assert.equal(board.symbols[0].x, 500);
  assert.equal(board.symbols[0].color, '#DC2626');

  // Delete + undo restores symbol
  deleteSymbol(board, 'sym-1', true);
  assert.equal(board.symbols.length, 0);
  undoAction(board);
  assert.equal(board.symbols.length, 1);
});

test('computeJoystickVector applies dead zone, clamps to rim, and normalizes diagonals', () => {
  assert.deepEqual(computeJoystickVector(1, 1, 26, 3), { knobX: 0, knobY: 0, nx: 0, ny: 0 });
  const right = computeJoystickVector(100, 0, 26, 3);
  assert.equal(right.knobX, 26);
  assert.equal(right.knobY, 0);
  assert.equal(right.nx, 1);
  assert.equal(right.ny, 0);

  const diag = computeJoystickVector(40, 40, 26, 3);
  assert.ok(Math.abs(Math.hypot(diag.knobX, diag.knobY) - 26) < 0.2);
  assert.ok(diag.nx > 0.65 && diag.ny > 0.65);
  assert.ok(Math.abs(Math.hypot(diag.nx, diag.ny) - 1) < 0.01);
});

test('updateStrokeStyle and deleteStroke participate in shared undo/redo', () => {
  const board = createBoardState();
  startStroke(board, {
    id: 'st-1',
    tool: 'pen',
    color: '#111827',
    size: 6,
    points: [{ x: 100, y: 100 }, { x: 200, y: 120 }, { x: 300, y: 300 }],
  });
  endStroke(board, 'st-1');

  const updated = updateStrokeStyle(
    board,
    'st-1',
    { color: '#DC2626', points: [{ x: 100, y: 100 }, { x: 300, y: 300 }], sharp: true },
    true
  );
  assert.ok(updated);
  assert.equal(updated.color, '#DC2626');
  assert.equal(updated.sharp, true);
  assert.equal(updated.points.length, 2);

  undoAction(board);
  assert.equal(board.history[0].color, '#111827');
  assert.equal(board.history[0].points.length, 3);

  redoAction(board);
  assert.equal(board.history[0].color, '#DC2626');
  assert.equal(board.history[0].points.length, 2);

  const removed = deleteStroke(board, 'st-1', true);
  assert.ok(removed);
  assert.equal(board.history.filter((i) => !i.opType).length, 0);

  undoAction(board);
  assert.equal(board.history.filter((i) => !i.opType).length, 1);
  assert.equal(board.history[0].id, 'st-1');

  redoAction(board);
  assert.equal(board.history.filter((i) => !i.opType).length, 0);
});

test('clearBoard wipes strokes and symbols and undo/redo restores everything cleanly', () => {
  const board = createBoardState();
  assert.equal(hasBoardContent(board), false);
  assert.equal(clearBoard(board, true), null);

  startStroke(board, {
    id: 'st-clear-1',
    tool: 'pen',
    color: '#2563EB',
    size: 4,
    points: [{ x: 10, y: 20 }, { x: 150, y: 80 }],
  });
  endStroke(board, 'st-clear-1');
  const sym = validateSymbolPayload({ id: 'sym-clear-1', symbolId: 'connected', x: 400, y: 300 }, 'Maya', 'u1');
  addSymbol(board, sym, true);
  assert.equal(hasBoardContent(board), true);

  const cleared = clearBoard(board, true);
  assert.ok(cleared);
  assert.equal(cleared.opType, 'board:clear');
  assert.equal(board.symbols.length, 0);
  assert.equal(board.history.filter((i) => !i.opType).length, 0);
  assert.equal(hasBoardContent(board), false);

  // Undo restores both stroke and symbol intact
  undoAction(board);
  assert.equal(board.symbols.length, 1);
  assert.equal(board.symbols[0].id, 'sym-clear-1');
  assert.equal(board.history.filter((i) => !i.opType).length, 1);
  assert.equal(hasBoardContent(board), true);

  // Redo clears again
  redoAction(board);
  assert.equal(board.symbols.length, 0);
  assert.equal(board.history.filter((i) => !i.opType).length, 0);
  assert.equal(hasBoardContent(board), false);
});

test('connected and jump over symbols have horizontal wires only with movable markerOffset', () => {
  const connected = SYMBOL_MAP.get('connected');
  const bridge = SYMBOL_MAP.get('bridge');
  assert.ok(connected && bridge);

  const connLines = getSymbolPrimitives(connected, 0.5).filter((p: any) => p.kind === 'line');
  assert.equal(connLines.length, 1);
  assert.equal(connLines[0].y1, connLines[0].y2);

  const bridgeLines = getSymbolPrimitives(bridge, 0.5).filter((p: any) => p.kind === 'line');
  assert.equal(bridgeLines.length, 2);
  assert.ok(bridgeLines.every((l: any) => l.y1 === l.y2));

  const leftGeo = getSymbolMarkerGeometry(bridge, 0.01);
  const rightGeo = getSymbolMarkerGeometry(bridge, 0.99);
  assert.ok(leftGeo && rightGeo && leftGeo.markerX < rightGeo.markerX);

  const board = createBoardState();
  const sym = validateSymbolPayload({ id: 'sym-mv', symbolId: 'bridge', x: 500, y: 300 }, 'Sam', 'u2');
  assert.equal(sym.markerOffset, 0.5);
  addSymbol(board, sym, true);

  const before = { ...sym };
  const slid = updateSymbol(board, 'sym-mv', { markerOffset: 0.78 }, true, before);
  assert.equal(slid.markerOffset, 0.78);
  assert.equal(slid.x, 500);

  undoAction(board);
  assert.equal(board.symbols[0].markerOffset, 0.5);
  redoAction(board);
  assert.equal(board.symbols[0].markerOffset, 0.78);
});

test('symbol rotation snaps to 90-degree increments and participates in shared undo/redo', () => {
  assert.equal(normalizeSymbolRotation(undefined), 0);
  assert.equal(normalizeSymbolRotation(90), 90);
  assert.equal(normalizeSymbolRotation(360), 0);
  assert.equal(normalizeSymbolRotation(-90), 270);
  assert.equal(normalizeSymbolRotation(182), 180);

  const board = createBoardState();
  const sym = validateSymbolPayload({ id: 'sym-rot-1', symbolId: 'resistor', x: 400, y: 300 }, 'Maya', 'u1');
  assert.equal(sym.rotation, 0);
  addSymbol(board, sym, true);

  const before = { ...sym };
  const rotated = updateSymbol(
    board,
    'sym-rot-1',
    { width: sym.height, height: sym.width, rotation: 90 },
    true,
    before
  );
  assert.equal(rotated.rotation, 90);
  assert.equal(rotated.width, 60);
  assert.equal(rotated.height, 120);

  undoAction(board);
  assert.equal(board.symbols[0].rotation, 0);
  assert.equal(board.symbols[0].width, 120);
  assert.equal(board.symbols[0].height, 60);

  redoAction(board);
  assert.equal(board.symbols[0].rotation, 90);
});

test('room code helpers validate 5 digits and avoid collisions', () => {
  assert.deepEqual(normalizeRoomCode('48291'), { ok: true, code: '48291' });
  assert.deepEqual(normalizeRoomCode(' 48 291 '), { ok: true, code: '48291' });
  assert.equal(normalizeRoomCode('1234').ok, false);
  assert.equal(normalizeRoomCode('123456').ok, false);
  assert.equal(normalizeRoomCode('abcde').ok, false);
  assert.equal(normalizeRoomCode('').ok, false);

  const taken = new Set(['10000']);
  let calls = 0;
  const code = generateRoomCode(taken, () => {
    calls += 1;
    return calls === 1 ? 0 : 0.5;
  });
  assert.equal(code, '55000');
  assert.equal(taken.has(code), false);
  assert.match(code, /^\d{5}$/);
});

test('keyboard arrow helpers step precisely and clamp strokes and symbols inside bounds', () => {
  assert.deepEqual(computeArrowDirection('ArrowRight'), { dx: 1, dy: 0 });
  assert.deepEqual(computeArrowDirection('ArrowUp'), { dx: 0, dy: -1 });
  assert.equal(computeArrowDirection('Enter'), null);

  assert.deepEqual(stepPointByArrow({ x: 100, y: 100 }, 'ArrowRight'), { x: 100 + ARROW_TAP_STEP, y: 100 });
  assert.deepEqual(stepPointByArrow({ x: 2, y: 2 }, 'ArrowLeft', 10), { x: 0, y: 2 });
  assert.deepEqual(stepPointByArrow({ x: CANVAS_WIDTH - 1, y: 10 }, 'ArrowRight', 10), { x: CANVAS_WIDTH, y: 10 });

  const line = [
    { x: 10, y: 20 },
    { x: 50, y: 20 },
  ];
  assert.deepEqual(shiftPointsByDelta(line, -25, 5), [
    { x: 0, y: 25 },
    { x: 40, y: 25 },
  ]);
  assert.deepEqual(shiftPointsByDelta(line, CANVAS_WIDTH, CANVAS_HEIGHT), [
    { x: CANVAS_WIDTH - 40, y: CANVAS_HEIGHT },
    { x: CANVAS_WIDTH, y: CANVAS_HEIGHT },
  ]);

  const sym = { x: 60, y: 40, width: 100, height: 60 };
  assert.deepEqual(nudgeSymbolPosition(sym, -30, -20), { x: 50, y: 30 });
  assert.deepEqual(nudgeSymbolPosition(sym, 2000, 2000), {
    x: CANVAS_WIDTH - 50,
    y: CANVAS_HEIGHT - 30,
  });
});


