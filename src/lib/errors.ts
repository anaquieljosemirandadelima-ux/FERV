// Mensagens de erro: dizem o que aconteceu e o que fazer, sem pedir desculpas.
export function friendlyError(e: unknown): string {
  const code = String((e as { code?: unknown })?.code ?? '');
  if (code === '10' || code === 'DEVELOPER_ERROR') return 'O login Google não está autorizado para esta assinatura do aplicativo. Contate o suporte.';
  if (code === 'auth/operation-not-allowed') return 'O login Google não está habilitado no Firebase.';
  if (code === 'auth/unauthorized-domain') return 'Este endereço ainda não está autorizado para login Google.';
  if (code === 'auth/user-disabled') return 'Esta conta está desativada. Entre com outra conta ou procure o suporte.';
  if (code === 'auth/too-many-requests') return 'Muitas tentativas. Tente novamente mais tarde.';
  if (code === 'auth/user-token-expired' || code === 'auth/invalid-user-token') return 'Sua sessão expirou. Saia e entre novamente.';
  if (code.includes('network') || code === 'unavailable') return 'Sem conexão. Confira a internet e tente de novo.';
  if (code === 'permission-denied') return 'O servidor recusou a operação. Confira se o cadastro está completo.';
  if (code === 'auth/popup-blocked') return 'O navegador bloqueou a janela do Google. Libere pop-ups e tente de novo.';
  if (code === 'auth/account-exists-with-different-credential') return 'Este e-mail já está ligado a outra forma de login.';
  const msg = (e as { message?: string })?.message;
  return msg && !msg.startsWith('Firebase:') ? msg : 'Algo deu errado. Tente de novo.';
}
