import { slotOf, type Shape, type Slot } from './store';

export type Overlay = 'lock' | 'home' | 'none';
export interface Device {
  id: string;
  name: string;
  kind: 'iphone' | 'duo' | 'android' | 'tablet' | 'desktop' | 'wide' | 'custom';
  w: number;
  h: number;
  /** Corner radius and bezel, as a share of the short side. */
  corner: number;
  bezel: number;
  /** A folding phone: the radius of the corners along its hinge, and the metal edge outside the black. */
  hinge?: number;
  rim?: number;
  views: { id: Overlay; label: string }[];
  sizes: { name: string; w: number; h: number }[];
}

const VIEWS: Device['views'] = [
  { id: 'lock', label: 'Lock Screen' },
  { id: 'home', label: 'Home Screen' },
  { id: 'none', label: 'Artwork only' },
];

export const DEVICES: Device[] = [
  {
    id: 'iphone',
    name: 'iPhone',
    kind: 'iphone',
    w: 1206,
    h: 2622,
    corner: 0.145,
    bezel: 0.022,
    views: VIEWS,
    sizes: [
      { name: 'iPhone 6.3″', w: 1206, h: 2622 },
      { name: 'iPhone 6.9″', w: 1320, h: 2868 },
      { name: 'iPhone 6.5″', w: 1260, h: 2736 },
      { name: 'iPhone 6.1″', w: 1179, h: 2556 },
      { name: 'iPhone 6.7″', w: 1290, h: 2796 },
    ],
  },
  // Two screens in one phone, each with a wallpaper of its own size. The same height in the hand, so both are drawn to one scale.
  // Proportions are measured from the device drawings in Apple's Human Interface Guidelines: closed, the hinge side is square and the other side round.
  {
    id: 'duo',
    name: 'iPhone Duo, closed',
    kind: 'duo',
    w: 1398,
    h: 2034,
    corner: 0.152,
    hinge: 0.016,
    bezel: 0.0157,
    rim: 0.0125,
    views: VIEWS,
    sizes: [{ name: 'iPhone Duo, closed', w: 1398, h: 2034 }],
  },
  {
    id: 'duo-open',
    name: 'iPhone Duo, open',
    kind: 'duo',
    w: 2670,
    h: 1878,
    corner: 0.105,
    hinge: 0.105,
    bezel: 0.024,
    rim: 0.0055,
    views: VIEWS,
    sizes: [{ name: 'iPhone Duo, open', w: 2670, h: 1878 }],
  },
  {
    id: 'android',
    name: 'Android',
    kind: 'android',
    w: 1080,
    h: 2400,
    corner: 0.085,
    bezel: 0.02,
    views: VIEWS,
    sizes: [
      { name: 'Full HD+', w: 1080, h: 2400 },
      { name: 'QHD+', w: 1440, h: 3120 },
      { name: 'Wide QHD+', w: 1344, h: 2992 },
    ],
  },
  {
    id: 'tablet',
    name: 'Tablet',
    kind: 'tablet',
    w: 2064,
    h: 2752,
    corner: 0.04,
    bezel: 0.035,
    views: VIEWS,
    sizes: [
      { name: '13″ portrait', w: 2064, h: 2752 },
      { name: '11″ portrait', w: 1668, h: 2420 },
      { name: '13″ landscape', w: 2752, h: 2064 },
      { name: 'Android 16:10', w: 2560, h: 1600 },
    ],
  },
  {
    id: 'desktop',
    name: 'Desktop',
    kind: 'desktop',
    w: 3840,
    h: 2160,
    corner: 0.012,
    bezel: 0.012,
    views: [
      { id: 'home', label: 'Bar and dock' },
      { id: 'none', label: 'Artwork only' },
    ],
    sizes: [
      { name: 'Full HD', w: 1920, h: 1080 },
      { name: 'QHD', w: 2560, h: 1440 },
      { name: '4K', w: 3840, h: 2160 },
      { name: '5K', w: 5120, h: 2880 },
      { name: '8K', w: 7680, h: 4320 },
      { name: 'Laptop 16:10', w: 3024, h: 1890 },
    ],
  },
  {
    id: 'wide',
    name: 'Ultrawide',
    kind: 'wide',
    w: 3440,
    h: 1440,
    corner: 0.014,
    bezel: 0.014,
    views: [
      { id: 'home', label: 'Taskbar' },
      { id: 'none', label: 'Artwork only' },
    ],
    sizes: [
      { name: '21:9', w: 3440, h: 1440 },
      { name: '21:9 5K', w: 5120, h: 2160 },
      { name: '32:9', w: 5120, h: 1440 },
    ],
  },
  {
    id: 'custom',
    name: 'Custom',
    kind: 'custom',
    w: 2000,
    h: 2000,
    corner: 0,
    bezel: 0,
    views: [{ id: 'none', label: 'Artwork only' }],
    sizes: [],
  },
];

/** Area the system draws text over: centre, half size, and whether it runs across x instead of y. */
export const zoneOf = (d: Device): [number, number, number] => {
  if (d.kind === 'desktop') return [0.02, 0.07, 0];
  if (d.kind === 'wide') return [0.98, 0.07, 0];
  if (d.kind === 'tablet') return [0.16, 0.12, 0];
  if (d.kind === 'custom') return [0.2, 0.2, 0];
  if (d.kind === 'duo') return [0.19, 0.17, 0];
  // The same picture sits behind the Lock and Home Screens, so what is darkened never depends on which one is being looked at.
  return d.kind === 'android' ? [0.225, 0.19, 0] : [0.165, 0.13, 0];
};
/** Where the clock or the bar itself stands, for judging whether it can be read. */
export const clockOf = (d: Device, view: Overlay): [y: number, half: number, left?: number, right?: number] => {
  if (d.kind === 'desktop') return [0.015, 0.02];
  if (d.kind === 'wide') return [0.975, 0.02];
  if (d.kind === 'custom') return [0.2, 0.2];
  if (view === 'home') return [0.035, 0.02];
  if (d.kind === 'duo') return d.w < d.h ? [0.19, 0.1, 0.2, 0.8] : [0.19, 0.1, 0.34, 0.66];
  return d.kind === 'android' ? [0.23, 0.115, 0.07, 0.48] : [0.155, 0.07, 0.2, 0.8];
};
export const slotOfDevice = (d: Device): Slot => slotOf(d.w / d.h);
export const shapeOfDevice = (d: Device): Shape => (d.w < d.h ? 'tall' : 'wide');

const span = (cls: string, n: number) => Array.from({ length: n }, () => `<i class="${cls}"></i>`).join('');
/** Plain drawn apps, each with its own mark, name and colour, so the screens look lived in without borrowing anyone's icons. */
const CREAM = '#f3efe6',
  INK = '#1d1e22',
  SUN = '#f4b63f',
  RED = '#e2503f',
  LEAF = '#3f9b63',
  SKY = '#4c9be8',
  PLUM = '#7a52c7',
  ROSE = '#f3a6b4',
  SLATE = '#51616f';
const APPS: [name: string, tile: string, path: string][] = [
  [
    'Weather',
    SKY,
    'M12 5v2M12 17v2M5 12h2M17 12h2M7 7l1.4 1.4M15.600 15.600L17 17M17 7l-1.400 1.400M8.400 15.600L7 17M12 9.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 0 0 0-5',
  ],
  ['Mail', CREAM, 'M5 8h14v9H5zM5 8l7 5.500L19 8'],
  ['Garden', LEAF, 'M6 18C6 10 10 6 18 6c0 8-4 12-12 12zM6 18l7-7'],
  ['Photos', INK, 'M4 17l5-8 4 6 2-3 5 5zM16 7.500h.01'],
  ['Notes', SUN, 'M7 5h10v14H7zM9.500 9h5M9.500 12h5M9.500 15h3'],
  ['Clock', CREAM, 'M12 5a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM12 8.500V12l2.500 2'],
  [
    'Maps',
    ROSE,
    'M12 20c4-4.500 6-7.500 6-10a6 6 0 0 0-12 0c0 2.500 2 5.500 6 10zM12 8.200a1.800 1.800 0 1 0 0 3.600a1.800 1.800 0 0 0 0-3.600',
  ],
  ['Money', PLUM, 'M6 19V11M12 19V5M18 19v-6'],
  ['Diary', RED, 'M5 7h14v12H5zM5 11h14M9 5v3M15 5v3'],
  ['Books', SLATE, 'M12 7c-2-1.500-4.500-2-7-2v12c2.500 0 5 .5 7 2c2-1.500 4.500-2 7-2V5c-2.500 0-5 .5-7 2zM12 7v12'],
  ['Shop', CREAM, 'M6 9h12l1 10H5zM9 9a3 3 0 0 1 6 0'],
  [
    'Health',
    ROSE,
    'M12 19C6 14.500 4.500 12 4.500 9.500A3.700 3.700 0 0 1 12 8a3.700 3.700 0 0 1 7.500 1.500C19.500 12 18 14.500 12 19z',
  ],
  ['Camera', INK, 'M4 8h4l1.500-2.500h5L16 8h4v11H4zM12 10.500a3 3 0 1 0 0 6a3 3 0 0 0 0-6'],
  ['Travel', SUN, 'M4 14l16-8-5 13-3-6zM12 13l8-7'],
  ['Home', LEAF, 'M4 12l8-7 8 7M6.500 10v9h11v-9M10.500 19v-5h3v5'],
  ['Games', RED, 'M7 8h10a4 4 0 0 1 0 9c-2 0-2.500-2-5-2s-3 2-5 2a4 4 0 0 1 0-9zM8 11v3M6.500 12.500h3M16 12.500h.01'],
  ['Phone', LEAF, 'M7 5l3 1 1 4-2 1.500c1 2 2 3 4 4l1.500-2 4 1 .5 3.500c-7 1.500-14-6-12-13z'],
  ['Web', SKY, 'M12 5a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM5 12h14M12 5c-4 4-4 10 0 14M12 5c4 4 4 10 0 14'],
  ['Chat', CREAM, 'M5 6h14v9h-8l-4 4v-4H5z'],
  [
    'Music',
    INK,
    'M9.500 17V7l8-1.500v9.500M9.500 17a2 2 0 1 1-4 0a2 2 0 0 1 4 0zM17.500 15a2 2 0 1 1-4 0a2 2 0 0 1 4 0z',
  ],
];
const mark = (i: number) => `<svg viewBox="0 0 24 24"><path d="${APPS[i % APPS.length][2]}"/></svg>`;
const apps = (n: number, from = 0, named = false) =>
  Array.from({ length: n }, (_, k) => {
    const i = (k + from) % APPS.length,
      [name, tile] = APPS[i];
    return `<i class="app" style="background:${tile};color:${tile === CREAM || tile === SUN || tile === ROSE ? '#17150f' : '#fff'}">${mark(i)}${named ? `<span>${name}</span>` : ''}</i>`;
  }).join('');
const knobs = `<i class="knob"><svg viewBox="0 0 24 24"><path d="M8 4h8v3l-2 3v10h-4V10L8 7zM12 12v2"/></svg></i><i class="knob"><svg viewBox="0 0 24 24"><path d="M4 8h4l1.500-2.500h5L16 8h4v11H4zM12 10.500a3 3 0 1 0 0 6a3 3 0 0 0 0-6"/></svg></i>`;
/** Signal, Wi-Fi and battery in one ring, the way a folding iPhone gathers them. */
const signal = `<svg class="signal" viewBox="0 0 44 44"><path d="M9.200 36.500A19 19 0 1 1 34.800 36.500M14 19.500a11.500 11.500 0 0 1 16 0M17.200 23.200a7 7 0 0 1 9.600 0M20.300 26.700a2.600 2.600 0 0 1 3.400 0"/><path class="pips" d="M14.500 39.300h.01M19.500 41h.01M24.500 41h.01M29.500 39.300h.01"/></svg>`;
const now = () => new Date();
const clock = () => {
  const d = now();
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const day = () => now().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const status = `<div class="os-status"><b>${clock()}</b><span><i class="bars"></i><i class="batt"></i></span></div>`;

/** Generic system furniture drawn in CSS: enough to judge a wallpaper, no imitation of real app icons. */
export function overlayHTML(d: Device, view: Overlay): string {
  if (view === 'none') return '';
  switch (d.kind) {
    case 'iphone':
      return view === 'lock'
        ? `<div class="os ios"><i class="island"></i><div class="day">${day()}</div><div class="time">${clock()}</div>
           <div class="mini"><i class="ring">${mark(6)}</i><p><b>Morning walk</b><br/>8:30, by the river</p></div>
           <div class="corner">${knobs}</div><i class="homebar"></i></div>`
        : `<div class="os ios home"><i class="island"></i>${status}<div class="widgets"><div class="wd"><b>${now().getDate()}</b><span>${now().toLocaleDateString(undefined, { weekday: 'long' })}</span></div><div class="wd tone"><b>21°</b><span>Clear until ten</span></div></div>
           <div class="grid">${apps(16, 0, true)}</div><div class="dockrow">${apps(4, 16)}</div><i class="homebar"></i></div>`;
    case 'duo': {
      // Camera, time, status and dock stand along the right edge, as in Apple's layout drawings. The clock sits top centre, where Apple shows it on the open screen held upright.
      const shut = d.w < d.h,
        cam = shut ? '<i class="cam"></i>' : '',
        fold = shut ? 'shut' : 'opened';
      return view === 'lock'
        ? `<div class="os duo ${fold}"><div class="side">${cam}${signal}</div><div class="day">${day()}</div><div class="time">${clock()}</div>
           <div class="mini"><i class="ring">${mark(6)}</i><p><b>Morning walk</b><br/>8:30, by the river</p></div>
           <div class="corner">${knobs}</div><i class="homebar"></i></div>`
        : `<div class="os duo home ${fold}"><div class="side">${cam}<b>${clock()}</b>${signal}</div><div class="widgets"><div class="wd tone"><b>21°</b><span>Clear until ten</span><em>Weather</em></div><div class="wd"><b>${now().getDate()}</b><span>${now().toLocaleDateString(undefined, { weekday: 'long' })}</span><em>Diary</em></div></div>
           <div class="grid">${apps(shut ? 14 : 10, 0, true)}</div>${shut ? '' : `<div class="grid next">${apps(6, 10, true)}</div>`}
           <div class="dockrow">${apps(4, 16)}</div><i class="find"><svg viewBox="0 0 24 24"><path d="M10.500 5a5.500 5.500 0 1 0 0 11a5.500 5.500 0 0 0 0-11M14.500 14.500L19 19"/></svg></i><i class="pages"></i></div>`;
    }
    case 'android':
      return view === 'lock'
        ? `<div class="os droid"><i class="punch"></i>${status}<div class="stack">${clock()
            .split(':')
            .map((p) => `<span>${p.padStart(2, '0')}</span>`)
            .join('')}</div><div class="day">${day()}</div><i class="homebar"></i></div>`
        : `<div class="os droid home"><i class="punch"></i>${status}<div class="glance">${day()}</div><div class="grid">${apps(8, 0, true)}</div><div class="dockrow">${apps(4, 16)}</div><div class="search"></div><i class="homebar"></i></div>`;
    case 'tablet':
      return view === 'lock'
        ? `<div class="os pad"><div class="day">${day()}</div><div class="time">${clock()}</div><i class="homebar"></i></div>`
        : `<div class="os pad home">${status}<div class="grid">${apps(12, 0, true)}</div><div class="dockrow">${apps(7, 13)}</div></div>`;
    case 'desktop':
      return `<div class="os mac"><div class="menubar"><b>Studio</b><span>File</span><span>Edit</span><span>View</span><span>Window</span><em>${clock()}</em></div><div class="files">${span('file', 3)}</div><div class="dockrow">${apps(9, 11)}</div></div>`;
    case 'wide':
      return `<div class="os pc"><div class="files">${span('file', 4)}</div><div class="taskbar">${apps(7, 13)}<em>${clock()}</em></div></div>`;
    default:
      return '';
  }
}
