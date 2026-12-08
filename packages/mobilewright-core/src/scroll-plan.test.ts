// Added by UnifyApps (see FORK.md): the rules of scrollIntoViewIfNeeded's steady scroll.
import { test, expect } from '@playwright/test';
import {
  BAND_BOTTOM,
  BAND_TOP,
  initialScrollState,
  MAX_SLOW_DRAG,
  planMove,
  reachEnd,
  SLOW_DRAG_CARRY,
} from './scroll-plan.js';

const HEIGHT = 932;
const boxAt = (y: number, height = 30) => ({ y, height });

test.describe('planMove', () => {
  test('is done once the centre is between the page title and the tab bar', () => {
    const { move } = planMove(initialScrollState('up'), boxAt(400), HEIGHT);
    expect(move.kind).toBe('done');
  });

  test('drags slowly towards an element just below the screen, never more than a third of it', () => {
    // the element that a fast flick carried above the screen on the iOS simulator
    const { move } = planMove(initialScrollState('up'), boxAt(956, 29), HEIGHT);
    expect(move).toMatchObject({ kind: 'drag', finger: 'up', fast: false });
    if (move.kind !== 'drag') {
      return;
    }
    expect(move.distance).toBeLessThanOrEqual(MAX_SLOW_DRAG * HEIGHT);
    // the page should come to rest with the element in the band, not past it
    const restingCentre = 956 + 29 / 2 - move.distance * SLOW_DRAG_CARRY;
    expect(restingCentre).toBeGreaterThanOrEqual(BAND_TOP * HEIGHT);
    expect(restingCentre).toBeLessThanOrEqual(BAND_BOTTOM * HEIGHT);
  });

  test('flicks fast only while the element is far below, so the flick cannot reach it', () => {
    const far = planMove(initialScrollState('up'), boxAt(5 * HEIGHT), HEIGHT).move;
    expect(far).toMatchObject({ kind: 'drag', fast: true });
    const near = planMove(initialScrollState('up'), boxAt(2 * HEIGHT), HEIGHT).move;
    expect(near).toMatchObject({ kind: 'drag', fast: false });
  });

  test('drags down to an element above the band', () => {
    const { move } = planMove(initialScrollState('up'), boxAt(20), HEIGHT);
    expect(move).toMatchObject({ kind: 'drag', finger: 'down' });
  });

  test('searches the given way while the element has not been on the tree', () => {
    const { move } = planMove(initialScrollState('up'), undefined, HEIGHT);
    expect(move).toMatchObject({ kind: 'drag', finger: 'up', fast: false });
  });

  test('turns back for an element that left the tree after a drag, and keeps looking that way', () => {
    const steered = planMove(initialScrollState('up'), boxAt(1200), HEIGHT);
    const lost = planMove(steered.next, undefined, HEIGHT);
    expect(lost.move).toMatchObject({ kind: 'drag', finger: 'down' });
    const stillLost = planMove(lost.next, undefined, HEIGHT);
    expect(stillLost.move).toMatchObject({ kind: 'drag', finger: 'down' });
  });
});

test.describe('reachEnd', () => {
  test('looks the other way after one end, and gives up after both', () => {
    const afterBottom = reachEnd(initialScrollState('up'), 'up');
    expect(afterBottom?.searching).toBe('down');
    expect(afterBottom && reachEnd(afterBottom, 'down')).toBeUndefined();
  });

  test('does not count the same end twice', () => {
    const afterBottom = reachEnd(initialScrollState('up'), 'up');
    expect(afterBottom).toBeDefined();
    expect(afterBottom && reachEnd(afterBottom, 'up')?.searching).toBe('down');
  });
});

test('keeps a slow drag shorter than the band, so no element skips it', () => {
  expect(MAX_SLOW_DRAG * SLOW_DRAG_CARRY).toBeLessThan(BAND_BOTTOM - BAND_TOP);
});
