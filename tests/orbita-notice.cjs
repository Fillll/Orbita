'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
require('../www/orbita/art.js');

const landscape = { left: -500, right: 500, top: -280, bottom: 280 };
const portrait = { left: -185, right: 173, top: -390, bottom: 360 };
const size = { width: 144, height: 40 };

test('the escape notice stays on the right edge of the safe area across orientations', () => {
  for (const area of [landscape, portrait]) {
    const rect = OrbitaArt.escapeNoticeBounds([], area, size);
    assert.equal(rect.right, area.right);
    assert.equal(rect.top + rect.bottom, area.top + area.bottom);
    assert.equal(rect.right - rect.left, size.width);
    assert.equal(rect.bottom - rect.top, size.height);
    assert.ok(rect.left > 0, 'the centre of the field stays clear');
  }
});

test('the escape notice makes room for other HUD panels while staying on a side', () => {
  const panel = { left: 335, right: 500, top: -100, bottom: 15 };
  const rect = OrbitaArt.escapeNoticeBounds([panel], landscape, size);
  assert.equal(rect.right, landscape.right);
  assert.equal(rect.top, panel.bottom + 6);
  assert.ok(rect.bottom <= landscape.bottom);

  const tallPanel = { ...panel, top: landscape.top, bottom: landscape.bottom };
  const alternate = OrbitaArt.escapeNoticeBounds([tallPanel], landscape, size);
  assert.equal(alternate.left, landscape.left, 'a fully occupied right side leaves space on the left');
  assert.equal(alternate.top + alternate.bottom, 0);
});
