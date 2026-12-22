/** Icons on a 24 px grid, 1.75 px stroke. Electrical ones follow IEC 60617 symbols. */
const PATHS = {
  // IEC symbols
  inverter: '<rect x="3" y="3" width="18" height="18"/><path d="M21 3 3 21M6 7h5M6 10h5M13 17c1-2.2 2-2.2 3 0s2 2.2 3 0"/>',
  battery: '<path d="M2 12h7M9 5v14M13 9v6M13 12h9"/>',
  pv: '<rect x="4" y="5" width="16" height="14"/><path d="m4 9 5 3-5 3M9 2l2 2M14 2l2 2"/>',
  earth: '<path d="M12 3v9M4 12h16M7 16h10M10 20h4"/>',
  contact: '<path d="M2 16h5M17 16h5M7 16l9-6"/><circle cx="17" cy="16" r="1"/>',
  house: '<path d="M3 11 12 4l9 7M6 9v11h12V9M10 20v-6h4v6"/>',
  grid: '<circle cx="12" cy="12" r="9"/><path d="M6.5 12c2-4 3.5-4 5.5 0s3.5 4 5.5 0"/>',
  // Tools
  wire: '<path d="M4 20c0-7 4-3 8-8s1-8 8-8"/><circle cx="4" cy="20" r="1.5"/><circle cx="20" cy="4" r="1.5"/>',
  probe: '<path d="m3 21 7-7M9 11l4 4 7-7a2.8 2.8 0 0 0-4-4z"/>',
  meter: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 5h8v5H8z"/><circle cx="12" cy="16" r="3"/><path d="m12 16 1.5-2"/>',
  curve: '<path d="M3 3v18h18M5 8h8c4 0 5 5 5 12"/>',
  undo: '<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>',
  zoomIn: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m21 21-5.5-5.5M10.5 7.5v6M7.5 10.5h6"/>',
  zoomOut: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m21 21-5.5-5.5M7.5 10.5h6"/>',
  soundOn: '<path d="M4 9v6h4l5 4V5L8 9zM16 9c1.5 1.8 1.5 4.2 0 6M19 6.5c3 3.2 3 7.8 0 11"/>',
  soundOff: '<path d="M4 9v6h4l5 4V5L8 9zM17 9.5l5 5M22 9.5l-5 5"/>',
  theme: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17M12 7l5-1M12 11h8M12 15l7 1"/>',
  help: '<rect x="2" y="6" width="20" height="12" rx="1.5"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  lab: '<path d="M4 3h16v18H4zM8 8h8M8 12h8M8 16h5"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  close: '<path d="m5 5 14 14M19 5 5 19"/>',
  task: '<path d="M4 4h16v16H4zM8 9l1.5 1.5L12 8M14 9.5h3M8 15l1.5 1.5L12 14M14 15.5h3"/>',
  site: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  hint: '<path d="M9 18h6M10 21h4M8 14.5a6 6 0 1 1 8 0V16H8z"/>',
  // Status, one shape each
  hazard: '<path d="M12 2.5 22.5 21h-21zM12 9v6M12 18h.01"/>',
  fault: '<path d="M8 2.5h8L21.5 8v8L16 21.5H8L2.5 16V8zM8.5 8.5l7 7M15.5 8.5l-7 7"/>',
  warning: '<path d="M12 2 22 12 12 22 2 12zM12 8v5M12 16h.01"/>',
  info: '<circle cx="12" cy="12" r="9.5"/><path d="M12 11v6M12 7.5h.01"/>',
  good: '<rect x="3" y="3" width="18" height="18"/><path d="m7.5 12.5 3 3 6-7"/>',
} as const;
export type IconName = keyof typeof PATHS;

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  svg.innerHTML = PATHS[name];
  return svg;
}
