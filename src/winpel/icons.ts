/* Open-source Windows 11 PNG icons sourced from win11React (MIT License) */
const img = (file: string) =>
  `<img class="w11-icon-img" src="/icons/win11/${file}" alt="" draggable="false" />`;

const svg = (body: string, vb = '0 0 16 16') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" aria-hidden="true">${body}</svg>`;

export const winIcons = {
  // Windows 11 Fluent PNG Application & System Icons
  start: img('start.png'),
  explorer: img('explorer.png'),
  folder: img('folder.png'),
  desktopFolder: img('desktop.png'),
  documentsFolder: img('documents.png'),
  downloadsFolder: img('downloads.png'),
  thisPc: img('thispc.png'),
  recycleBin: img('recyclebin.png'),
  driveC: img('drive.png'),
  driveD: img('drive.png'),
  terminal: img('terminal.png'),
  edge: img('edge.png'),
  pdf: img('pdf.png'),
  notepad: img('notepad.png'),
  textFile: img('text.png'),
  markdownFile: img('markdown.png'),
  settings: img('settings.png'),
  about: img('about.png'),
  projects: img('projects.png'),
  contact: img('contact.png'),

  // 16px Segoe Fluent monochrome system & caption glyphs
  minimize: svg('<path d="M3.5 8h9" stroke="currentColor" stroke-width="1.1"/>'),
  maximize: svg('<rect x="3.5" y="3.5" width="9" height="9" rx="1" fill="none" stroke="currentColor" stroke-width="1.1"/>'),
  restore: svg('<rect x="3" y="5" width="7.5" height="7.5" rx="0.8" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M5.5 3h6.7a.8.8 0 0 1 .8.8v6.7" fill="none" stroke="currentColor" stroke-width="1.1"/>'),
  close: svg('<path d="M4 4l8 8m0-8l-8 8" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>'),
  search: svg('<circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'),
  wifi: svg('<path d="M8 13l1.4-1.7a2 2 0 0 0-2.8 0zM3.8 8.6a6.4 6.4 0 0 1 8.4 0l-1.1 1.4a4.6 4.6 0 0 0-6.2 0zM1.4 5.8a10 10 0 0 1 13.2 0l-1.1 1.4a8.2 8.2 0 0 0-11 0z" fill="currentColor"/>'),
  volume: svg('<path d="M2 6h2.8l3.7-3v10L4.8 10H2zM10.7 5.5a3.8 3.8 0 0 1 0 5M12.4 3.5a6.6 6.6 0 0 1 0 9" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>'),
  battery: svg('<rect x="1.5" y="4.5" width="12" height="7" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x="3.2" y="6.2" width="7.2" height="3.6" rx="0.5" fill="currentColor"/><rect x="14" y="6.6" width="1.2" height="2.8" rx="0.4" fill="currentColor"/>'),
  bluetooth: svg('<path d="M4.5 5l7 6L8 14V2l3.5 3-7 6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"/>'),
  sun: svg('<circle cx="8" cy="8" r="2.8" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>'),
  moon: svg('<path d="M12.8 10.2A5.5 5.5 0 0 1 5.8 3.2a5.5 5.5 0 1 0 7 7z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>'),
  batterySaver: svg('<path d="M8 2.2c2.5 2.4 4.2 5 4.2 7.2a4.2 4.2 0 1 1-8.4 0c0-2.2 1.7-4.8 4.2-7.2z" fill="none" stroke="currentColor" stroke-width="1.3"/>'),
  accessibility: svg('<circle cx="8" cy="3.5" r="1.4" fill="currentColor"/><path d="M3 6.2h10M8 6.2v3.5l-2.4 4.2M8 9.7l2.4 4.2" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>'),
  lock: svg('<rect x="3.2" y="7" width="9.6" height="6.8" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2" fill="none" stroke="currentColor" stroke-width="1.3"/>'),
  power: svg('<path d="M8 1.8v5.5M4.5 4.1a5.2 5.2 0 1 0 7 0" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'),
  restart: svg('<path d="M12.8 8a4.8 4.8 0 1 1-1.4-3.4M12.8 2.6v2.6h-2.6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>'),
  back: svg('<path d="M13 8H3.5M7.5 4L3.5 8l4 4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>'),
  forward: svg('<path d="M3 8h9.5M8.5 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>'),
  up: svg('<path d="M8 13V3.5M4 7.5l4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>'),
  refresh: svg('<path d="M13 8a5 5 0 1 1-1.5-3.5M13 2.5v2.7h-2.7" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>'),
  check: svg('<path d="M3 8.2l3.3 3.3L13 4.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'),
  chevronRight: svg('<path d="M6 3.5l4.5 4.5L6 12.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>'),
  download: svg('<path d="M8 2v8m-3.2-3.2L8 10l3.2-3.2M3 13h10" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>'),
  external: svg('<path d="M9.5 2.5h4v4M13.5 2.5L7.5 8.5M12 9.5v3a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>'),
  user: svg('<circle cx="8" cy="5.5" r="2.6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M3 13.5c.6-2.5 2.5-4 5-4s4.4 1.5 5 4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>'),
  pin: svg('<path d="M5.5 2.5h5l-.8 4.2 1.8 2v1h-7v-1l1.8-2zM8 9.7v4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" stroke-linecap="round"/>'),
};
