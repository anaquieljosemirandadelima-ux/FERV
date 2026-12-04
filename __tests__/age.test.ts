import { ageOn, checkBirthDate, maskBirthDate, parseBirthDate } from '@/lib/age';

const today = new Date(Date.UTC(2026, 10, 19));

describe('idade', () => {
  test('lê DD/MM/AAAA e recusa datas que não existem', () => {
    expect(parseBirthDate('29/02/2000')?.toISOString()).toBe('2000-02-29T00:00:00.000Z');
    expect(parseBirthDate('29/02/2001')).toBeNull();
    expect(parseBirthDate('31/04/1990')).toBeNull();
    expect(parseBirthDate('1990-01-01')).toBeNull();
  });
  test('calcula a idade antes e depois do aniversário', () => {
    expect(ageOn(new Date(Date.UTC(2008, 10, 19)), today)).toBe(18);
    expect(ageOn(new Date(Date.UTC(2008, 10, 20)), today)).toBe(17);
  });
  test('bloqueia menores de 18 e aceita quem faz 18 hoje', () => {
    expect(checkBirthDate('20/11/2008', today)).toEqual({ ok: false, error: 'O app é só para maiores de 18 anos.' });
    expect(checkBirthDate('19/11/2008', today).ok).toBe(true);
  });
  test('recusa futuro e idade absurda', () => {
    expect(checkBirthDate('01/01/2030', today).ok).toBe(false);
    expect(checkBirthDate('01/01/1900', today).ok).toBe(false);
  });
  test('máscara enquanto digita', () => {
    expect(maskBirthDate('0101')).toBe('01/01');
    expect(maskBirthDate('01011990999')).toBe('01/01/1990');
    expect(maskBirthDate('ab12')).toBe('12');
  });
});
