import type { CutinMode } from './cutout.ts';

export type BattleSpeed = 1 | 2 | 3;

export interface UserPrefs {
  battleSpeed: BattleSpeed;
  cutinMode: CutinMode;
  autoPush: boolean;
  muted: boolean;
}

export const PREFS_STORAGE_KEY = 'shuihu-prefs-v1';

export const DEFAULT_USER_PREFS: Readonly<UserPrefs> = {
  battleSpeed: 1,
  cutinMode: 'compact',
  autoPush: false,
  muted: false,
};

export const SPEED_STEP_MS: Readonly<Record<BattleSpeed, number>> = {
  1: 240,
  2: 120,
  3: 65,
};

export function getBattleStepMs(speed: BattleSpeed): number {
  return SPEED_STEP_MS[speed] ?? 240;
}

export function loadUserPrefs(): UserPrefs {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_USER_PREFS };
    }
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_USER_PREFS };
    const parsed = JSON.parse(raw) as Partial<UserPrefs>;
    const speed: BattleSpeed =
      parsed.battleSpeed === 2 || parsed.battleSpeed === 3 ? parsed.battleSpeed : 1;
    const cutinMode: CutinMode =
      parsed.cutinMode === 'all' || parsed.cutinMode === 'off' ? parsed.cutinMode : 'compact';
    return {
      battleSpeed: speed,
      cutinMode,
      autoPush: Boolean(parsed.autoPush),
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { ...DEFAULT_USER_PREFS };
  }
}

export function saveUserPrefs(prefs: UserPrefs): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!sharedCtx) {
      sharedCtx = new Ctor();
    }
    if (sharedCtx.state === 'suspended') {
      sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

function playTone(
  freq: number,
  endFreq: number,
  durationSec: number,
  gainPeak: number,
  type: OscillatorType = 'triangle',
  delaySec = 0,
): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq), now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + Math.min(0.015, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  } catch {
    // ignore audio playback restrictions
  }
}

function isMutedNow(overrideMuted?: boolean): boolean {
  if (typeof overrideMuted === 'boolean') return overrideMuted;
  return loadUserPrefs().muted;
}

export const sfx = {
  hit(isCrit = false, muted?: boolean): void {
    if (isMutedNow(muted)) return;
    if (isCrit) {
      playTone(320, 110, 0.14, 0.18, 'sawtooth', 0);
      playTone(880, 1320, 0.12, 0.12, 'triangle', 0.02);
    } else {
      playTone(220, 95, 0.08, 0.1, 'triangle', 0);
    }
  },

  ult(muted?: boolean): void {
    if (isMutedNow(muted)) return;
    // 战鼓 + 金鸣
    playTone(130, 58, 0.24, 0.22, 'sine', 0);
    playTone(523.25, 783.99, 0.28, 0.11, 'triangle', 0.05);
  },

  victory(muted?: boolean): void {
    if (isMutedNow(muted)) return;
    // 五声音阶上行和弦（宫商角徵羽）
    const notes = [523.25, 587.33, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => playTone(n, n, 0.2, 0.1, 'triangle', idx * 0.07));
  },

  defeat(muted?: boolean): void {
    if (isMutedNow(muted)) return;
    playTone(330, 220, 0.22, 0.11, 'sine', 0);
    playTone(220, 146.8, 0.3, 0.12, 'sine', 0.16);
  },

  gacha(rarity: 'SSR' | 'SR' | 'R', muted?: boolean): void {
    if (isMutedNow(muted)) return;
    if (rarity === 'SSR') {
      [523.25, 659.25, 783.99, 1046.5].forEach((n, idx) =>
        playTone(n, n * 1.02, 0.28, 0.13, 'triangle', idx * 0.06),
      );
    } else if (rarity === 'SR') {
      playTone(440, 659.25, 0.18, 0.1, 'triangle', 0);
      playTone(659.25, 880, 0.2, 0.09, 'triangle', 0.08);
    } else {
      playTone(340, 420, 0.1, 0.06, 'sine', 0);
    }
  },

  starUp(muted?: boolean): void {
    if (isMutedNow(muted)) return;
    playTone(150, 72, 0.2, 0.2, 'sine', 0);
    playTone(587.33, 1174.66, 0.32, 0.14, 'triangle', 0.08);
  },

  coin(muted?: boolean): void {
    if (isMutedNow(muted)) return;
    playTone(987.77, 1318.51, 0.09, 0.09, 'sine', 0);
    playTone(1318.51, 1567.98, 0.14, 0.08, 'sine', 0.06);
  },
};
