import Svg, { Path } from 'react-native-svg';
import { useTheme } from '@/theme';

// Ícones de traço do protótipo (mesma família, espessura e proporção).
export const ICONS = {
  albums: "M7 3.5h10M5 6.5h14M3 9.5h18v11H3zM3 17.5l5-4.5 4 3.5 3-2.5 6 4.5",
  arm: "M6 19c-1-5 0-10 4-12l2.5 2.5L10 11c3-.5 6 .5 7.5 3 1 2 .5 4-2 5z",
  back: "M19 12H5M11 6l-6 6 6 6",
  ban: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M5.6 5.6l12.8 12.8",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0",
  belloff: "M6 16V11a6 6 0 0 1 9.5-4.9M18 11v5l2 2H8M10 20a2 2 0 0 0 4 0M3 3l18 18",
  cake: "M4 13h16v7H4zM4 16c2 1.5 4 1.5 6 0s4-1.5 6 0 3 1 4 0M12 13V9M12 6.5v.01",
  cal: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7",
  chat: "M6 4h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-7l-5 4v-4a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM9 11h6",
  check: "M5 12l5 5 9-10",
  checks: "M2 13l4 4 8-9M10 15l2 2 8-9",
  chev: "M9 6l6 6-6 6",
  chevd: "M6 9l6 6 6-6",
  edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  eye: "M3 12s4-6 9-6 9 6 9 6-4 6-9 6-9-6-9-6zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5",
  eyeoff: "M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-2.6 3.2M6.6 6.6C4.4 8.1 3 12 3 12s4 6 9 6a9 9 0 0 0 4.4-1.1M9.9 9.9a3 3 0 0 0 4.2 4.2",
  filter: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  flag: "M5 21V4h11l-1.5 4L16 12H5",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3",
  heart: "M12 20s-8-5-8-10.5A4.5 4.5 0 0 1 12 6.7a4.5 4.5 0 0 1 8 2.8C20 15 12 20 12 20z",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.6v.6M12 17h.01",
  img: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5h.01",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 11v6M12 7.5v.5",
  lock: "M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  logout: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10",
  mail: "M3 6h18v12H3zM3 7l9 6 9-6",
  male: "M14 4h6v6M20 4l-7 7M10 20a6 6 0 1 0 0-12 6 6 0 0 0 0 12",
  mute: "M11 5L6 9H3v6h3l5 4zM16 9l5 6M21 9l-5 6",
  phone: "M7 3H4a1 1 0 0 0-1 1c0 9.4 7.6 17 17 17a1 1 0 0 0 1-1v-3l-5-2-2 2c-3-1-6-4-7-7l2-2z",
  pin: "M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11zM12 7.7a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6",
  plane: "M10 14l-7-3 1.5-1.5L11 11l5-6c1-1 3-1 3 0s-1 2-2 3l-6 5 1.5 6.5L11 21l-3-7",
  play: "M8 5l11 7-11 7z",
  plus: "M12 5v14M5 12h14",
  prefs: "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4",
  revoke: "M4 4v6h6M4.5 15a8 8 0 1 0 1.9-8.3L4 10",
  ruler: "M4 16L16 4l4 4L8 20zM8 12l2 2M11 9l2 2M14 6l2 2",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M20 20l-3.5-3.5",
  shield: "M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z",
  smile: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01",
  spark: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
  sun: "M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6L4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0",
  userplus: "M10 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M3 20a7 7 0 0 1 12.5-4.3M19 14v6M16 17h6",
  users: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M3 20a6 6 0 0 1 12 0M16 4.5a3 3 0 0 1 0 6M18 14.5a5 5 0 0 1 3 4.5",
  video: "M3 7h12v10H3zM15 10.5l6-3.5v10l-6-3.5",
  weight: "M5 8h14l1 12H4zM9 8a3 3 0 0 1 6 0M12 12v3",
  x: "M6 6l12 12M18 6L6 18",
  reply: "M10 8V4l-7 7 7 7v-4c5 0 8.5 1.6 11 5.5-1-5.5-4-10.5-11-11.5z",
  send: "M4 12l16-8-6 16-2.5-6.5zM11.5 13.5L20 4",
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3",
  flame: "M12 21c-3.9 0-7-2.8-7-6.6 0-3 1.8-5 3.5-6.4.2 1.8 1 3 2 3.5C10.5 8 12 5 14 3c.3 2.6 1.4 4 2.7 5.6C18 10 19 12 19 14.4c0 3.8-3.1 6.6-7 6.6zM12 21c-1.7 0-3-1.2-3-2.9 0-1.5 1-2.6 2.3-3.6.2 1 .8 1.6 1.5 1.8.4-.8.6-1.6.5-2.4 1.1 1 1.7 2.3 1.7 3.7 0 1.9-1.3 3.4-3 3.4z",
  file: "M6 3h8l4 4v14H6zM14 3v4h4",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2",
  key: "M15 9a4 4 0 1 0-3.9 4.9L9 16H7v2H5v2H3v-3l6.1-6.1A4 4 0 0 0 15 9zM16 8h.01",
  devices: "M4 5h12v9H4zM2 17h16M18 9h4v10h-4z",
} as const;

export type IconName = keyof typeof ICONS;

type Props = { name: IconName; size?: number; color?: string; stroke?: number };

export function Icon({ name, size = 24, color: colorProp, stroke = 2 }: Props) {
  const { C } = useTheme();
  const color = colorProp ?? C.ink;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={ICONS[name]} stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// Ícone preenchido (usado no painel de anexos, como no WhatsApp).
export function FilledIcon({ d, size = 26, color }: { d: string; size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={d} fill={color} fillRule="evenodd" clipRule="evenodd" />
    </Svg>
  );
}
