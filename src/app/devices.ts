import type { Shape } from './store';

export type Overlay = 'lock' | 'home' | 'none';
export interface Device {
  id: string;
  name: string;
  kind: 'iphone' | 'android' | 'tablet' | 'desktop' | 'wide' | 'custom';
  w: number;
  h: number;
  /** Corner radius and bezel, as a share of the short side. */
  corner: number;
  bezel: number;
  views: { id: Overlay; label: string }[];
  sizes: { name: string; w: number; h: number }[];
}

const VIEWS: Device['views'] = [{ id: 'lock', label: 'Lock Screen' }, { id: 'home', label: 'Home Screen' }, { id: 'none', label: 'Artwork only' }];

export const DEVICES: Device[] = [
  {
    id: 'iphone', name: 'iPhone', kind: 'iphone', w: 1206, h: 2622, corner: 0.145, bezel: 0.022, views: VIEWS,
    sizes: [
      { name: 'iPhone 6.3″', w: 1206, h: 2622 }, { name: 'iPhone 6.9″', w: 1320, h: 2868 }, { name: 'iPhone 6.5″', w: 1260, h: 2736 },
      { name: 'iPhone 6.1″', w: 1179, h: 2556 }, { name: 'iPhone 6.7″', w: 1290, h: 2796 },
    ],
  },
  {
    id: 'android', name: 'Android', kind: 'android', w: 1080, h: 2400, corner: 0.085, bezel: 0.02, views: VIEWS,
    sizes: [{ name: 'Full HD+', w: 1080, h: 2400 }, { name: 'QHD+', w: 1440, h: 3120 }, { name: 'Wide QHD+', w: 1344, h: 2992 }],
  },
  {
    id: 'tablet', name: 'Tablet', kind: 'tablet', w: 2064, h: 2752, corner: 0.04, bezel: 0.035, views: VIEWS,
    sizes: [{ name: '13″ portrait', w: 2064, h: 2752 }, { name: '11″ portrait', w: 1668, h: 2420 }, { name: '13″ landscape', w: 2752, h: 2064 }, { name: 'Android 16:10', w: 2560, h: 1600 }],
  },
  {
    id: 'desktop', name: 'Desktop', kind: 'desktop', w: 3840, h: 2160, corner: 0.012, bezel: 0.012,
    views: [{ id: 'home', label: 'Bar and dock' }, { id: 'none', label: 'Artwork only' }],
    sizes: [
      { name: 'Full HD', w: 1920, h: 1080 }, { name: 'QHD', w: 2560, h: 1440 }, { name: '4K', w: 3840, h: 2160 },
      { name: '5K', w: 5120, h: 2880 }, { name: '8K', w: 7680, h: 4320 }, { name: 'Laptop 16:10', w: 3024, h: 1890 },
    ],
  },
  {
    id: 'wide', name: 'Ultrawide', kind: 'wide', w: 3440, h: 1440, corner: 0.014, bezel: 0.014,
    views: [{ id: 'home', label: 'Taskbar' }, { id: 'none', label: 'Artwork only' }],
    sizes: [{ name: '21:9', w: 3440, h: 1440 }, { name: '21:9 5K', w: 5120, h: 2160 }, { name: '32:9', w: 5120, h: 1440 }],
  },
  {
    id: 'custom', name: 'Custom', kind: 'custom', w: 2000, h: 2000, corner: 0, bezel: 0,
    views: [{ id: 'none', label: 'Artwork only' }], sizes: [],
  },
];

/** Area the system draws text over: centre, half size, and whether it runs across x instead of y. */
export const zoneOf = (d: Device, view: Overlay): [number, number, number] => {
  if (d.kind === 'desktop') return [0.02, 0.07, 0];
  if (d.kind === 'wide') return [0.98, 0.07, 0];
  if (d.kind === 'tablet') return [0.16, 0.12, 0];
  if (d.kind === 'custom') return [0.2, 0.2, 0];
  return view === 'home' ? [0.22, 0.24, 0] : [0.17, 0.13, 0];
};
/** Where the clock or the bar itself stands, for judging whether it can be read. */
export const clockOf = (d: Device, view: Overlay): [number, number] => {
  if (d.kind === 'desktop') return [0.015, 0.02];
  if (d.kind === 'wide') return [0.975, 0.02];
  if (d.kind === 'custom') return [0.2, 0.2];
  if (view === 'home') return [0.035, 0.02];
  return d.kind === 'android' ? [0.22, 0.13] : [0.155, 0.07];
};
export const shapeOfDevice = (d: Device): Shape => (d.w < d.h ? 'tall' : 'wide');

const span = (cls: string, n: number) => Array.from({ length: n }, () => `<i class="${cls}"></i>`).join('');
/** Plain drawn marks, so the screens look lived in without borrowing anyone's icons. */
const GLYPHS = [
  'M12 5v2M12 17v2M5 12h2M17 12h2M7 7l1.4 1.4M15.600 15.600L17 17M17 7l-1.400 1.400M8.400 15.600L7 17M12 9.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 0 0 0-5',
  'M5 8h14v9H5zM5 8l7 5.500L19 8', 'M6 18C6 10 10 6 18 6c0 8-4 12-12 12zM6 18l7-7', 'M9.500 17V7l8-1.500v9.500M9.500 17a2 2 0 1 1-4 0a2 2 0 0 1 4 0zM17.500 15a2 2 0 1 1-4 0a2 2 0 0 1 4 0z',
  'M7 5h10v14H7zM9.500 9h5M9.500 12h5M9.500 15h3', 'M4 17l5-8 4 6 2-3 5 5zM16 7.500h.01', 'M12 5a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM12 8.500V12l2.500 2',
  'M12 20c4-4.500 6-7.500 6-10a6 6 0 0 0-12 0c0 2.500 2 5.500 6 10zM12 8.200a1.800 1.800 0 1 0 0 3.600a1.800 1.800 0 0 0 0-3.600', 'M5 6h14v9h-8l-4 4v-4H5z', 'M6 19V11M12 19V5M18 19v-6',
];
const glyph = (i: number) => `<svg viewBox="0 0 24 24"><path d="${GLYPHS[i % GLYPHS.length]}"/></svg>`;
const apps = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `<i class="app">${glyph(i + from)}</i>`).join('');
const knobs = `<i class="knob"><svg viewBox="0 0 24 24"><path d="M8 4h8v3l-2 3v10h-4V10L8 7zM12 12v2"/></svg></i><i class="knob"><svg viewBox="0 0 24 24"><path d="M4 8h4l1.500-2.500h5L16 8h4v11H4zM12 10.500a3 3 0 1 0 0 6a3 3 0 0 0 0-6"/></svg></i>`;
const now = () => new Date();
const clock = () => { const d = now(); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
const day = () => now().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const status = `<div class="os-status"><b>${clock()}</b><span><i class="bars"></i><i class="batt"></i></span></div>`;

/** Generic system furniture drawn in CSS: enough to judge a wallpaper, no imitation of real app icons. */
export function overlayHTML(d: Device, view: Overlay): string {
  if (view === 'none') return '';
  switch (d.kind) {
    case 'iphone':
      return view === 'lock'
        ? `<div class="os ios"><i class="island"></i><div class="day">${day()}</div><div class="time">${clock()}</div>
           <div class="mini"><i class="ring">${glyph(7)}</i><p><b>Morning walk</b><br/>8:30, by the river</p></div>
           <div class="corner">${knobs}</div><i class="homebar"></i></div>`
        : `<div class="os ios home"><i class="island"></i>${status}<div class="widgets"><div class="wd"><b>${now().getDate()}</b><span>${now().toLocaleDateString(undefined, { weekday: 'long' })}</span></div><div class="wd tone"><b>21°</b><span>Clear until ten</span></div></div>
           <div class="grid">${apps(16)}</div><div class="dockrow">${apps(4, 6)}</div><i class="homebar"></i></div>`;
    case 'android':
      return view === 'lock'
        ? `<div class="os droid"><i class="punch"></i>${status}<div class="stack">${clock().split(':').map((p) => `<span>${p.padStart(2, '0')}</span>`).join('')}</div><div class="day">${day()}</div><i class="homebar"></i></div>`
        : `<div class="os droid home"><i class="punch"></i>${status}<div class="glance">${day()}</div><div class="grid">${apps(8)}</div><div class="dockrow">${apps(4, 8)}</div><div class="search"></div><i class="homebar"></i></div>`;
    case 'tablet':
      return view === 'lock'
        ? `<div class="os pad"><div class="day">${day()}</div><div class="time">${clock()}</div><i class="homebar"></i></div>`
        : `<div class="os pad home">${status}<div class="grid">${apps(18)}</div><div class="dockrow">${apps(7, 3)}</div></div>`;
    case 'desktop':
      return `<div class="os mac"><div class="menubar"><b>Studio</b><span>File</span><span>Edit</span><span>View</span><span>Window</span><em>${clock()}</em></div><div class="files">${span('file', 3)}</div><div class="dockrow">${apps(9)}</div></div>`;
    case 'wide':
      return `<div class="os pc"><div class="files">${span('file', 4)}</div><div class="taskbar">${apps(7)}<em>${clock()}</em></div></div>`;
    default: return '';
  }
}
