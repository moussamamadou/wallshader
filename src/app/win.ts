/** The window's size, read when it changes. Asking the browser for it between two changes to the page forces a layout. */
export const win = { w: innerWidth, h: innerHeight };
addEventListener('resize', () => {
  win.w = innerWidth;
  win.h = innerHeight;
});
