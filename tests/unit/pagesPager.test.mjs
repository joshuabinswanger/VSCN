import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "../helpers/load-ts.mjs";

const { nextStop, nearestStop } = loadTs(
  "src/lib/pagesPager.ts",
  { "./pagesEntrance.ts": { enterNow() {} } },
  { document: { addEventListener() {} }, window: {} },
);

const stops = [0, 844, 1688];
const end = 1900;

test("keyboard paging down lands on the next card", () => {
  assert.equal(nextStop(stops, 0, 1, end), 844);
  assert.equal(nextStop(stops, 120, 1, end), 844);
  assert.equal(nextStop(stops, 844, 1, end), 1688);
});

test("a step up lands on the previous card", () => {
  assert.equal(nextStop(stops, 844, -1, end), 0);
  assert.equal(nextStop(stops, 900, -1, end), 844);
  assert.equal(nextStop(stops, 0, -1, end), 0);
});

test("past the last card a step goes to the footer, and back up to the last card", () => {
  assert.equal(nextStop(stops, 1688, 1, end), end);
  assert.equal(nextStop(stops, end, -1, end), 1688);
  assert.equal(nextStop(stops, end, 1, end), end);
});

test("a stop within the slack of the current offset is the current card", () => {
  assert.equal(nextStop(stops, 843, 1, end), 1688);
  assert.equal(nextStop(stops, 845, -1, end), 0);
});

test("the showing card is the stop nearest the scroll offset", () => {
  assert.equal(nearestStop(stops, 0), 0);
  assert.equal(nearestStop(stops, 700), 1);
  assert.equal(nearestStop(stops, 1000), 1);
  assert.equal(nearestStop(stops, 1600), 2);
  assert.equal(nearestStop([900, 0, 1800], 850), 0, "unsorted tops: the index is the cell's");
  assert.equal(nearestStop([], 10), 0);
});

test("wheel deltas accumulate, ease to rest and yield to a reversed gesture", () => {
  const wrap = {
    scrollTop: 0, clientHeight: 800, scrollHeight: 4000,
    scrollTo({ top }) { this.scrollTop = Math.round(top); },
  };
  const listeners = {};
  let now = 0;
  let nextFrame;
  const { setPagesPaging } = loadTs("src/lib/pagesPager.ts", {
    "./pagesEntrance.ts": { enterNow() {} },
  }, {
    document: {
      querySelector: selector => selector === ".page-wrap" ? wrap : null,
      addEventListener(type, handler) { listeners[type] = handler; },
    },
    window: { matchMedia: () => ({ matches: false }) },
    performance: { now: () => now },
    requestAnimationFrame(callback) { nextFrame = callback; return 1; },
    cancelAnimationFrame() { nextFrame = undefined; },
    getComputedStyle: () => ({ overflowY: "auto" }),
    WheelEvent: { DOM_DELTA_LINE: 1, DOM_DELTA_PAGE: 2 },
    AbortController, Element: class {},
  });
  setPagesPaging(true);
  function wheel(deltaY) {
    listeners.wheel({ deltaY, deltaX: 0, deltaMode: 0, cancelable: true, preventDefault() {} });
  }
  function tick(ms) {
    now += ms;
    const callback = nextFrame;
    nextFrame = undefined;
    callback(now);
  }

  wheel(100);
  wheel(100);
  tick(100);
  const first = wrap.scrollTop;
  tick(100);
  assert.ok(first > 0 && wrap.scrollTop > first && wrap.scrollTop - first < first);
  tick(1800);
  tick(16);
  assert.equal(wrap.scrollTop, 200);
  assert.equal(nextFrame, undefined);

  wheel(500);
  tick(50);
  const beforeReverse = wrap.scrollTop;
  wheel(-40);
  tick(50);
  assert.ok(wrap.scrollTop < beforeReverse);
  tick(1800);
  tick(16);
  assert.equal(wrap.scrollTop, beforeReverse - 40);
});
