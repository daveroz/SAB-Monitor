/*
 * Nova 2 for SAB Monitor's React code: the tick under the finger, the time of the touch that every animation is
 * timed from, and the light that runs (a glint through a switch's frame, a light round a round button's ring, a light
 * gliding along the tab bar). The animations are motion.js's (window.Motion), the same as Nova_Visuals' web kit.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import './motion.js';

export type Feel = 'tap' | 'switch' | 'step';

interface MotionApi {
  at(t: number | undefined, fn: () => void): void;
  boot(el: Element, format: (n: number) => string): void;
  countUp(el: Element, format: (n: number) => string, delay?: number, duration?: number): void;
  glint(el: Element): void;
  ring(el: Element): void;
  navigate(sweep: Element | null, glide: Element | null, from: number, to: number, count: number, origin?: number): void;
  still(): boolean;
}
export const Motion = (window as unknown as { Motion: MotionApi }).Motion;

/* The phone's own touch feedback, through the app's FeelPlugin (assets/android-native/FeelPlugin.java). */
const FeelNative = registerPlugin<{ feel(o: { kind: Feel }): Promise<void> }>('Feel');

/** A light tick: a button or a tab ('tap'), a switch's choice moving ('switch'), a held stepper's repeat ('step'). */
export function feel(kind: Feel = 'tap') {
  try {
    if (Capacitor.isNativePlatform()) {
      FeelNative.feel({ kind }).catch(() => {});
    } else if (navigator.vibrate && (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive) {
      navigator.vibrate(kind === 'tap' ? 8 : 5);
    }
  } catch {
    /* nothing to vibrate with */
  }
}

/*
 * The moment the finger last touched the screen. What a tap starts is timed from it (Motion.at), so the time the page
 * takes to redraw comes out of the animation instead of being added to it, and everything has settled 1.2 s after
 * the touch.
 */
let touch = 0;
addEventListener('pointerdown', (e) => { touch = e.timeStamp; }, true);
/** The touch that started what's happening now, if it was just now. */
export function touchedAt(): number | undefined {
  const gap = performance.now() - touch;
  return touch && gap >= 0 && gap < 600 ? touch : undefined;
}

/* Round buttons: a light runs once round the ring when pressed, and a tick. */
addEventListener('click', (e) => {
  const b = (e.target as Element | null)?.closest?.('.nv-btn.nv-round');
  if (!b || (b as HTMLButtonElement).disabled) return;
  feel('tap');
  Motion.ring(b);
}, true);

/** The six edges of a readout's frame, which the start-up's light runs along, from its inner side outwards. */
export const FRAME_EDGES = (inner: 'l' | 'r') => {
  const outer = inner === 'r' ? 'l' : 'r', way = inner === 'r' ? 'L' : 'R';
  return ([[`v ${inner} up`, 'U', 0], [`v ${inner} dn`, 'D', 0], ['h t', way, 1], ['h b', way, 1], [`v ${outer} up`, 'D', 2], [`v ${outer} dn`, 'U', 2]] as const)
    .map(([cls, w, phase]) => ({ cls, way: w, phase, to: ({ L: 'left', R: 'right', U: 'top', D: 'bottom' } as const)[w] }));
};
