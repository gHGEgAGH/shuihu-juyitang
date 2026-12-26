import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLY_HP_BAR_WIDTH,
  ALLY_SLOTS_X,
  ALLY_STANDEE_WIDTH,
  BATTLE_VIEWPORT,
  battleBands,
  BOT_BAND,
  ENEMY_HP_BAR_WIDTH,
  ENEMY_SLOTS_X,
  ENEMY_STANDEE_WIDTH,
  HUD_BAND,
  LOG_BAND,
  slotCenterX,
  slotDepthLayout,
  SPOTLIGHT_BAND,
  TOP_BAND,
  toViewportWidthPercent,
} from '../src/ui/battleLayout.ts';
import { STAGE_BG_NAMES, stageBgUrl } from '../src/ui/stageBg.ts';

test('battleBands returns the exact same scene path for top and bottom bands', () => {
  for (const bg of STAGE_BG_NAMES) {
    const bands = battleBands(bg);
    const expected = stageBgUrl(bg);
    assert.ok(expected.length > 0, `expected non-empty url for ${bg}`);
    assert.equal(bands.top, expected);
    assert.equal(bands.bottom, expected);
    assert.equal(bands.top, bands.bottom);
  }
});

test('enemy and ally slot x positions are strictly increasing and fit within 390px viewport', () => {
  const checkSlots = (
    slots: readonly number[],
    standeeWidth: number,
    hpWidth: number,
    label: string,
  ) => {
    assert.equal(slots.length, 5, `${label} should define 5 slots`);
    for (let i = 0; i < slots.length; i++) {
      const cx = slots[i];
      assert.ok(
        cx - standeeWidth / 2 >= 0,
        `${label} slot ${i} standee overflows left edge`,
      );
      assert.ok(
        cx + standeeWidth / 2 <= BATTLE_VIEWPORT.width,
        `${label} slot ${i} standee overflows right edge`,
      );
      assert.ok(
        cx - hpWidth / 2 >= 0 && cx + hpWidth / 2 <= BATTLE_VIEWPORT.width,
        `${label} slot ${i} hp bar overflows viewport`,
      );
      if (i > 0) {
        assert.ok(
          cx > slots[i - 1],
          `${label} slot ${i} (${cx}) must be greater than slot ${i - 1} (${slots[i - 1]})`,
        );
      }
    }
  };

  checkSlots(ENEMY_SLOTS_X, ENEMY_STANDEE_WIDTH, ENEMY_HP_BAR_WIDTH, 'enemy');
  checkSlots(ALLY_SLOTS_X, ALLY_STANDEE_WIDTH, ALLY_HP_BAR_WIDTH, 'ally');
});

test('slotCenterX handles partial teams symmetrically and stays in bounds', () => {
  for (const side of ['enemy', 'ally'] as const) {
    const width = side === 'enemy' ? ENEMY_STANDEE_WIDTH : ALLY_STANDEE_WIDTH;
    for (let count = 1; count <= 5; count++) {
      let prev = -1;
      for (let i = 0; i < count; i++) {
        const cx = slotCenterX(side, i, count);
        assert.ok(cx - width / 2 >= 0, `${side} count=${count} idx=${i} left bound`);
        assert.ok(
          cx + width / 2 <= BATTLE_VIEWPORT.width,
          `${side} count=${count} idx=${i} right bound`,
        );
        assert.ok(cx > prev, `${side} count=${count} idx=${i} strictly increasing`);
        prev = cx;
      }
    }
  }
  assert.equal(toViewportWidthPercent(BATTLE_VIEWPORT.width), 100);
  assert.equal(toViewportWidthPercent(BATTLE_VIEWPORT.width / 2), 50);
});

test('dual scene bands do not overlap and stay ordered around spotlight and log regions', () => {
  assert.equal(TOP_BAND.bottom - TOP_BAND.top, TOP_BAND.height);
  assert.equal(BOT_BAND.bottom - BOT_BAND.top, BOT_BAND.height);

  assert.ok(HUD_BAND.bottom < TOP_BAND.top, 'HUD must sit above top scene band');
  assert.ok(
    TOP_BAND.bottom <= SPOTLIGHT_BAND.top,
    'top scene band must sit above spotlight bar',
  );
  assert.ok(
    SPOTLIGHT_BAND.bottom <= LOG_BAND.top,
    'spotlight bar must sit above combat log',
  );
  assert.ok(
    LOG_BAND.bottom <= BOT_BAND.top,
    'combat log must sit above bottom scene band',
  );
  assert.ok(
    TOP_BAND.bottom < BOT_BAND.top,
    'top and bottom scene bands must not overlap',
  );
  assert.ok(
    BOT_BAND.bottom < BATTLE_VIEWPORT.height,
    'bottom scene band must leave room inside 844px viewport',
  );

  assert.ok(TOP_BAND.feetY > TOP_BAND.top && TOP_BAND.feetY < TOP_BAND.bottom);
  assert.ok(BOT_BAND.feetY > BOT_BAND.top && BOT_BAND.feetY < BOT_BAND.bottom);
  assert.ok(TOP_BAND.featherTop > 0 && TOP_BAND.featherBottom > 0);
  assert.ok(BOT_BAND.featherTop > 0 && BOT_BAND.featherBottom > 0);
});

test('slotDepthLayout separates front row (0-1) and back row (2-4) toward the center battle zone', () => {
  const enemyFront = slotDepthLayout('enemy', 0);
  const enemyFront2 = slotDepthLayout('enemy', 1);
  const enemyBack = slotDepthLayout('enemy', 2);
  assert.equal(enemyFront.row, 'front');
  assert.equal(enemyFront2.row, 'front');
  assert.equal(enemyBack.row, 'back');
  assert.equal(enemyFront.rowLabel, '前');
  assert.equal(enemyBack.rowLabel, '后');
  // 敌方在上方：前排更靠下（feetOffsetY 更小），后排更靠上（feetOffsetY 更大）
  assert.ok(enemyFront.feetOffsetY < enemyBack.feetOffsetY);
  assert.ok(enemyFront.scale > enemyBack.scale);

  const allyFront = slotDepthLayout('ally', 0);
  const allyBack = slotDepthLayout('ally', 3);
  assert.equal(allyFront.row, 'front');
  assert.equal(allyBack.row, 'back');
  // 我方在下方：前排更靠上突前（feetOffsetY 更大），后排更靠下（feetOffsetY 更小）
  assert.ok(allyFront.feetOffsetY > allyBack.feetOffsetY);
  assert.ok(allyFront.scale > allyBack.scale);
});
