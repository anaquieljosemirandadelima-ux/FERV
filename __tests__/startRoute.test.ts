import { startRoute } from '@/lib/startRoute';

test.each([
  ['signedOut', '/(auth)/boas-vindas'],
  ['needsSignup', '/cadastro'],
  ['ready', '/(tabs)/perto'],
] as const)('rota inicial para %s', (status, path) => expect(startRoute(status)).toBe(path));
