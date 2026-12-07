// Continuous wheel travel for the Portfolios view. Touch keeps the browser's
// native momentum. Keyboard and rail navigation still land on a member.
import { enterNow } from "./pagesEntrance.ts";

const REDUCED = "(prefers-reduced-motion: reduce)";
const DECAY_MS = 155;

/**
 * Where one step lands. `stops` are the scroll offsets that put each card's
 * top under the header, ascending; `end` is the bottom of the page (the
 * footer). Past the last card a step goes to the end; before the first it
 * goes to 0.
 */
export function nextStop(stops: number[], current: number, dir: 1 | -1, end: number): number {
  const slack = 2;
  if (dir > 0) {
    const ahead = stops.find((s) => s > current + slack);
    return ahead ?? Math.max(current, end);
  }
  const behind = [...stops].reverse().find((s) => s < current - slack);
  return behind ?? 0;
}

/** The card on screen: the index of the stop nearest `at`. `stops` are in
 *  the cells' own order, not sorted, so the index is the cell's. */
export function nearestStop(stops: number[], at: number): number {
  let best = 0;
  stops.forEach((s, i) => {
    if (Math.abs(s - at) < Math.abs(stops[best] - at)) best = i;
  });
  return best;
}

let live: AbortController | null = null;

/** The element that actually scrolls: .page-wrap on a desktop, the document
 *  on a phone (global.css gives html its overflow back there). */
function scrollerOf(wrap: HTMLElement): HTMLElement {
  return getComputedStyle(wrap).overflowY === "visible"
    ? (document.scrollingElement as HTMLElement)
    : wrap;
}

/** Every showing cell with the scroll offset that puts its top under the
 *  header, in the cells' own order. (pagesRail.ts reads it too.) */
export function cellTops(wrap: HTMLElement) {
  const scroller = scrollerOf(wrap);
  const pad = parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0;
  const origin = scroller === wrap ? wrap.getBoundingClientRect().top : 0;
  const current = scroller.scrollTop;
  const cells = [...document.querySelectorAll<HTMLElement>("#member-grid > .cgrid__cell:not([hidden])")];
  const tops = cells.map((cell) => Math.round(cell.getBoundingClientRect().top - origin + current - pad));
  return { scroller, current, cells, tops };
}

function step(wrap: HTMLElement, dir: 1 | -1) {
  const { scroller, current, cells, tops } = cellTops(wrap);
  const stops = [...tops].sort((a, b) => a - b);
  const end = scroller.scrollHeight - scroller.clientHeight;
  const top = nextStop(stops, current, dir, end);
  if (top === current) return;
  go(scroller, top, cells[tops.indexOf(top)] ?? null);
}

/** The scroll itself, the destination card's entrance started first — see
 *  the header. `cell` is null past the last card (the footer). */
function go(scroller: HTMLElement, top: number, cell: HTMLElement | null) {
  if (cell) enterNow(cell);
  scroller.scrollTo({ top, behavior: window.matchMedia(REDUCED).matches ? "instant" : "smooth" });
}

/** Straight to one card (the rail's ticks, pagesRail.ts). */
export function jumpTo(cell: HTMLElement): void {
  const wrap = document.querySelector<HTMLElement>(".page-wrap");
  if (!wrap) return;
  const { scroller, current, cells, tops } = cellTops(wrap);
  const i = cells.indexOf(cell);
  if (i < 0 || tops[i] === current) return;
  go(scroller, tops[i], cell);
}

/** True when the event's target can still scroll that way on its own — the
 *  words column on a long bio, an open bar menu — so the wheel is theirs. */
function innerCanScroll(target: EventTarget | null, dy: number): boolean {
  let el = target instanceof Element ? target : null;
  while (el && !el.classList.contains("page-wrap") && el !== document.body) {
    const cs = getComputedStyle(el);
    if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) {
      if (dy > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
      if (dy < 0 && el.scrollTop > 0) return true;
    }
    el = el.parentElement;
  }
  return false;
}

function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
}

/** Turns the paging on (the pages view is on screen) or off. Idempotent. */
export function setPagesPaging(on: boolean): void {
  live?.abort();
  live = null;
  if (!on) return;
  const wrap = document.querySelector<HTMLElement>(".page-wrap");
  if (!wrap) return;
  live = new AbortController();
  const { signal } = live;

  let frame = 0;
  let target = 0;
  let position = 0;
  let previousTime = 0;
  let direction = 0;
  const reduced = window.matchMedia(REDUCED);

  function stopWheel() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  function glide(scroller: HTMLElement, time: number) {
    // A scrollbar drag, focus change or history restoration takes priority.
    if (Math.abs(scroller.scrollTop - position) > 1 || reduced.matches) {
      stopWheel();
      return;
    }
    const remaining = target - position;
    position = Math.abs(remaining) < 0.5
      ? target
      : target - remaining * Math.exp(-Math.max(0, time - previousTime) / DECAY_MS);
    previousTime = time;
    scroller.scrollTo({ top: position, behavior: "instant" });
    frame = position === target ? 0 : requestAnimationFrame((now) => glide(scroller, now));
  }

  document.addEventListener("wheel", (e) => {
    if (e.defaultPrevented || !e.cancelable || e.ctrlKey || e.shiftKey ||
        Math.abs(e.deltaX) >= Math.abs(e.deltaY) || reduced.matches ||
        document.querySelector(".pswp--open") || innerCanScroll(e.target, e.deltaY)) {
      stopWheel();
      return;
    }
    const scroller = scrollerOf(wrap);
    const unit = e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? scroller.clientHeight
      : e.deltaMode === WheelEvent.DOM_DELTA_LINE ? parseFloat(getComputedStyle(scroller).lineHeight) || 16 : 1;
    const sign = Math.sign(e.deltaY);
    if (!frame || direction !== sign || Math.abs(scroller.scrollTop - position) > 1) {
      position = scroller.scrollTop;
      target = position;
      previousTime = performance.now();
    }
    direction = sign;
    target = Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight, target + e.deltaY * unit));
    e.preventDefault();
    if (!frame) frame = requestAnimationFrame((now) => glide(scroller, now));
  }, { passive: false, signal });

  document.addEventListener("pointerdown", stopWheel, { passive: true, capture: true, signal });
  signal.addEventListener("abort", stopWheel);

  document.addEventListener(
    "keydown",
    (e) => {
      stopWheel();
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (typing(e.target) || document.querySelector(".pswp--open")) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        // Inside the frame the carousel's own handler has them.
        if (e.shiftKey || (e.target instanceof Element && e.target.closest("[data-carousel]"))) return;
        const { current, cells, tops } = cellTops(wrap);
        if (!cells.length) return;
        const frame = cells[nearestStop(tops, current)].querySelector("[data-carousel]");
        if (!frame) return;
        e.preventDefault();
        frame.dispatchEvent(
          new CustomEvent("vscn:carousel-step", { detail: e.key === "ArrowRight" ? 1 : -1 }),
        );
        return;
      }
      const down = e.key === "ArrowDown" || e.key === "PageDown" || (e.key === " " && !e.shiftKey);
      const up = e.key === "ArrowUp" || e.key === "PageUp" || (e.key === " " && e.shiftKey);
      if (!down && !up) return;
      // Space on a focused button or link is that control's.
      if (e.key === " " && e.target instanceof HTMLElement && e.target.closest("a, button, summary")) return;
      e.preventDefault();
      step(wrap, down ? 1 : -1);
    },
    { signal },
  );
}

document.addEventListener("astro:before-swap", () => setPagesPaging(false));
