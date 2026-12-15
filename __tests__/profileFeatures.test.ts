import { Timestamp } from 'firebase/firestore';
import { cardPhoto, isAvailable, isNewProfile, validateProfile, type ProfileEdit, type PublicProfile } from '@/lib/profile';
import { initialGallery, planGallery } from '@/lib/profilePhotos';
import { isJpegDataUri, IMAGE_MAX_CHARS } from '@/lib/imageData';
import { agoText, summarizeViews, utcDay, viewId } from '@/lib/profileViews';
import { isLive, liveItems, pickSlot, validateStatus, STATUS_MS, type StatusItem } from '@/lib/statuses';
import { presenceFrom } from '@/lib/nearbyPresence';
import { availableFirst, chipFilter } from '@/lib/discovery';
import type { Nearby } from '@/lib/social';

const JPEG = 'data:image/jpeg;base64,' + 'A'.repeat(100);
const NOW = Date.UTC(2026, 11, 15, 15, 0, 0);
const ts = (ms: number) => Timestamp.fromMillis(ms);
const profile = (extra: Partial<PublicProfile> = {}): PublicProfile => ({ displayName: 'Ana', age: 25, photoURL: null, bio: '', heightCm: null, weightKg: null, bodyType: null, styles: [], lookingFor: [], interests: [], visible: true, ...extra });

describe('perfil: identidade, orientação, disponível, novos', () => {
  const base: ProfileEdit = { displayName: 'Mateus', bio: '', heightCm: null, weightKg: null, bodyType: null, styles: [], lookingFor: [], interests: [] };
  test('gênero e orientação são opcionais e só da lista', () => {
    expect(validateProfile({ ...base, gender: 'Homem cis', orientation: 'Gay' })).toBeNull();
    expect(validateProfile({ ...base, gender: null, orientation: null })).toBeNull();
    expect(validateProfile({ ...base, gender: 'Robô' })).toMatch(/Identidade/);
    expect(validateProfile({ ...base, orientation: 'x' })).toMatch(/Orientação/);
  });
  test('disponível agora expira', () => {
    expect(isAvailable(profile({ availableUntil: ts(NOW + 1000) }), NOW)).toBe(true);
    expect(isAvailable(profile({ availableUntil: ts(NOW - 1) }), NOW)).toBe(false);
    expect(isAvailable(profile(), NOW)).toBe(false);
  });
  test('novos = até 7 dias; sem data não é novo', () => {
    expect(isNewProfile(profile({ joinedAt: ts(NOW - 6 * 86400000) }), NOW)).toBe(true);
    expect(isNewProfile(profile({ joinedAt: ts(NOW - 8 * 86400000) }), NOW)).toBe(false);
    expect(isNewProfile(profile(), NOW)).toBe(false);
  });
  test('foto do card: Google, senão miniatura da galeria', () => {
    expect(cardPhoto(profile({ photoURL: 'https://x/a.jpg', photoThumb: JPEG }))).toBe('https://x/a.jpg');
    expect(cardPhoto(profile({ photoThumb: JPEG }))).toBe(JPEG);
    expect(cardPhoto(profile())).toBeNull();
  });
});

describe('galeria', () => {
  test('aceita só JPEG em data URI dentro do limite', () => {
    expect(isJpegDataUri(JPEG)).toBe(true);
    expect(isJpegDataUri('data:image/png;base64,AAAA')).toBe(false);
    expect(isJpegDataUri('data:image/jpeg;base64,' + 'A'.repeat(IMAGE_MAX_CHARS))).toBe(false);
    expect(isJpegDataUri('data:image/jpeg;base64,AA AA' + 'A'.repeat(40))).toBe(false);
  });
  test('grade inicial: Google primeiro, depois posições salvas', () => {
    expect(initialGallery({ photoURL: 'g', photos: ['p2', 'p1'] })).toEqual([{ kind: 'google', uri: 'g' }, { kind: 'saved', slot: 'p2' }, { kind: 'saved', slot: 'p1' }]);
  });
  test('foto nova usa posição livre, gera miniatura e derruba o selo', () => {
    const plan = planGallery({ photoURL: 'g', photos: ['p1'] }, [{ kind: 'google', uri: 'g' }, { kind: 'saved', slot: 'p1' }, { kind: 'new', data: JPEG, thumb: 't' }]);
    expect(plan.photos).toEqual(['p1', 'p2']);
    expect(plan.writes).toEqual([{ slot: 'p2', data: JPEG }]);
    expect(plan.deletes).toEqual([]);
    expect(plan.dropsBadge).toBe(true);
    expect(plan.thumb).toBeUndefined();
  });
  test('primeira foto nova vira miniatura', () => {
    const plan = planGallery({ photoURL: null, photos: [] }, [{ kind: 'new', data: JPEG, thumb: 'mini' }]);
    expect(plan.photos).toEqual(['p1']);
    expect(plan.thumb).toBe('mini');
  });
  test('remover foto que não é a primeira não derruba o selo; apaga o documento removido', () => {
    const plan = planGallery({ photoURL: null, photos: ['p1', 'p2', 'p3'] }, [{ kind: 'saved', slot: 'p1' }, { kind: 'saved', slot: 'p3' }]);
    expect(plan.photos).toEqual(['p1', 'p3']);
    expect(plan.deletes).toEqual(['p2']);
    expect(plan.dropsBadge).toBe(false);
    expect(plan.thumb).toBeUndefined();
    expect(plan.changed).toBe(true);
  });
  test('trocar a primeira foto refaz a miniatura do card e derruba o selo', () => {
    const plan = planGallery({ photoURL: null, photos: ['p1', 'p2', 'p3'] }, [{ kind: 'saved', slot: 'p3' }, { kind: 'saved', slot: 'p1' }]);
    expect(plan.photos).toEqual(['p3', 'p1']);
    expect(plan.thumbFromSlot).toBe('p3');
    expect(plan.dropsBadge).toBe(true);
  });
  test('sem mudança não grava nada; remover tudo apaga a miniatura', () => {
    expect(planGallery({ photoURL: 'g', photos: ['p1'] }, [{ kind: 'google', uri: 'g' }, { kind: 'saved', slot: 'p1' }]).changed).toBe(false);
    expect(planGallery({ photoURL: null, photos: ['p1'] }, []).thumb).toBeNull();
  });
  test('tirar a foto do Google derruba o selo', () => {
    expect(planGallery({ photoURL: 'g', photos: [] }, []).dropsBadge).toBe(true);
  });
  test('limite de 6 fotos e foto inválida', () => {
    const six = Array.from({ length: 7 }, () => ({ kind: 'new' as const, data: JPEG, thumb: '' }));
    expect(() => planGallery({ photoURL: null, photos: [] }, six)).toThrow(/6 fotos/);
    expect(() => planGallery({ photoURL: null, photos: [] }, [{ kind: 'new', data: 'oi', thumb: '' }])).toThrow(/inválida/);
  });
});

describe('quem viu seu perfil', () => {
  test('ID do registro = visitante + dia UTC', () => {
    expect(viewId('bia', NOW)).toBe('bia_' + Math.floor(NOW / 86400000));
    expect(utcDay(86400000 * 3 + 5)).toBe(3);
  });
  test('resumo: 7 barras, total, recentes por visitante, ignora bloqueado e antigo', () => {
    const rows = [
      { id: 'a1', viewer: 'a', at: NOW - 5 * 60000 },
      { id: 'a2', viewer: 'a', at: NOW - 2 * 86400000 },
      { id: 'b1', viewer: 'b', at: NOW - 3 * 3600000 },
      { id: 'c1', viewer: 'c', at: NOW - 10 * 86400000 },
      { id: 'x1', viewer: 'x', at: NOW - 60000 },
    ];
    const s = summarizeViews(rows, ['x'], NOW);
    expect(s.total).toBe(3);
    expect(s.bars).toHaveLength(7);
    expect(s.bars[6]).toMatchObject({ label: 'Hoje', today: true });
    expect(s.bars.reduce((n, b) => n + b.count, 0)).toBe(3);
    expect(s.recent.map((r) => r.viewer)).toEqual(['a', 'b']);
  });
  test('texto de tempo', () => {
    expect(agoText(NOW - 5 * 60000, NOW)).toBe('há 5 min');
    expect(agoText(NOW - 2 * 3600000, NOW)).toBe('há 2 h');
    expect(agoText(NOW - 30 * 3600000, NOW)).toBe('ontem');
  });
});

describe('status 24 h', () => {
  const item = (slot: StatusItem['slot'], createdAt: number): StatusItem => ({ slot, kind: 'text', image: null, text: 'oi', color: '#FACC15', createdAt });
  test('vale por 24 h', () => {
    expect(isLive(NOW - STATUS_MS + 1000, NOW)).toBe(true);
    expect(isLive(NOW - STATUS_MS, NOW)).toBe(false);
  });
  test('posição: livre, expirada ou a mais antiga', () => {
    expect(pickSlot([], NOW)).toBe('s1');
    expect(pickSlot([{ slot: 's1', createdAt: NOW }, { slot: 's2', createdAt: NOW }], NOW)).toBe('s3');
    const full = (['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10'] as const).map((s, i) => ({ slot: s, createdAt: NOW - 1000 * (i + 1) }));
    expect(pickSlot(full, NOW)).toBe('s10');
    expect(pickSlot([...full.slice(0, 4), { slot: 's5', createdAt: NOW - 2 * STATUS_MS }, ...full.slice(5)], NOW)).toBe('s5');
  });
  test('itens ativos em ordem de publicação', () => {
    expect(liveItems([item('s2', NOW - 1000), item('s1', NOW - 5000), item('s3', NOW - STATUS_MS - 1)], NOW).map((i) => i.slot)).toEqual(['s1', 's2']);
  });
  test('validação', () => {
    expect(validateStatus('text', null, 'Bora?', '#EC4899')).toBeNull();
    expect(validateStatus('text', null, '  ', '#EC4899')).toMatch(/Escreva/);
    expect(validateStatus('image', JPEG, '', '#FACC15')).toBeNull();
    expect(validateStatus('image', 'x', '', '#FACC15')).toMatch(/Foto/);
    expect(validateStatus('text', null, 'oi', '#123456')).toMatch(/Cor/);
    expect(validateStatus('text', null, 'x'.repeat(201), '#FACC15')).toMatch(/200/);
  });
});

describe('Perto: presença, chips e disponível primeiro', () => {
  test('online = visível, sinal com menos de 60 s e não saiu', () => {
    expect(presenceFrom({ visible: true, online: true, activeAt: ts(NOW - 30000) }, NOW)).toEqual({ online: true, lastSeen: NOW - 30000 });
    expect(presenceFrom({ visible: true, online: true, activeAt: ts(NOW - 90000) }, NOW).online).toBe(false);
    expect(presenceFrom({ visible: true, online: false, activeAt: ts(NOW - 1000) }, NOW).online).toBe(false);
    expect(presenceFrom({ visible: false, online: true, activeAt: ts(NOW) }, NOW)).toEqual({ online: false, lastSeen: null });
    expect(presenceFrom(undefined, NOW)).toEqual({ online: false, lastSeen: null });
  });
  const rows: Nearby[] = [
    { uid: 'a', km: 5, m: 100, profile: profile() },
    { uid: 'b', km: 5, m: 200, profile: profile({ availableUntil: ts(NOW + 60000), joinedAt: ts(NOW - 86400000) }) },
    { uid: 'c', km: 5, m: 300, profile: profile() },
  ];
  test('disponível agora vai para o topo mantendo a ordem do resto', () => {
    expect(availableFirst(rows, NOW).map((r) => r.uid)).toEqual(['b', 'a', 'c']);
  });
  test('chips Online, Novos, Favoritos, Curtidos', () => {
    const ctx = { online: new Set(['c']), favorites: ['a'], liked: new Set(['b', 'c']), now: NOW };
    expect(chipFilter(rows, 'all', ctx).map((r) => r.uid)).toEqual(['a', 'b', 'c']);
    expect(chipFilter(rows, 'online', ctx).map((r) => r.uid)).toEqual(['c']);
    expect(chipFilter(rows, 'new', ctx).map((r) => r.uid)).toEqual(['b']);
    expect(chipFilter(rows, 'fav', ctx).map((r) => r.uid)).toEqual(['a']);
    expect(chipFilter(rows, 'liked', ctx).map((r) => r.uid)).toEqual(['b', 'c']);
  });
});
