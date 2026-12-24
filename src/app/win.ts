/** Below this height the studio keeps its shape and the page scrolls instead: a narrow window, or a page zoomed in to be read. */
const LEAST = 460;

/** The window's size, read when it changes. Asking the browser for it between two changes to the page forces a layout. */
export const win = { w: 0, h: 0, scrolls: false };
const measure = () => {
  win.scrolls = innerWidth <= 820 && innerHeight < LEAST;
  document.documentElement.classList.toggle('short', win.scrolls);
  win.w = win.scrolls ? document.documentElement.clientWidth : innerWidth;
  win.h = win.scrolls ? LEAST : innerHeight;
};
measure();
addEventListener('resize', measure);
