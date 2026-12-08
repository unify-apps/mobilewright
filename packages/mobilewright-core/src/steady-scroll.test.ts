// Added by UnifyApps (see FORK.md): scrollIntoViewIfNeeded's steady scroll on a fake page.
import { test, expect } from '@playwright/test';
import type { ScreenSize, SwipeDirection, SwipeOptions, ViewNode } from '@mobilewright/protocol';
import { queryAll } from './query-engine.js';
import { BAND_BOTTOM, BAND_TOP } from './scroll-plan.js';
import { scrollSteadily, type ScrollTiming } from './steady-scroll.js';

const SCREEN: ScreenSize = { width: 430, height: 932, scale: 3 };
const ROW_HEIGHT = 40;
// no pauses, and a page that has not moved yet counts as loading for the whole test
const NO_PAUSES: ScrollTiming = {
  budgetMs: 60_000,
  afterSlowDragMs: 0,
  afterFastSwipeMs: 0,
  loadingGraceMs: 60_000,
  loadingWaitMs: 0,
};

interface PageSpec {
  /** how far the page scrolls past its first screen */
  scrollable: number;
  /** the element's top on the page; the page has no such element when it is left out */
  elementAt?: number;
  /** how far down the page is scrolled at the start */
  startAt?: number;
  /** the first drags move nothing, as on a page that is still loading */
  swallowed?: number;
  /** how long each swipe takes */
  swipeMs?: number;
}

/**
 * A page of rows that a slow drag moves 1.4 times the finger and a fling 2.9 times, listed the way
 * mobilecli lists an iOS page: no node above the screen, and the element even when far below it.
 */
function fakePage(spec: PageSpec) {
  let scrollY = spec.startAt ?? 0;
  const swipes: Array<[SwipeDirection, SwipeOptions | undefined]> = [];
  const nodeAt = (label: string, top: number): ViewNode => ({
    type: 'Other',
    label,
    isVisible: true,
    isEnabled: true,
    bounds: { x: 0, y: top - scrollY, width: SCREEN.width, height: ROW_HEIGHT },
    children: [],
  });
  const driver = {
    getScreenSize: async () => SCREEN,
    getViewHierarchy: async (): Promise<ViewNode[]> => {
      const nodes: ViewNode[] = [];
      for (let top = 0; top < SCREEN.height + spec.scrollable; top += 200) {
        if (top - scrollY >= 0 && top - scrollY < SCREEN.height) {
          nodes.push(nodeAt(`Row ${top}`, top));
        }
      }
      if (spec.elementAt !== undefined && spec.elementAt - scrollY >= 0) {
        nodes.push(nodeAt('Target', spec.elementAt));
      }
      const screenBounds = { x: 0, y: 0, width: SCREEN.width, height: SCREEN.height };
      return [{ type: 'Window', isVisible: true, isEnabled: true, bounds: screenBounds, children: nodes }];
    },
    swipe: async (direction: SwipeDirection, options?: SwipeOptions) => {
      swipes.push([direction, options]);
      if (spec.swipeMs) {
        await new Promise((resolve) => setTimeout(resolve, spec.swipeMs));
      }
      if (swipes.length <= (spec.swallowed ?? 0)) {
        return;
      }
      const carry = options?.duration ? 1.4 : 2.9;
      const moved = (options?.distance ?? SCREEN.height / 2) * carry * (direction === 'up' ? 1 : -1);
      scrollY = Math.min(Math.max(scrollY + moved, 0), spec.scrollable);
    },
  };
  const target = {
    driver,
    find: (roots: ViewNode[]) => queryAll(roots, { kind: 'label', value: 'Target', exact: true })[0],
  };
  /** where the element's centre is on the screen now */
  const elementCentre = () => (spec.elementAt ?? 0) - scrollY + ROW_HEIGHT / 2;
  return { target, swipes, elementCentre };
}

test('reaches an element far down an iOS page, flinging only while it is far, and leaves it in the band', async () => {
  const page = fakePage({ scrollable: 10 * SCREEN.height, elementAt: 6 * SCREEN.height });

  const failure = await scrollSteadily(page.target, { direction: 'up' }, NO_PAUSES);

  expect(failure).toBeUndefined();
  expect(page.elementCentre()).toBeGreaterThanOrEqual(BAND_TOP * SCREEN.height);
  expect(page.elementCentre()).toBeLessThanOrEqual(BAND_BOTTOM * SCREEN.height);
  const flings = page.swipes.filter(([, options]) => options?.duration === undefined);
  expect(flings.length).toBeGreaterThan(0);
  expect(page.swipes.at(-1)?.[1]?.duration).toBe(1000);
});

test('waits for a page that is still loading instead of taking it for the page\'s end', async () => {
  const page = fakePage({ scrollable: 3 * SCREEN.height, elementAt: 2 * SCREEN.height, swallowed: 3 });

  const failure = await scrollSteadily(page.target, { direction: 'up' }, NO_PAUSES);

  expect(failure).toBeUndefined();
  expect(page.elementCentre()).toBeLessThanOrEqual(BAND_BOTTOM * SCREEN.height);
});

test('looks back up the page once it reaches the bottom without finding the element', async () => {
  // the element is above the screen, where iOS lists nothing, and the search starts downwards
  const page = fakePage({ scrollable: 3 * SCREEN.height, startAt: 2 * SCREEN.height, elementAt: 300 });

  const failure = await scrollSteadily(page.target, { direction: 'up' }, NO_PAUSES);

  expect(failure).toBeUndefined();
  expect(page.elementCentre()).toBeGreaterThanOrEqual(BAND_TOP * SCREEN.height);
  expect(page.elementCentre()).toBeLessThanOrEqual(BAND_BOTTOM * SCREEN.height);
});

test('says the element is not on the page once both of its ends are reached', async () => {
  const page = fakePage({ scrollable: 2 * SCREEN.height });

  const failure = await scrollSteadily(page.target, { direction: 'up' }, NO_PAUSES);

  expect(failure).toBe('Element not scrolled into view: it is not on this page (scrolled to both ends without finding it)');
});

test('says how far short of the element the page stops scrolling', async () => {
  // at the page's end the element's centre is 120 pt below the screen
  const page = fakePage({ scrollable: SCREEN.height, elementAt: 2 * SCREEN.height + 100 });

  const failure = await scrollSteadily(page.target, { direction: 'up' }, NO_PAUSES);

  expect(failure).toBe('Element not scrolled into view: the page stops scrolling about 120 pt before it');
});

test('gives up after maxSwipes drags', async () => {
  const page = fakePage({ scrollable: 20 * SCREEN.height });

  const failure = await scrollSteadily(page.target, { direction: 'up', maxSwipes: 2 }, NO_PAUSES);

  expect(failure).toBe('Element not scrolled into view after 2 swipes');
  expect(page.swipes).toHaveLength(2);
});

test('gives up once its time runs out', async () => {
  const page = fakePage({ scrollable: 20 * SCREEN.height, swipeMs: 5 });

  const failure = await scrollSteadily(page.target, { direction: 'up' }, { ...NO_PAUSES, budgetMs: 30 });

  expect(failure).toMatch(/^Element not scrolled into view within \d+ s of scrolling$/);
});
