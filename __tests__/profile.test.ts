import { validateProfile, parseOptionalInt, type ProfileEdit } from '@/lib/profile';

const base: ProfileEdit = { displayName: 'Mateus', bio: '', heightCm: null, weightKg: null, bodyType: null, styles: [], lookingFor: [], interests: [] };

describe('validação do perfil', () => {
  test('perfil mínimo é válido', () => expect(validateProfile(base)).toBeNull());
  test('exige nome', () => expect(validateProfile({ ...base, displayName: '  ' })).toBe('Digite seu nome.'));
  test('limita altura e peso', () => {
    expect(validateProfile({ ...base, heightCm: 100 })).toMatch(/Altura/);
    expect(validateProfile({ ...base, weightKg: 300 })).toMatch(/Peso/);
    expect(validateProfile({ ...base, heightCm: 178, weightKg: 76 })).toBeNull();
  });
  test('só aceita opções da lista', () => {
    expect(validateProfile({ ...base, bodyType: 'Gigante' })).toMatch(/Porte/);
    expect(validateProfile({ ...base, interests: ['#hack'] })).toMatch(/Interesse/);
  });
  test('máximo de 6 interesses', () => {
    expect(validateProfile({ ...base, interests: ['#academia', '#praia', '#role', '#musica', '#viagem', '#games', '#cinema'] })).toMatch(/até 6/);
  });
  test('número opcional', () => {
    expect(parseOptionalInt('')).toBeNull();
    expect(parseOptionalInt('1,78')).toBe(178);
  });
});
