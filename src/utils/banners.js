// Built-in SVG geometric banners (zero external dependencies, always crisp, never 404)
const svgDataUri = (svg) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

export const BUILTIN_BANNERS = [
  {
    id: 'cobalt-grid',
    name: 'Cobalt Academic',
    url: svgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="320" viewBox="0 0 800 320">
        <defs><linearGradient id="g1" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#1e3a8a"/><stop offset="100%" stop-color="#2563eb"/></linearGradient></defs>
        <rect width="800" height="320" fill="url(#g1)"/>
        <circle cx="680" cy="60" r="140" fill="#ffffff" fill-opacity="0.07"/>
        <circle cx="720" cy="260" r="95" fill="#ffffff" fill-opacity="0.05"/>
        <path d="M0 240 L260 120 L520 220 L800 90 L800 320 L0 320 Z" fill="#0f172a" fill-opacity="0.16"/>
      </svg>`
    ),
  },
  {
    id: 'emerald-study',
    name: 'Emerald Archive',
    url: svgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="320" viewBox="0 0 800 320">
        <defs><linearGradient id="g2" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#064e3b"/><stop offset="100%" stop-color="#059669"/></linearGradient></defs>
        <rect width="800" height="320" fill="url(#g2)"/>
        <rect x="520" y="-40" width="240" height="240" rx="28" transform="rotate(20 640 80)" fill="#ffffff" fill-opacity="0.08"/>
        <rect x="610" y="120" width="180" height="180" rx="20" transform="rotate(-15 700 210)" fill="#ffffff" fill-opacity="0.06"/>
      </svg>`
    ),
  },
  {
    id: 'slate-minimal',
    name: 'Slate Minimal',
    url: svgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="320" viewBox="0 0 800 320">
        <defs><linearGradient id="g3" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#1e293b"/><stop offset="100%" stop-color="#475569"/></linearGradient></defs>
        <rect width="800" height="320" fill="url(#g3)"/>
        <line x1="0" y1="80" x2="800" y2="80" stroke="#ffffff" stroke-opacity="0.06" stroke-width="1"/>
        <line x1="0" y1="160" x2="800" y2="160" stroke="#ffffff" stroke-opacity="0.06" stroke-width="1"/>
        <line x1="0" y1="240" x2="800" y2="240" stroke="#ffffff" stroke-opacity="0.06" stroke-width="1"/>
        <circle cx="640" cy="160" r="110" fill="#ffffff" fill-opacity="0.06"/>
      </svg>`
    ),
  },
  {
    id: 'indigo-horizon',
    name: 'Indigo Horizon',
    url: svgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="320" viewBox="0 0 800 320">
        <defs><linearGradient id="g4" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#312e81"/><stop offset="100%" stop-color="#4f46e5"/></linearGradient></defs>
        <rect width="800" height="320" fill="url(#g4)"/>
        <polygon points="500,320 680,60 800,220 800,320" fill="#ffffff" fill-opacity="0.08"/>
        <polygon points="360,320 560,120 740,320" fill="#ffffff" fill-opacity="0.05"/>
      </svg>`
    ),
  },
  {
    id: 'amber-library',
    name: 'Amber Library',
    url: svgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="320" viewBox="0 0 800 320">
        <defs><linearGradient id="g5" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#78350f"/><stop offset="100%" stop-color="#d97706"/></linearGradient></defs>
        <rect width="800" height="320" fill="url(#g5)"/>
        <circle cx="700" cy="160" r="160" fill="#ffffff" fill-opacity="0.08"/>
        <circle cx="580" cy="40" r="80" fill="#ffffff" fill-opacity="0.06"/>
      </svg>`
    ),
  },
  {
    id: 'teal-circuit',
    name: 'Teal Systems',
    url: svgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="320" viewBox="0 0 800 320">
        <defs><linearGradient id="g6" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#134e4a"/><stop offset="100%" stop-color="#0d9488"/></linearGradient></defs>
        <rect width="800" height="320" fill="url(#g6)"/>
        <circle cx="620" cy="110" r="9" fill="#ffffff" fill-opacity="0.35"/>
        <circle cx="710" cy="190" r="9" fill="#ffffff" fill-opacity="0.35"/>
        <path d="M500 110 L620 110 L710 190 L800 190" stroke="#ffffff" stroke-opacity="0.22" stroke-width="3" fill="none"/>
      </svg>`
    ),
  },
];

export function getBannerUrl(url, fallbackIndex = 0) {
  if (url) return url;
  return BUILTIN_BANNERS[fallbackIndex % BUILTIN_BANNERS.length].url;
}
