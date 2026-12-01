// Spin retake check by shape (Nov 30). oddByShape on drawn bottle shapes: a clean set of 12 with small, real-life
// differences, or a flat bottle turning (wider from the front), flags nothing; background stuck on or a lean is flagged.
// The real-photo check (two Objectron videos, 4 and 2 bad photos caught, 0 clean ones) is in Tommy's change log.
import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.SCANNER_STUB = '1';
const { oddByShape } = await import('../server/scanner.mjs');

const S = 128;
/** A wine bottle: neck, shoulder, body; `fat` widens it, `lean` shifts the top sideways (px at the top). */
function bottle({ fat = 1, lean = 0, dx = 0, extra = null } = {}) {
  const m = new Uint8Array(S * S);
  for (let y = 0; y < S; y++) {
    const half = (y < 40 ? 7 : y < 55 ? 7 + (y - 40) * 1.2 : 25) * fat;
    const c = S / 2 + dx + lean * (1 - y / S);
    for (let x = 0; x < S; x++) if (Math.abs(x - c) <= half) m[y * S + x] = 1;
  }
  if (extra) for (let y = extra.y0; y < extra.y1; y++) for (let x = extra.x0; x < extra.x1; x++) m[y * S + x] = 1;
  return m;
}
const clean = () => Array.from({ length: 12 }, (_, i) => bottle({ fat: 1 + ((i % 3) - 1) * 0.03, dx: (i % 2) - 0.5 }));

test('a clean spin with small differences: nothing flagged', () => {
  assert.deepEqual(oddByShape(clean()), []);
});
test('background stuck to one photo (a block beside the bottle): that photo', () => {
  const s = clean(); s[6] = bottle({ extra: { x0: 90, x1: 124, y0: 10, y1: 70 } });
  assert.deepEqual(oddByShape(s), [6]);
});
test('a small speck is not worth a retake', () => {
  const s = clean(); s[3] = bottle({ extra: { x0: 95, x1: 100, y0: 120, y1: 125 } });
  assert.deepEqual(oddByShape(s), []);
});
test('a leaning bottle is flagged', () => {
  const s = clean(); s[2] = bottle({ lean: 40 });
  assert.deepEqual(oddByShape(s), [2]);
});
test('a flat bottle (a flask) is wider from the front than the side: not flagged', () => {
  const s = Array.from({ length: 12 }, (_, i) => bottle({ fat: 1 + 0.5 * Math.abs(Math.cos((i * Math.PI) / 6)) }));
  assert.deepEqual(oddByShape(s), []);
});
test('a flask with background stuck to one photo: that photo', () => {
  const s = Array.from({ length: 12 }, (_, i) => bottle({ fat: 1 + 0.5 * Math.abs(Math.cos((i * Math.PI) / 6)) }));
  s[4] = bottle({ fat: 1.25, extra: { x0: 96, x1: 126, y0: 0, y1: 60 } });
  assert.deepEqual(oddByShape(s), [4]);
});
test('an empty set flags nothing', () => {
  assert.deepEqual(oddByShape(Array.from({ length: 12 }, () => new Uint8Array(S * S))), []);
});
test('a box of background round the neck that keeps the usual width: flagged (its outline steps in and out)', () => {
  const s = clean(); s[9] = bottle({ extra: { x0: 40, x1: 88, y0: 12, y1: 52 } });
  assert.deepEqual(oddByShape(s), [9]);
});
