// Idade a partir da data de nascimento informada pela pessoa.
// Isto é autodeclaração: não serve como prova de maioridade (a verificação de identidade fica na etapa 11).
export const MIN_AGE = 18;

/** Lê "DD/MM/AAAA" e devolve a data (UTC, meia-noite) ou null se for inválida. */
export function parseBirthDate(input: string): Date | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(input.trim());
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d;
}

export function ageOn(birth: Date, today: Date = new Date()): number {
  let age = today.getUTCFullYear() - birth.getUTCFullYear();
  const beforeBirthday =
    today.getUTCMonth() < birth.getUTCMonth() ||
    (today.getUTCMonth() === birth.getUTCMonth() && today.getUTCDate() < birth.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

export type BirthCheck = { ok: true; date: Date; age: number } | { ok: false; error: string };

export function checkBirthDate(input: string, today: Date = new Date()): BirthCheck {
  const date = parseBirthDate(input);
  if (!date) return { ok: false, error: 'Digite a data no formato DD/MM/AAAA.' };
  if (date.getTime() > today.getTime()) return { ok: false, error: 'A data não pode estar no futuro.' };
  const age = ageOn(date, today);
  if (age > 100) return { ok: false, error: 'Confira o ano de nascimento.' };
  if (age < MIN_AGE) return { ok: false, error: 'O app é só para maiores de 18 anos.' };
  return { ok: true, date, age };
}

/** Formata enquanto a pessoa digita: 01011990 → 01/01/1990. */
export function maskBirthDate(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}
