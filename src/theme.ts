// Tokens tirados do protótipo aprovado (branco, amarelo e preto).
export const C = {
  bg: '#FFFFFF',
  ink: '#111827',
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
  logo: '#F4CD2B',
  danger: '#B91C1C',
  dangerSoft: '#FEE2E2',
  success: '#14532D',
  online: '#22C55E',
  overlay: 'rgba(17,24,39,.4)',
} as const;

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

export const T = {
  tabTitle: { fontFamily: F.heavy, fontSize: 28, letterSpacing: -0.7, color: C.ink },
  title: { fontFamily: F.heavy, fontSize: 22, letterSpacing: -0.4, color: C.ink },
  sheetTitle: { fontFamily: F.heavy, fontSize: 20, color: C.ink },
  body: { fontFamily: F.regular, fontSize: 16, color: C.ink },
  bodyMuted: { fontFamily: F.regular, fontSize: 15, lineHeight: 22, color: C.text2 },
  label: { fontFamily: F.semibold, fontSize: 14, color: C.text2 },
  small: { fontFamily: F.regular, fontSize: 13, color: C.text3 },
  section: { fontFamily: F.heavy, fontSize: 13, letterSpacing: 0.4, color: C.text3 },
} as const;
