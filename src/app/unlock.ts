/**
 * From the Lock Screen to the Home Screen and back, as a phone does it: the clock and what is under it lift away, and the apps come up one row after
 * the other. What both screens have, such as the camera and the bar at the foot, never moves. The wallpaper is behind and is not touched.
 */
const SECONDS = 0.75;
/** What leaves is gone after this much of it, so that the clock and the widgets, which share a place, are never both there. */
const GONE = 0.36;
/** On both screens at the same place, where a device has them on both. */
const FIXED = ['island', 'punch', 'homebar', 'os-status'];
const part = (os: HTMLElement, name: string) => os.querySelector<HTMLElement>(`:scope > .${name}`);
const EASE = 'cubic-bezier(0.22, 0.8, 0.24, 1)';

interface Run {
  /** The two sets of things, the one shown last first. */
  now: HTMLElement;
  was: HTMLElement;
  parts: Animation[];
  html: [now: string, was: string];
}
const running = new WeakMap<HTMLElement, Run>();

/** How each thing on a screen stands when the other screen is up, and when in the movement it comes, from 0 to 1. */
function away(os: HTMLElement, other: HTMLElement): [el: Element, away: Keyframe, from: number, to: number][] {
  const all: [Element, Keyframe, number, number][] = [];
  const lift = (names: string, by: number, from: number, to: number) => {
    for (const el of os.querySelectorAll(`:scope > :is(${names})`))
      all.push([el, { opacity: 0, translate: `0 ${-by}cqh` }, from, to]);
  };
  if (!os.classList.contains('home')) {
    lift('.mini, .corner', 20, 0.36, 1);
    lift('.day, .time, .stack', 13, 0.3, 0.95);
    lift('.side', 0, 0, GONE);
    return all;
  }
  lift('.side', 0, 0, GONE);
  if (!part(other, 'os-status')) lift('.os-status', 0, 0.3, 0.7);
  lift('.glance, .widgets', -5, 0.34, 0.95);
  // Four to a row, whatever the screen. The lowest rows come first.
  for (const grid of os.querySelectorAll(':scope > .grid')) {
    const rows = Math.ceil(grid.children.length / 4);
    [...grid.children].forEach((el, i) => {
      const wait = (rows - 1 - Math.floor(i / 4)) * 0.05;
      all.push([el, { opacity: 0, translate: '0 5cqh', scale: '0.8' }, 0.24 + wait, 0.85 + wait]);
    });
  }
  lift('.dockrow, .search, .find, .pages', -9, 0.2, 0.8);
  return all;
}

/** Turn a screen over to `html`. Turned back half way, it goes back from where it is. */
export function unlock(screen: HTMLElement, html: string, before: string) {
  const run = running.get(screen);
  if (run && run.was.isConnected && run.html[1] === html) {
    for (const a of run.parts) a.reverse();
    [run.now, run.was] = [run.was, run.now];
    run.html.reverse();
    // The one that stays is always the first.
    screen.prepend(run.now);
    return;
  }
  const was = screen.firstElementChild as HTMLElement | null;
  screen.innerHTML = html;
  const now = screen.firstElementChild as HTMLElement | null;
  if (!was || !now || was.classList.contains('home') === now.classList.contains('home')) return;
  screen.append(was);
  for (const name of FIXED) {
    const twin = part(was, name);
    if (twin && part(now, name)) twin.style.visibility = 'hidden';
  }
  const parts: Animation[] = [];
  const play = (os: HTMLElement, other: HTMLElement, coming: boolean) => {
    for (const [el, gone, from, to] of away(os, other))
      parts.push(
        el.animate(coming ? [gone, {}] : [{}, gone], {
          duration: (coming ? to - from : GONE) * SECONDS * 1000,
          // The signal ring is on both, so one stays until the other is there.
          delay: (coming ? from : el.matches('.side') ? GONE : 0) * SECONDS * 1000,
          easing: coming ? EASE : 'cubic-bezier(0.4, 0, 0.8, 0.6)',
          fill: 'both',
        }),
      );
  };
  play(was, now, false);
  play(now, was, true);
  const mine: Run = { now, was, parts, html: [html, before] };
  running.set(screen, mine);
  const end = () => {
    if (running.get(screen) !== mine || parts.some((a) => a.playState === 'running')) return;
    running.delete(screen);
    mine.was.remove();
    for (const name of FIXED) part(mine.now, name)?.style.removeProperty('visibility');
    for (const a of parts) a.cancel();
  };
  for (const a of parts) a.onfinish = end;
}
