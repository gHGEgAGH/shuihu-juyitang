import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import stagesRaw from '../src/data/stages.json' with { type: 'json' };
import { computeIdleFloatDelay } from '../src/ui/motion.ts';
import {
  DEFAULT_STAGE_BG,
  isValidStageBg,
  resolveStageBg,
  STAGE_BG_NAMES,
  stageBgUrl,
} from '../src/ui/stageBg.ts';

interface StageWithBg {
  id: number;
  chapter: string;
  name: string;
  isBoss: boolean;
  bg?: string;
}

const stages = stagesRaw as StageWithBg[];

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

test('stageBgUrl formats standard background path and handles blank input', () => {
  assert.equal(stageBgUrl('山门擂台'), '/art/bg/山门擂台.webp');
  assert.equal(stageBgUrl(' 演武庭院 '), '/art/bg/演武庭院.webp');
  assert.equal(stageBgUrl(''), '');
  assert.equal(stageBgUrl('   '), '');
});

test('all 3 allowed stage background assets exist under public/art/bg', () => {
  assert.equal(STAGE_BG_NAMES.length, 3);
  for (const bg of STAGE_BG_NAMES) {
    assert.equal(isValidStageBg(bg), true);
    const url = stageBgUrl(bg);
    assert.equal(url, `/art/bg/${bg}.webp`);
    const fullPath = path.join(projectRoot, 'public', url.replace(/^\//, ''));
    assert.equal(
      fs.existsSync(fullPath),
      true,
      `missing stage background webp for ${bg}: ${fullPath}`,
    );
  }
});

test('all 30 stages have valid bg pointing to existing webp files and use all 3 scenes', () => {
  assert.equal(stages.length, 30);
  const used = new Set<string>();

  for (let i = 0; i < stages.length; i++) {
    const stage = stages[i];
    assert.equal(typeof stage.bg, 'string', `stage ${stage.id} (${stage.name}) missing bg`);
    assert.ok(
      stage.bg && isValidStageBg(stage.bg),
      `stage ${stage.id} (${stage.name}) has invalid bg: ${String(stage.bg)}`,
    );

    const url = stageBgUrl(stage.bg);
    const fullPath = path.join(projectRoot, 'public', url.replace(/^\//, ''));
    assert.equal(
      fs.existsSync(fullPath),
      true,
      `stage ${stage.id} bg file does not exist: ${fullPath}`,
    );

    used.add(stage.bg);
  }

  assert.equal(
    used.size,
    STAGE_BG_NAMES.length,
    `expected all ${STAGE_BG_NAMES.length} scenes to be used, got ${used.size}`,
  );
});

test('resolveStageBg falls back safely and computeIdleFloatDelay staggers deterministically', () => {
  assert.equal(resolveStageBg({ bg: '演武庭院' }), '演武庭院');
  assert.equal(resolveStageBg({ bg: ' 月夜石台 ' }), '月夜石台');
  assert.equal(resolveStageBg({ bg: '不存在的场景' }), DEFAULT_STAGE_BG);
  assert.equal(resolveStageBg(undefined), DEFAULT_STAGE_BG);

  const d0 = computeIdleFloatDelay(0, 3600);
  const d1 = computeIdleFloatDelay(1, 3600);
  const d2 = computeIdleFloatDelay(2, 3600);
  assert.equal(d0, 0);
  assert.ok(d1 < 0 && d1 > -3600);
  assert.notEqual(d1, d2);
  assert.equal(
    computeIdleFloatDelay('hero-01', 3600),
    computeIdleFloatDelay('hero-01', 3600),
  );
});
