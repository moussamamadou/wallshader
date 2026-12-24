/**
 * What opens from a button comes out of that button, and goes back into it. The box grows a little from its corner while its rows follow one after
 * the other; closing is the same thing backwards and quicker. `hidden` tells the truth at once either way, so nothing else has to know about
 * the movement: a box that is on its way out is only still drawn, and can be neither pressed nor reached.
 */
const SECONDS = 0.5;
/** Closing runs this many times as fast. */
const HURRY = 2;
const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
const still = matchMedia('(prefers-reduced-motion: reduce)');
const moving = new WeakMap<HTMLElement, Animation[]>();

/** The rows in sight, and none of a long list that is scrolled away. */
function rows(box: HTMLElement): HTMLElement[] {
  const top = box.scrollTop,
    foot = top + box.clientHeight;
  return ([...box.children] as HTMLElement[]).filter((r) => r.offsetTop + r.offsetHeight > top && r.offsetTop < foot);
}

function movement(box: HTMLElement): Animation[] {
  const time = { duration: SECONDS * 1000, fill: 'both' } as const;
  const list = rows(box),
    step = Math.min(0.07, 0.4 / list.length);
  return [
    box.animate(
      [
        { opacity: 0, transform: 'translateY(-10px) scale(0.94)', easing: EASE },
        { opacity: 1, offset: 0.45 },
        { opacity: 1, transform: 'none' },
      ],
      time,
    ),
    ...list.map((row, i) =>
      row.animate(
        [
          { opacity: 0, transform: 'translateY(-8px)' },
          { opacity: 0, transform: 'translateY(-8px)', offset: 0.08 + i * step, easing: EASE },
          { opacity: 1, transform: 'none', offset: Math.min(1, 0.58 + i * step) },
          { opacity: 1, transform: 'none' },
        ],
        time,
      ),
    ),
  ];
}

/** Open or close a box. Turned round half way, it goes back from where it is. */
export function popup(box: HTMLElement, on: boolean) {
  if (box.hidden === !on) return;
  box.hidden = !on;
  box.classList.toggle('leaving', !on && !still.matches);
  box.inert = !on;
  let parts = moving.get(box);
  if (still.matches) {
    parts?.forEach((a) => a.cancel());
    moving.delete(box);
    return;
  }
  if (!parts) {
    parts = movement(box);
    if (!on) parts.forEach((a) => (a.currentTime = SECONDS * 1000));
    moving.set(box, parts);
  }
  parts.forEach((a) => {
    a.playbackRate = on ? 1 : -HURRY;
    a.play();
  });
  const mine = parts;
  void Promise.all(mine.map((a) => a.finished)).then(
    () => {
      // Another press may have turned it round while the last part was landing.
      if (moving.get(box) !== mine || box.hidden === on) return;
      moving.delete(box);
      box.classList.remove('leaving');
      mine.forEach((a) => a.cancel());
    },
    () => {},
  );
}
