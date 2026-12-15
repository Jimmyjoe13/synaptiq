/* Icônes SVG géométriques homogènes (stroke 1.6px, sans dépendance externe). */

const svg = (paths: string, size = 18, extra = '') =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${paths}</svg>`

export const iconBrandMark = (size = 20) =>
  svg(
    `<circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>
     <ellipse cx="12" cy="12" rx="10" ry="4.4" transform="rotate(-24 12 12)"/>
     <ellipse cx="12" cy="12" rx="10" ry="4.4" transform="rotate(36 12 12)" opacity="0.65"/>`,
    size,
  )

export const iconMenu = (size = 18) =>
  svg(`<path d="M4 6.5h16M4 12h11M4 17.5h16"/>`, size)

export const iconSearch = (size = 16) =>
  svg(`<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>`, size)

export const iconClose = (size = 16) =>
  svg(`<path d="M18 6 6 18M6 6l12 12"/>`, size)

export const iconSliders = (size = 18) =>
  svg(`<path d="M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6"/>`, size)

export const iconBrain = (size = 15) =>
  svg(
    `<circle cx="12" cy="12" r="2.5"/><circle cx="5" cy="7" r="1.5"/><circle cx="19" cy="7" r="1.5"/><circle cx="6" cy="18" r="1.5"/><circle cx="18" cy="18" r="1.5"/>
     <path d="m6.3 8.1 3.7 2.6M17.7 8.1 14 10.7M7.2 16.9l3-3.2M16.8 16.9l-3-3.2"/>`,
    size,
  )

export const iconFilter = (size = 15) =>
  svg(`<path d="M3 5h18l-7 8v5l-4 2v-7L3 5Z"/>`, size)

export const iconCopy = (size = 14) =>
  svg(`<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>`, size)

export const iconCheck = (size = 14) =>
  svg(`<path d="M20 6 9 17l-5-5"/>`, size)

export const iconRefresh = (size = 15) =>
  svg(`<path d="M3 12a9 9 0 0 1 15.3-6.3L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.3 6.3L3 16M3 21v-5h5"/>`, size)

export const iconLink = (size = 13) =>
  svg(`<path d="M10 13a5 5 0 0 0 7.5.5l2.5-2.5a5 5 0 0 0-7.1-7.1L11.5 5.3M14 11a5 5 0 0 0-7.5-.5L4 13a5 5 0 0 0 7.1 7.1l1.4-1.4"/>`, size)

export const iconClock = (size = 13) =>
  svg(`<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`, size)

export const iconEye = (size = 13) =>
  svg(`<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>`, size)

export const iconChevronRight = (size = 13) =>
  svg(`<path d="m9 6 6 6-6 6"/>`, size)

export const iconPulse = (size = 16) =>
  svg(`<path d="M2 12h3.5l2.5-6 4 12 2.5-6H22"/>`, size)

export const iconArrowLeft = (size = 15) =>
  svg(`<path d="m15 18-6-6 6-6"/>`, size)

export const iconArrowRight = (size = 15) =>
  svg(`<path d="m9 18 6-6-6-6"/>`, size)

export const iconRadar = (size = 15) =>
  svg(`<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>`, size)

export const iconCamera = (size = 17) =>
  svg(`<path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8Z"/><circle cx="12" cy="13" r="3.5"/>`, size)

export const iconHelp = (size = 17) =>
  svg(`<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.6 2.6 0 0 1 5 .8c0 1.6-2.5 2.1-2.5 3.7"/><circle cx="12" cy="17.2" r="0.8" fill="currentColor" stroke="none"/>`, size)

export const iconSun = (size = 16) =>
  svg(`<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>`, size)

export const iconPlay = (size = 16) =>
  svg(`<polygon points="7 5 19 12 7 19 7 5" fill="currentColor" stroke="none"/>`, size)

export const iconPause = (size = 16) =>
  svg(`<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/>`, size)

export const iconTimeline = (size = 17) =>
  svg(`<circle cx="5" cy="12" r="2"/><circle cx="12" cy="7" r="2"/><circle cx="19" cy="15" r="2"/><path d="m6.7 10.8 3.6-2.6M13.6 8.3l3.9 5.3"/>`, size)

export const iconMaximize = (size = 17) =>
  svg(`<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>`, size)

export const iconShare = (size = 13) =>
  svg(`<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 13.3 7.6 4.4M15.8 6.3l-7.6 4.4"/>`, size)




export const iconSylve = (size = 16) =>
  svg(`<path d="M12 21v-8M12 13c-4 0-6.5-2-6.5-5.2C5.500 5 8 3 12 3s6.500 2 6.500 4.800C18.500 11 16 13 12 13Z M12 17l4-2.500M12 18.500 8.500 16.500"/>`, size)
