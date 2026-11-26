// Neutral line icons (24 x 24 grid, stroke only, no fills, no logos), shared by the generic components
// (engine/generic.mjs: the icon on a shape, a 2D front, a rack front) and the annotations (engine/marks.mjs: icon marks,
// legend swatches). Editors read the same table (window.InfraEngine.ICONS), so a picked icon looks the same everywhere.
export const ICONS = {
  // things (generic components)
  box: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  vm: 'M4 5h16v12H4zM4 8.5h16M7 20h10M12 17v3',
  app: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  service: 'M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1',
  database: 'M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3s-3.1 3-7 3s-7-1.3-7-3 M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6 M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3',
  cloud: 'M7 18.5a4.5 4.5 0 0 1-.5-9a6 6 0 0 1 11.3 1.5a3.8 3.8 0 0 1-.3 7.5z',
  user: 'M12 12a4 4 0 1 0 0-8a4 4 0 1 0 0 8 M4.5 20.5c1-4 4-6 7.5-6s6.5 2 7.5 6',
  globe: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M3 12h18 M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9 M12 3c-2.5 2.5-3.5 5.5-3.5 9s1 6.5 3.5 9',
  // states and notes (annotations)
  info: 'M12 11v6 M12 7.5v.5 M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18',
  warning: 'M12 3.5L21.5 20h-19z M12 10v4.5 M12 17.2v.3',
  check: 'M4.5 12.5l4.5 4.5L19.5 6.5',
  cross: 'M6 6l12 12 M18 6L6 18',
  lock: 'M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3 M12 14.5v2.5',
  shield: 'M12 3l7.5 3v5.5c0 4.6-3.2 8-7.5 9.5c-4.3-1.5-7.5-4.9-7.5-9.5V6z',
  key: 'M8 15.5a3.5 3.5 0 1 0 0-.01 M10.5 13L19 4.5 M16 7.5l2.5 2.5 M14 9.5l2 2',
  clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M12 7v5.5l3.5 2',
  sync: 'M19.5 9A8 8 0 0 0 5 7.5 M4.5 3.5v4h4 M4.5 15A8 8 0 0 0 19 16.5 M19.5 20.5v-4h-4',
  power: 'M12 3v8 M7 6.2a7.5 7.5 0 1 0 10 0',
  flag: 'M5.5 21V4 M5.5 4.5h11l-2.5 4l2.5 4h-11',
  bolt: 'M13 2.5L5 13.5h6l-1 8l8-11h-6z',
};
export const ICON_NAMES = Object.keys(ICONS);
// short names that older files may use
const ALIAS = { db: 'database' };
export const iconName = n => (n == null ? n : ALIAS[n] ?? n);
export const iconPath = n => ICONS[iconName(n)];
