jest.mock('../src/lib/chatV3Enabled', () => ({ chatV3Url: 'https://example.invalid' }));
import { applyServerTime, clockSynced, serverNow, warmServer } from '../src/lib/serverClock';

test('usa a hora do servidor mesmo com o relógio do celular errado', () => {
  const real = Date.now();
  applyServerTime(real + 5 * 60000, real - 100, real + 100); // celular 5 min atrasado
  expect(clockSynced()).toBe(true);
  expect(Math.abs(serverNow() - (Date.now() + 5 * 60000))).toBeLessThan(50);
});
test('acorda o servidor e lê a hora dele', async () => {
  const now = Date.now() - 120000;
  const f = jest.fn(async () => ({ json: async () => ({ now }), headers: { get: () => null } })) as unknown as typeof fetch;
  await warmServer(true, f);
  expect((f as jest.Mock).mock.calls[0][0]).toBe('https://example.invalid/warm');
  expect(Math.abs(serverNow() - (Date.now() - 120000))).toBeLessThan(100);
  await warmServer(false, f); expect((f as jest.Mock).mock.calls.length).toBe(1); // limitado a 1 a cada 2 min
});
