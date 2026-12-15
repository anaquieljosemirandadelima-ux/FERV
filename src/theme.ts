import { createContext, createElement, useContext, type ReactNode } from 'react';
import { StyleSheet, useColorScheme, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';

// Tokens tirados do protótipo aprovado (branco, amarelo e preto).
export const light = {
  bg: '#FFFFFF',
  /** Fundo de folhas, cartões e menus que ficam por cima da tela. */
  surface: '#FFFFFF',
  /** Fundo neutro levemente acinzentado (cartões de mídia, molduras). */
  surfaceAlt: '#FAFAF9',
  surfaceStone: '#F5F5F4',
  ink: '#111827',
  /** Texto e ícones sobre amarelo: continuam escuros nos dois modos (protótipo 22). */
  onYellow: '#111827',
  ink2: '#1F2937',
  text2: '#374151',
  text3: '#4B5563',
  muted: '#6B7280',
  line: '#F3F4F6',
  border: '#E5E7EB',
  borderStrong: '#D1D5DB',
  field: '#F3F4F6',
  yellow: '#FACC15',
  yellowDark: '#EAB308',
  yellowDeep: '#CA8A04',
  yellowSoft: '#FEF3C7',
  yellowPale: '#FEF9C3',
  yellowLight: '#FDE68A',
  /** Aviso amarelo bem claro (caixas de informação). */
  notice: '#FEFCE8',
  noticeWarm: '#FEF9E7',
  /** Texto âmbar (destaques em fundo claro). */
  amber: '#A16207',
  amberInk: '#92400E',
  amberWash: 'rgba(146,64,14,.08)',
  logo: '#F4CD2B',
  danger: '#B91C1C',
  dangerSoft: '#FEE2E2',
  dangerPale: '#FEF2F2',
  success: '#14532D',
  online: '#22C55E',
  overlay: 'rgba(17,24,39,.4)',
  /** Bolinha do interruptor. */
  knob: '#FFFFFF',
  /** Bolha das mensagens recebidas no chat. */
  bubbleIn: '#F3F4F6',
  /** Sombra fraca de fundo (ex.: anel de destaque). */
  shade: 'rgba(0,0,0,.05)',
  shadow: '#111827',
  /** Quadrado escuro atrás do logo. */
  logoTile: '#111827',
  /** Ícone da aba ativa (na cavidade da barra bordô). */
  tabActive: '#4A0016',
  /** Opção marcada em controles segmentados (sobre C.field). */
  segOn: '#FFFFFF',
  /** Balão das minhas mensagens. */
  bubbleMine: '#FDE68A',
  /** Fundo translúcido de botões e ícones dentro dos balões. */
  glass: 'rgba(255,255,255,.7)',
  glassStrong: 'rgba(255,255,255,.85)',
  /** Texto "online" no cabeçalho do chat. */
  onlineText: '#16A34A',
};

export type Palette = { readonly [K in keyof typeof light]: string };

// Modo escuro: cores extraídas do protótipo 22 ("Conversas (modo escuro)").
export const dark: Palette = {
  bg: '#0F0F11',
  surface: '#18181B',
  surfaceAlt: '#18181B',
  surfaceStone: '#1F1F23',
  ink: '#F4F4F5',
  onYellow: '#111827',
  ink2: '#E4E4E7',
  text2: '#E4E4E7',
  text3: '#B8B8C0',
  muted: '#8E8E96',
  line: '#232328',
  border: '#2E2E34',
  borderStrong: '#3F3F46',
  field: '#1F1F23',
  yellow: '#FACC15',
  yellowDark: '#EAB308',
  yellowDeep: '#EAB308',
  yellowSoft: '#3A3214',
  yellowPale: '#2F2A12',
  yellowLight: '#4A3F12',
  notice: '#24210F',
  noticeWarm: '#24210F',
  amber: '#FACC15',
  amberInk: '#FCD34D',
  amberWash: 'rgba(252,211,77,.10)',
  logo: '#F4CD2B',
  danger: '#F87171',
  dangerSoft: '#3B1517',
  dangerPale: '#2A1416',
  success: '#4ADE80',
  online: '#22C55E',
  overlay: 'rgba(0,0,0,.6)',
  knob: '#FFFFFF',
  bubbleIn: '#1F1F23',
  shade: 'rgba(255,255,255,.06)',
  shadow: '#000000',
  logoTile: '#1F1F23',
  tabActive: '#FACC15',
  segOn: '#3F3F46',
  bubbleMine: '#4A3F12',
  glass: 'rgba(255,255,255,.08)',
  glassStrong: 'rgba(255,255,255,.12)',
  onlineText: '#4ADE80',
};

// Espaçamento em múltiplos de 4.
export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, x3: 32 } as const;

export const R = { field: 16, card: 20, pill: 999, sheet: 28 } as const;

export const F = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  heavy: 'Inter_800ExtraBold',
} as const;

function typography(C: Palette) {
  return {
    tabTitle: { fontFamily: F.heavy, fontSize: 28, letterSpacing: -0.7, color: C.ink },
    title: { fontFamily: F.heavy, fontSize: 22, letterSpacing: -0.4, color: C.ink },
    sheetTitle: { fontFamily: F.heavy, fontSize: 20, color: C.ink },
    body: { fontFamily: F.regular, fontSize: 16, color: C.ink },
    bodyMuted: { fontFamily: F.regular, fontSize: 15, lineHeight: 22, color: C.text2 },
    label: { fontFamily: F.semibold, fontSize: 14, color: C.text2 },
    small: { fontFamily: F.regular, fontSize: 13, color: C.text3 },
    section: { fontFamily: F.heavy, fontSize: 13, letterSpacing: 0.4, color: C.text3 },
  } as const;
}
export type Typography = ReturnType<typeof typography>;

export type Scheme = 'light' | 'dark';
export type Theme = { scheme: Scheme; dark: boolean; C: Palette; T: Typography };

const THEMES: Record<Scheme, Theme> = {
  light: { scheme: 'light', dark: false, C: light, T: typography(light) },
  dark: { scheme: 'dark', dark: true, C: dark, T: typography(dark) },
};

const ThemeContext = createContext<Theme>(THEMES.light);

/** Segue o tema do aparelho (claro ou escuro). `scheme` força um tema (testes e prévias). */
export function ThemeProvider({ children, scheme }: { children: ReactNode; scheme?: Scheme }) {
  const system = useColorScheme();
  const chosen: Scheme = scheme ?? (system === 'dark' ? 'dark' : 'light');
  return createElement(ThemeContext.Provider, { value: THEMES[chosen] }, children);
}

/** Cores (C), tipografia (T) e o tema atual. Fora do ThemeProvider vale o claro. */
export function useTheme(): Theme {
  return useContext(ThemeContext);
}

/** Estilos que dependem do tema: calculados uma vez por tema e reaproveitados. */
export function makeStyles<S extends Record<string, ViewStyle | TextStyle | ImageStyle>>(build: (theme: Theme) => S) {
  const cache: Partial<Record<Scheme, Readonly<S>>> = {};
  return function useStyles(): Readonly<S> {
    const theme = useTheme();
    return (cache[theme.scheme] ??= StyleSheet.create(build(theme)));
  };
}
