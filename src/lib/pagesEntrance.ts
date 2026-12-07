// Reveal each portfolio as a unit once its first picture is ready.
import { capped, whenImageReady, whenIntroDone } from "./entrance.ts";

const SHOWN = 0.02;
let io: IntersectionObserver | null = null;

// Keep a keyboard or rail destination visible while it travels into view.
let stepping: HTMLElement | null = null;
let steppingTimer = 0;
const STEP_CAP_MS = 1500;

export function enterNow(cell: HTMLElement): void {
  if (!io) return;
  stepping = cell;
  clearTimeout(steppingTimer);
  steppingTimer = window.setTimeout(() => {
    if (stepping === cell) stepping = null;
  }, STEP_CAP_MS);
  if (wanted.has(cell)) return;
  wanted.add(cell);
  void whenCardReady(cell).then(() => {
    if (wanted.has(cell)) cell.classList.add("is-in");
  });
}

// NOT BEFORE EVERYTHING IS THERE (2026-10-19, Josh: "it animated in doubly.
// fade in the image only after everything has loaded on the portfolio
// page!"). On a full load the entrance used to start the moment a card was
// in view: the frame opened over a picture still arriving, and on a first
// visit under the intro still playing, so the picture came in twice. Now a
// card in view waits for the intro to finish, the fonts, and its first
// picture to load and decode — capped, so a picture that never comes still
// lets the card in. A swap's arrival hold (Layout.astro) covers the same
// for the card on screen; this covers full loads and every later card.
const READY_CAP_MS = 4000;
const wanted = new WeakSet<HTMLElement>();

async function whenCardReady(cell: HTMLElement): Promise<void> {
  const ready = (async () => {
    await whenIntroDone();
    await document.fonts?.ready.catch(() => {});
    await whenImageReady(cell.querySelector<HTMLImageElement>(".ccard__slide:first-child .ccard__img"));
  })();
  await capped(ready, READY_CAP_MS);
}

export function setPagesEntrance(on: boolean): void {
  io?.disconnect();
  io = null;
  stepping = null;
  if (!on) return;
  const grid = document.getElementById("member-grid");
  if (!grid || !grid.hasAttribute("data-motion")) return;
  io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const cell = entry.target as HTMLElement;
        if (entry.isIntersecting && entry.intersectionRatio >= SHOWN) {
          if (cell === stepping) stepping = null;
          if (wanted.has(cell)) continue;
          wanted.add(cell);
          void whenCardReady(cell).then(() => {
            if (wanted.has(cell)) cell.classList.add("is-in");
          });
        }
        // Gone, or all but gone — a card resting edge to edge with the one
        // on screen still "intersects" by its border.
        else if (!entry.isIntersecting) {
          if (cell === stepping) continue;
          wanted.delete(cell);
          cell.classList.remove("is-in");
        }
      }
    },
    { threshold: [0, SHOWN] },
  );
  grid.querySelectorAll<HTMLElement>('.cgrid__cell[data-slot="image"]').forEach((cell) => {
    io?.observe(cell);
  });
}

document.addEventListener("astro:before-swap", () => setPagesEntrance(false));
