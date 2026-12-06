export type StartStatus = 'signedOut' | 'needsSignup' | 'ready';
export function startRoute(status: StartStatus) {
  switch (status) {
    case 'signedOut': return '/(auth)/boas-vindas' as const;
    case 'needsSignup': return '/cadastro' as const;
    case 'ready': return '/(tabs)/perto' as const;
  }
}
