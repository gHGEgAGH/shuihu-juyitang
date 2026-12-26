import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeStaggerDelay,
  easeOutCubic,
  interpolateNumber,
} from '../src/ui/motion.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

test('easeOutCubic clamps input and eases monotonically from 0 to 1', () => {
  assert.equal(easeOutCubic(-0.5), 0);
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.equal(easeOutCubic(2), 1);
  assert.equal(easeOutCubic(Number.NaN), 0);
  assert.ok(easeOutCubic(0.5) > 0.5 && easeOutCubic(0.5) < 1);
  assert.ok(easeOutCubic(0.25) < easeOutCubic(0.5));
  assert.ok(easeOutCubic(0.5) < easeOutCubic(0.75));
});

test('interpolateNumber hits exact endpoints and rounds intermediate tween values', () => {
  assert.equal(interpolateNumber(1000, 1500, 0), 1000);
  assert.equal(interpolateNumber(1000, 1500, 1), 1500);
  assert.equal(interpolateNumber(1000, 1500, -1), 1000);
  assert.equal(interpolateNumber(1000, 1500, 1.5), 1500);
  assert.equal(interpolateNumber(1000, 1500, 0.5), 1438);
  assert.equal(interpolateNumber(500, 200, 0.5), 238);
  assert.equal(interpolateNumber(888, 888, 0.3), 888);
});

test('computeStaggerDelay caps ten-pull stagger and favicon asset exists', () => {
  assert.equal(computeStaggerDelay(0, 1), 0);
  assert.equal(computeStaggerDelay(0, 10, 55, 500), 0);
  assert.equal(computeStaggerDelay(9, 10, 55, 500), 495);
  assert.ok(computeStaggerDelay(9, 10, 80, 450) <= 450);

  const iconPath = path.join(projectRoot, 'public', 'art', 'shuihu_card', '卢俊义.webp');
  assert.equal(fs.existsSync(iconPath), true);
  const indexHtml = fs.readFileSync(path.join(projectRoot, 'index.html'), 'utf8');
  assert.match(indexHtml, /<link[^>]+rel="icon"[^>]+href="\.\/art\/shuihu_card\/卢俊义\.webp"/);
});
