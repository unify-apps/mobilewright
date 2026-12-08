// Added by UnifyApps (see FORK.md): the rules of scrollIntoViewIfNeeded's steady scroll.
// Where the next drag goes, how far, and when the page has no more to show; steady-scroll.ts
// moves the phone. Kept apart from the phone so the rules can be tested (scroll-plan.test.ts).

/** a finger's direction, as a swipe is named: 'up' shows what is below */
export type Finger = 'up' | 'down';

export interface VerticalBox {
  y: number;
  height: number;
}

export interface ScrollState {
  /** the way to look while the element is not on the tree */
  searching: Finger;
  lastDrag: Finger | undefined;
  /** whether the element was on the tree at the last look */
  wasOnTree: boolean;
  /** the ends of the page reached so far, named by the finger that reached them */
  endsReached: Finger[];
}

export type ScrollMove =
  | { kind: 'done' }
  | { kind: 'drag'; finger: Finger; distance: number; fast: boolean };

// the element's centre has to land between the page title and the tab bar
export const BAND_TOP = 0.15;
export const BAND_BOTTOM = 0.82;
// a slow drag moves the page about 1.4 times the finger's distance (measured on an iOS simulator)
export const SLOW_DRAG_CARRY = 1.4;
// with the carry, one slow drag moves the page less than the band is tall, so an element's centre
// can't jump over the band between two looks
export const MAX_SLOW_DRAG = 0.33;
const MIN_DRAG = 0.08;
const TURN_BACK_DRAG = 0.2;
// a fast swipe flings the page 1.3 to 1.5 screens: only while the element is further than that
const FAST_SWIPE_FROM = 2.5;
const FAST_SWIPE = 0.5;

export const opposite = (finger: Finger): Finger => (finger === 'up' ? 'down' : 'up');

export function initialScrollState(searching: Finger): ScrollState {
  return { searching, lastDrag: undefined, wasOnTree: false, endsReached: [] };
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

/** the next move for an element at `box`, which is undefined when the element is not on the tree */
export function planMove(
  state: ScrollState,
  box: VerticalBox | undefined,
  screenHeight: number,
): { move: ScrollMove; next: ScrollState } {
  if (!box) {
    // gone right after a drag: the drag carried it off the screen, and iOS keeps no node above the
    // screen, so look back the way it went
    const searching =
      state.wasOnTree && state.lastDrag ? opposite(state.lastDrag) : state.searching;
    const distance = (state.wasOnTree ? TURN_BACK_DRAG : MAX_SLOW_DRAG) * screenHeight;
    return {
      move: { kind: 'drag', finger: searching, distance, fast: false },
      next: { ...state, searching, lastDrag: searching, wasOnTree: false },
    };
  }
  const top = BAND_TOP * screenHeight;
  const bottom = BAND_BOTTOM * screenHeight;
  const centre = box.y + box.height / 2;
  if (centre >= top && centre <= bottom) {
    return { move: { kind: 'done' }, next: { ...state, wasOnTree: true } };
  }
  const away = centre - (top + bottom) / 2;
  const finger: Finger = away > 0 ? 'up' : 'down';
  const fast = Math.abs(away) > FAST_SWIPE_FROM * screenHeight;
  const distance = fast
    ? FAST_SWIPE * screenHeight
    : clamp(
      Math.abs(away) / SLOW_DRAG_CARRY,
      MIN_DRAG * screenHeight,
      MAX_SLOW_DRAG * screenHeight,
    );
  return {
    move: { kind: 'drag', finger, distance, fast },
    next: { ...state, lastDrag: finger, wasOnTree: true },
  };
}

/**
 * The page did not move under a drag that way: that end is reached, so look the other way.
 * Undefined once both ends are reached, when the element is not on the page.
 */
export function reachEnd(state: ScrollState, finger: Finger): ScrollState | undefined {
  const endsReached = state.endsReached.includes(finger)
    ? state.endsReached
    : [...state.endsReached, finger];
  if (endsReached.length === 2) {
    return undefined;
  }
  return {
    ...state,
    endsReached,
    searching: opposite(finger),
    lastDrag: undefined,
    wasOnTree: false,
  };
}
