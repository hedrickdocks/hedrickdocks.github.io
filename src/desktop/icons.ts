const svg = (body: string, vb = '0 0 64 64') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" aria-hidden="true">${body}</svg>`;

export const icons = {
  logo: svg(
    '<circle cx="32" cy="32" r="30" fill="#E95420"/><circle cx="32" cy="32" r="21" fill="none" stroke="#fff" stroke-width="5"/><path d="M26 44V20h9a8 8 0 0 1 0 16h-9" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>',
  ),
  files: svg(
    '<path d="M6 16a5 5 0 0 1 5-5h13l6 6h23a5 5 0 0 1 5 5v4H6z" fill="#b8431c"/><rect x="6" y="21" width="52" height="34" rx="5" fill="#e95420"/><rect x="6" y="21" width="52" height="5" rx="2" fill="#fff" opacity=".18"/>',
  ),
  folder: svg(
    '<path d="M6 16a5 5 0 0 1 5-5h13l6 6h23a5 5 0 0 1 5 5v4H6z" fill="#8c8c8c"/><rect x="6" y="21" width="52" height="34" rx="5" fill="#a9a9a9"/><rect x="6" y="21" width="52" height="5" rx="2" fill="#fff" opacity=".25"/><path d="M6 21h52" stroke="#e95420" stroke-width="3"/>',
  ),
  home: svg(
    '<path d="M6 16a5 5 0 0 1 5-5h13l6 6h23a5 5 0 0 1 5 5v4H6z" fill="#8c8c8c"/><rect x="6" y="21" width="52" height="34" rx="5" fill="#a9a9a9"/><path d="M6 21h52" stroke="#e95420" stroke-width="3"/><path d="M32 29l-10 9h3v9h5v-6h4v6h5v-9h3z" fill="#fff"/>',
  ),
  terminal: svg(
    '<rect x="6" y="9" width="52" height="46" rx="7" fill="#2b2b2b"/><path d="M6 16a7 7 0 0 1 7-7h38a7 7 0 0 1 7 7v2H6z" fill="#444"/><path d="M16 29l8 6-8 6" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M29 43h14" stroke="#e95420" stroke-width="3.5" stroke-linecap="round"/>',
  ),
  about: svg(
    '<circle cx="32" cy="32" r="27" fill="#77216F"/><circle cx="32" cy="26" r="9" fill="#fff"/><path d="M15 48c3-9 10-13 17-13s14 4 17 13a26 26 0 0 1-34 0z" fill="#fff"/>',
  ),
  projects: svg(
    '<rect x="7" y="7" width="50" height="50" rx="11" fill="#3584e4"/><path d="M25 22L15 32l10 10M39 22l10 10-10 10" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M35 18l-6 28" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".85"/>',
  ),
  resume: svg(
    '<path d="M14 6h26l12 12v38a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3z" fill="#f6f5f4"/><path d="M40 6v12h12z" fill="#d6d1cd"/><rect x="11" y="38" width="30" height="12" rx="2" fill="#c01c28"/><text x="26" y="47.5" font-family="Ubuntu,sans-serif" font-size="9" font-weight="700" fill="#fff" text-anchor="middle">PDF</text><path d="M18 18h14M18 24h26M18 30h26" stroke="#9a9996" stroke-width="2.5" stroke-linecap="round"/>',
  ),
  contact: svg(
    '<rect x="6" y="13" width="52" height="38" rx="6" fill="#26a269"/><path d="M8 17l24 19 24-19" stroke="#fff" stroke-width="3.5" fill="none" stroke-linejoin="round"/>',
  ),
  text: svg(
    '<path d="M14 6h26l12 12v38a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3z" fill="#f6f5f4"/><path d="M40 6v12h12z" fill="#d6d1cd"/><path d="M18 24h28M18 31h28M18 38h28M18 45h18" stroke="#77767b" stroke-width="2.5" stroke-linecap="round"/><rect x="11" y="6" width="5" height="53" fill="#e95420" opacity=".9"/>',
  ),
  markdown: svg(
    '<path d="M14 6h26l12 12v38a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3z" fill="#f6f5f4"/><path d="M40 6v12h12z" fill="#d6d1cd"/><rect x="15" y="30" width="34" height="18" rx="3" fill="#3584e4"/><path d="M19 44v-10l4 5 4-5v10M38 34v9m-4-3l4 4 4-4" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  ),
  trash: svg(
    '<path d="M16 20h32l-3 34a4 4 0 0 1-4 4H23a4 4 0 0 1-4-4z" fill="#a9a9a9"/><rect x="12" y="13" width="40" height="7" rx="3" fill="#8c8c8c"/><rect x="26" y="8" width="12" height="6" rx="2" fill="#8c8c8c"/>',
  ),
  apps: svg(
    [0, 1, 2]
      .flatMap((r) => [0, 1, 2].map((c) => `<circle cx="${18 + c * 14}" cy="${18 + r * 14}" r="4.2" fill="#fff"/>`))
      .join(''),
  ),
  settings: svg(
    '<rect x="7" y="7" width="50" height="50" rx="12" fill="#5e5c64"/><circle cx="32" cy="32" r="9.5" fill="none" stroke="#fff" stroke-width="5"/><path d="M32 14v5M32 45v5M14 32h5M45 32h5M19.3 19.3l3.5 3.5M41.2 41.2l3.5 3.5M44.7 19.3l-3.5 3.5M22.8 41.2l-3.5 3.5" stroke="#fff" stroke-width="4.6" stroke-linecap="round"/>',
  ),

  wifi: svg('<path d="M8 13.5l1.6-2a2 2 0 0 0-3.2 0zM3.4 8.6a7 7 0 0 1 9.2 0l-1.3 1.6a5 5 0 0 0-6.6 0zM.8 5.4a11 11 0 0 1 14.4 0l-1.3 1.6a9 9 0 0 0-11.8 0z" fill="currentColor"/>', '0 0 16 16'),
  volume: svg('<path d="M2 6h3l4-3v10l-4-3H2zM11 5.5a4 4 0 0 1 0 5M12.8 3.5a7 7 0 0 1 0 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>', '0 0 16 16'),
  battery: svg('<rect x="1.5" y="4.5" width="12" height="7" rx="1.5" fill="none" stroke="currentColor"/><rect x="3" y="6" width="7.5" height="4" fill="currentColor"/><rect x="14" y="6.5" width="1.5" height="3" rx=".5" fill="currentColor"/>', '0 0 16 16'),
  power: svg('<path d="M8 1.5v6M4.4 4a5.5 5.5 0 1 0 7.2 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>', '0 0 16 16'),
  chevronDown: svg('<path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>', '0 0 16 16'),
  back: svg('<path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>', '0 0 16 16'),
  forward: svg('<path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>', '0 0 16 16'),
  minimize: svg('<path d="M4 8.5h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>', '0 0 16 16'),
  maximize: svg('<rect x="4" y="4" width="8" height="8" rx="1" fill="none" stroke="currentColor" stroke-width="1.5"/>', '0 0 16 16'),
  restore: svg('<rect x="3.5" y="5.5" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M6 3.5h5.5a1 1 0 0 1 1 1V10" fill="none" stroke="currentColor" stroke-width="1.4"/>', '0 0 16 16'),
  close: svg('<path d="M4.5 4.5l7 7m0-7l-7 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>', '0 0 16 16'),
  search: svg('<circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>', '0 0 16 16'),
  lock: svg('<rect x="3" y="7" width="10" height="7.5" rx="1.5" fill="currentColor"/><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/>', '0 0 16 16'),
  logout: svg('<path d="M6 2.5H3.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1H6M10 5l3 3-3 3M13 8H6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>', '0 0 16 16'),
  restart: svg('<path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5V5h-2.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>', '0 0 16 16'),
  external: svg('<path d="M9 2.5h4.5V7M13.5 2.5L7 9M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>', '0 0 16 16'),
  download: svg('<path d="M8 2v8m-3.5-3.5L8 10l3.5-3.5M3 13.5h10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>', '0 0 16 16'),
  print: svg('<path d="M4.5 6V2.5h7V6M4.5 11.5h-2v-5h11v5h-2M4.5 9.5h7v4h-7z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>', '0 0 16 16'),
  gear: svg('<circle cx="8" cy="8" r="2.3" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>', '0 0 16 16'),
  check: svg('<path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>', '0 0 16 16'),
  pin: svg('<path d="M5 2.5h6l-1 4.5 2 2v1H4v-1l2-2zM8 10v4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/>', '0 0 16 16'),
};

export type IconName = keyof typeof icons;
