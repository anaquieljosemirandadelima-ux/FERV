import {friendlyError} from '@/lib/errors';
test('erros nativos numéricos não derrubam a interface',()=>expect(friendlyError({code:10})).toMatch(/assinatura/));
test('sessão expirada apresenta recuperação',()=>expect(friendlyError({code:'auth/user-token-expired'})).toMatch(/sessão expirou/));
test('domínio não autorizado e rede recebem mensagens úteis',()=>{expect(friendlyError({code:'auth/unauthorized-domain'})).toMatch(/autorizado/);expect(friendlyError({code:'auth/network-request-failed'})).toMatch(/conexão/);});
