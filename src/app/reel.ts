/**
 * Text that changes without being laid out or painted again. Every value is written once, one under another, on a
 * strip behind a window one line high. Changing the value slides the strip, which the compositor does by itself.
 */
export function reel(el: HTMLElement, values: string[]): (i: number) => void {
  const strip = document.createElement('i');
  strip.textContent = values.join('\n');
  el.classList.add('reel');
  el.setAttribute('aria-hidden', 'true');
  el.replaceChildren(strip);
  let at = 0;
  return (i) => {
    if (i !== at) {
      at = i;
      strip.style.transform = `translateY(${(-100 * i) / values.length}%)`;
    }
  };
}
