import { diag, diagEntries, diagText } from '../src/lib/diagLog';
test('registro técnico guarda só nomes seguros, tempos e códigos', () => {
  diag('chat.sendEnvelope', true, 312.4, 200);
  diag('texto com espaço e conteúdo', true);
  diag('chat.sync', false, undefined, 'mensagem secreta aqui');
  const e = diagEntries();
  expect(e.map((x) => x.what)).toEqual(['chat.sendEnvelope', 'chat.sync']);
  expect(e[1].code).toBeUndefined();
  expect(diagText()).toContain('chat.sendEnvelope ok 312ms [200]');
});
