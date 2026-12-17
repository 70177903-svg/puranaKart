// Clean SVG icons & illustrations matched to puranaKart logo (#0B4625, #158A24, #D8EDE0, #F4FAF5 + Kraft #A87747)
window.ReValoraIcons = {
  logo: `
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 2L14.6 5.2L18.7 4.6L19.4 8.7L22.5 11.4L20.1 15L21 19L16.9 20.1L14.2 22.8L10.3 21.1L6.2 22.2L4.2 18.5L1.5 15.3L3.7 11.7L2.6 7.6L6.6 6.2L9.2 2.8L12 2Z" stroke="#F4FAF5" stroke-width="1.6" fill="#158A24" fill-opacity="0.35"/>
      <path d="M8.5 12.2L11.2 14.9L16 9.5" stroke="#F4FAF5" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `,
  scaleIllustration: `
    <svg width="240" height="175" viewBox="0 0 240 175" fill="none" aria-hidden="true">
      <rect x="24" y="96" width="192" height="58" rx="14" fill="#F4FAF5" stroke="#D8EDE0" stroke-width="3"/>
      <rect x="44" y="84" width="152" height="16" rx="6" fill="#158A24"/>
      <rect x="64" y="112" width="112" height="28" rx="8" fill="#0B4625"/>
      <text x="120" y="131" text-anchor="middle" fill="#F4FAF5" font-size="14" font-weight="800" font-family="monospace">18.50 KG</text>
      <rect x="58" y="42" width="46" height="42" rx="6" fill="#D8EDE0" stroke="#0B4625" stroke-width="2"/>
      <path d="M66 56H96M66 64H90M66 72H84" stroke="#0B4625" stroke-width="2" stroke-linecap="round"/>
      <rect x="114" y="34" width="60" height="50" rx="8" fill="#FFFFFF" stroke="#0B4625" stroke-width="2"/>
      <circle cx="144" cy="59" r="14" fill="#158A24" fill-opacity="0.2" stroke="#158A24" stroke-width="2"/>
      <path d="M138 59H150M144 53V65" stroke="#0B4625" stroke-width="2.2" stroke-linecap="round"/>
    </svg>
  `,
  getItemIcon(key) {
    const map = {
      newspaper: `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><rect x="8" y="9" width="28" height="30" rx="4" fill="#FFFFFF" stroke="#0B4625" stroke-width="2"/><path d="M36 15H40V35C40 37.2 38.2 39 36 39H12" stroke="#158A24" stroke-width="2"/><rect x="13" y="14" width="18" height="7" rx="2" fill="#D8EDE0"/><path d="M13 26H31M13 31H26" stroke="#0B4625" stroke-width="2" stroke-linecap="round"/></svg>`,
      books: `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><rect x="9" y="10" width="12" height="28" rx="2" fill="#0B4625"/><rect x="21" y="13" width="10" height="25" rx="2" fill="#158A24"/><rect x="31" y="16" width="9" height="22" rx="2" fill="#D8EDE0" stroke="#0B4625" stroke-width="1.6"/><path d="M13 17H17M24 20H28" stroke="#F4FAF5" stroke-width="2" stroke-linecap="round"/></svg>`,
      boxes: `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><path d="M9 17L24 10L39 17V33L24 40L9 33V17Z" fill="#E3C39D" stroke="#0B4625" stroke-width="2"/><path d="M9 17L24 24L39 17M24 24V40" stroke="#0B4625" stroke-width="2"/><path d="M16 13.5L31 20.5" stroke="#A87747" stroke-width="3"/></svg>`,
      clothes: `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><path d="M16 10L10 15L13 22L17 20V38H31V20L35 22L38 15L32 10C30 13 27 14 24 14C21 14 18 13 16 10Z" fill="#F4FAF5" stroke="#0B4625" stroke-width="2" stroke-linejoin="round"/><path d="M20 22H28" stroke="#158A24" stroke-width="2.2" stroke-linecap="round"/></svg>`,
      tools: `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><path d="M14 34L27 21M27 21C26 17 28 12 32 10L30 15L33 18L38 16C36 20 31 22 27 21Z" stroke="#0B4625" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="15" cy="33" r="4" fill="#158A24"/></svg>`,
      'power-tool': `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><rect x="12" y="15" width="20" height="11" rx="4" fill="#0B4625"/><path d="M32 18H40V23H32" fill="#158A24"/><path d="M17 26L14 38H21L23 26" fill="#D8EDE0" stroke="#0B4625" stroke-width="1.8"/><circle cx="20" cy="20.5" r="2.2" fill="#F4FAF5"/></svg>`,
      cpu: `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><rect x="14" y="8" width="20" height="32" rx="3" fill="#0B4625"/><rect x="18" y="13" width="12" height="5" rx="1" fill="#D8EDE0"/><rect x="18" y="21" width="12" height="3" rx="1" fill="#158A24"/><circle cx="24" cy="32" r="3" fill="#F4FAF5"/></svg>`,
      laptop: `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><rect x="11" y="12" width="26" height="17" rx="2" fill="#0B4625"/><rect x="14" y="15" width="20" height="11" fill="#F4FAF5"/><path d="M7 31H41L38 36H10L7 31Z" fill="#158A24"/></svg>`,
      ups: `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><rect x="14" y="10" width="20" height="28" rx="4" fill="#0B4625"/><path d="M25 16L20 24H25L23 31L29 22H24L25 16Z" fill="#F4FAF5"/></svg>`,
      battery: `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><rect x="10" y="16" width="28" height="20" rx="3" fill="#FFFFFF" stroke="#0B4625" stroke-width="2"/><rect x="14" y="12" width="5" height="4" fill="#158A24"/><rect x="29" y="12" width="5" height="4" fill="#0B4625"/><path d="M16 26H20M28 26H32M30 24V28" stroke="#0B4625" stroke-width="2" stroke-linecap="round"/></svg>`,
      ac: `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><rect x="7" y="14" width="34" height="16" rx="4" fill="#FFFFFF" stroke="#0B4625" stroke-width="2"/><path d="M12 24H36" stroke="#158A24" stroke-width="2.2"/><path d="M16 34L14 38M24 34V38M32 34L34 38" stroke="#0B4625" stroke-width="2" stroke-linecap="round"/></svg>`,
      fridge: `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><rect x="14" y="8" width="20" height="32" rx="3" fill="#D8EDE0" stroke="#0B4625" stroke-width="2"/><path d="M14 21H34" stroke="#0B4625" stroke-width="2"/><path d="M18 13V17M18 25V31" stroke="#158A24" stroke-width="2.4" stroke-linecap="round"/></svg>`,
      washer: `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><rect x="11" y="10" width="26" height="28" rx="4" fill="#FFFFFF" stroke="#0B4625" stroke-width="2"/><circle cx="24" cy="26" r="7" fill="#F4FAF5" stroke="#158A24" stroke-width="2.2"/><circle cx="17" cy="15" r="1.5" fill="#0B4625"/><circle cx="22" cy="15" r="1.5" fill="#158A24"/></svg>`,
      microwave: `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><rect x="8" y="14" width="32" height="20" rx="3" fill="#0B4625"/><rect x="12" y="18" width="18" height="12" rx="2" fill="#F4FAF5"/><circle cx="35" cy="21" r="2" fill="#158A24"/><circle cx="35" cy="27" r="2" fill="#D8EDE0"/></svg>`,
      metal: `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><circle cx="18" cy="26" r="8" fill="#158A24" fill-opacity="0.22" stroke="#158A24" stroke-width="2.5"/><circle cx="29" cy="21" r="8" fill="#0B4625" fill-opacity="0.18" stroke="#0B4625" stroke-width="2.5"/><circle cx="29" cy="21" r="3" fill="#D8EDE0"/></svg>`,
      plastic: `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><path d="M20 9H28V14L32 19V37C32 38.6 30.6 40 29 40H19C17.4 40 16 38.6 16 37V19L20 14V9Z" fill="#D8EDE0" stroke="#0B4625" stroke-width="2"/><path d="M20 25H28" stroke="#158A24" stroke-width="2.2"/></svg>`,
      bike: `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><circle cx="13" cy="31" r="6" stroke="#0B4625" stroke-width="2.2"/><circle cx="35" cy="31" r="6" stroke="#0B4625" stroke-width="2.2"/><path d="M13 31L21 20H29L35 31M21 20L24 31H13" stroke="#158A24" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
      gym: `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><path d="M10 24H38" stroke="#0B4625" stroke-width="3" stroke-linecap="round"/><rect x="12" y="16" width="5" height="16" rx="2" fill="#158A24"/><rect x="31" y="16" width="5" height="16" rx="2" fill="#158A24"/><rect x="7" y="19" width="4" height="10" rx="1.5" fill="#0B4625"/><rect x="37" y="19" width="4" height="10" rx="1.5" fill="#0B4625"/></svg>`,
    };
    return map[key] || map.tools;
  },
};
