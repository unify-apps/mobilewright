// Added by UnifyApps (see FORK.md): scrollIntoViewIfNeeded's steady scroll.
// mobilewright 0.0.70 scrolled an element into view with a fast half-screen flick, which carries
// an iOS page 1.3 to 1.5 screens: an element just below the screen landed above it, iOS keeps no
// node above the screen, and the swipes went on away from it until they gave up. On Android it
// also counted the swipes made while the page was still loading. This drags slowly instead, less
// than a screen at a time, and turns back when the element is passed (scroll-plan.ts).
import type { Bounds, MobilewrightDriver, Platform, ScreenSize, ViewNode } from '@mobilewright/protocol';
import {
  type Finger,
  initialScrollState,
  planMove,
  reachEnd,
  type ScrollMove,
  type ScrollState,
} from './scroll-plan.js';
import { sleep } from './sleep.js';

export interface ScrollTarget {
  driver: Pick<MobilewrightDriver, 'getViewHierarchy' | 'getScreenSize' | 'swipe'>;
  /** the element in a tree, undefined when the tree does not have it */
  find(roots: ViewNode[]): ViewNode | undefined;
}

export interface ScrollRequest {
  /** the way to look while the element is not on the tree */
  direction: Finger;
  platform?: Platform;
  /** the drags allowed before giving up, by default as many as the time allows */
  maxSwipes?: number;
}

export interface ScrollTiming {
  /** how long to scroll before giving up */
  budgetMs: number;
  afterSlowDragMs: number;
  afterFastSwipeMs: number;
  /** a page that has not moved yet may still be loading this long after the scroll starts */
  loadingGraceMs: number;
  loadingWaitMs: number;
}

export function scrollTiming(platform: Platform | undefined): ScrollTiming {
  return {
    // Android's CI emulator scrolls about four times slower than the iOS simulator: the middle of
    // a long page took it 82 to 100 s, so with 100 s the lower half of the page was out of reach
    budgetMs: platform === 'android' ? 300_000 : 100_000,
    afterSlowDragMs: 700,
    afterFastSwipeMs: 1_500,
    // Android's emulator draws a page up to 10 s late
    loadingGraceMs: 15_000,
    loadingWaitMs: 1_000,
  };
}

const maxDragsFor = (platform: Platform | undefined): number => (platform === 'android' ? 200 : 60);

const SLOW_DRAG_MS = 1_000;

interface Scroll {
  target: ScrollTarget;
  screen: ScreenSize;
  timing: ScrollTiming;
  platform: Platform | undefined;
  startedAt: number;
}

interface Progress {
  state: ScrollState;
  /** the tree as the last drag left it */
  roots: ViewNode[];
  pageHasMoved: boolean;
  /** the last drag at the centre moved nothing, so the next one goes near the edge */
  atMargin: boolean;
}

type Attempt =
  | { status: 'scrolling'; progress: Progress }
  | { status: 'done' }
  | { status: 'failed'; reason: string };

/** where each node sits, to tell whether a drag moved anything */
function layoutOf(roots: ViewNode[]): string {
  const parts: string[] = [];
  const visit = (nodes: ViewNode[]): void => {
    for (const node of nodes) {
      parts.push(`${node.identifier ?? ''}|${node.label ?? ''}|${node.text ?? ''}|${Math.round(node.bounds.y)}`);
      visit(node.children);
    }
  };
  visit(roots);
  return parts.join('\n');
}

// a drag at the screen's centre can land on a block that keeps the gesture (a signature pad), so a
// drag that moves nothing is tried once more near the right edge; Android keeps its edge for back
const marginX = (width: number, platform: Platform | undefined): number =>
  platform === 'android' ? Math.round(width * 0.88) : width - 10;

async function drag(
  scroll: Scroll,
  move: Extract<ScrollMove, { kind: 'drag' }>,
  atMargin: boolean,
): Promise<void> {
  const { screen, timing } = scroll;
  const { driver } = scroll.target;
  const startX = atMargin ? marginX(screen.width, scroll.platform) : screen.width / 2;
  if (move.fast) {
    await driver.swipe(move.finger, { startX, startY: screen.height / 2, distance: move.distance });
    await sleep(timing.afterFastSwipeMs);
    return;
  }
  // centred on the screen's middle, clear of the page title and the tab bar
  const half = move.finger === 'up' ? move.distance / 2 : -move.distance / 2;
  await driver.swipe(move.finger, {
    startX,
    startY: screen.height / 2 + half,
    distance: move.distance,
    duration: SLOW_DRAG_MS,
  });
  await sleep(timing.afterSlowDragMs);
}

/** the page ends here, so an element on the tree can come no closer */
function atPageEnd(bounds: Bounds, screenHeight: number): Attempt {
  const centre = bounds.y + bounds.height / 2;
  // at the page's very end it can't reach the band, but it is on screen
  if (centre >= 0 && centre <= screenHeight) {
    return { status: 'done' };
  }
  const short = Math.round(centre < 0 ? -centre : centre - screenHeight);
  return {
    status: 'failed',
    reason: `Element not scrolled into view: the page stops scrolling about ${short} pt before it`,
  };
}

/** one look and one drag */
async function scrollOnce(scroll: Scroll, progress: Progress): Promise<Attempt> {
  const { driver } = scroll.target;
  // the element is looked up in the same tree the layout was read from: one tree per look
  const node = scroll.target.find(progress.roots);
  const { move, next } = planMove(progress.state, node?.bounds, scroll.screen.height);
  if (move.kind === 'done') {
    return { status: 'done' };
  }
  await drag(scroll, move, progress.atMargin);
  const roots = await driver.getViewHierarchy();
  if (layoutOf(roots) !== layoutOf(progress.roots)) {
    return { status: 'scrolling', progress: { state: next, roots, pageHasMoved: true, atMargin: false } };
  }
  if (!progress.pageHasMoved && Date.now() - scroll.startedAt < scroll.timing.loadingGraceMs) {
    await sleep(scroll.timing.loadingWaitMs);
    const loaded = await driver.getViewHierarchy();
    return { status: 'scrolling', progress: { ...progress, roots: loaded } };
  }
  if (!progress.atMargin) {
    return { status: 'scrolling', progress: { ...progress, roots, atMargin: true } };
  }
  if (node) {
    return atPageEnd(node.bounds, scroll.screen.height);
  }
  const searchOn = reachEnd(next, move.finger);
  if (!searchOn) {
    return {
      status: 'failed',
      reason: 'Element not scrolled into view: it is not on this page (scrolled to both ends without finding it)',
    };
  }
  return { status: 'scrolling', progress: { ...progress, state: searchOn, roots, atMargin: false } };
}

/** scrolls until the element's centre is between the page title and the tab bar; undefined once it is, else why not */
export async function scrollSteadily(
  target: ScrollTarget,
  request: ScrollRequest,
  timing: ScrollTiming = scrollTiming(request.platform),
): Promise<string | undefined> {
  const screen = await target.driver.getScreenSize();
  const scroll: Scroll = { target, screen, timing, platform: request.platform, startedAt: Date.now() };
  const maxDrags = request.maxSwipes ?? maxDragsFor(request.platform);
  const roots = await target.driver.getViewHierarchy();
  let progress: Progress = {
    state: initialScrollState(request.direction),
    roots,
    pageHasMoved: false,
    atMargin: false,
  };
  let drags = 0;
  for (; drags < maxDrags && Date.now() - scroll.startedAt < timing.budgetMs; drags++) {
    // each drag starts where the one before left the page
    const attempt = await scrollOnce(scroll, progress);
    if (attempt.status === 'done') {
      return undefined;
    }
    if (attempt.status === 'failed') {
      return attempt.reason;
    }
    progress = attempt.progress;
  }
  if (drags >= maxDrags) {
    return `Element not scrolled into view after ${maxDrags} swipes`;
  }
  const seconds = Math.round((Date.now() - scroll.startedAt) / 1000);
  return `Element not scrolled into view within ${seconds} s of scrolling`;
}
