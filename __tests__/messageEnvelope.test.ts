import { validateEnvelope,MAX_ENVELOPE } from '@/lib/messageEnvelope';
test('transporte rejeita texto livre e envelopes inválidos',()=>{
 expect(()=>validateEnvelope('mensagem em texto livre')).toThrow();
 expect(()=>validateEnvelope('')).toThrow();
 expect(()=>validateEnvelope('A'.repeat(MAX_ENVELOPE+1))).toThrow();
 expect(()=>validateEnvelope('A'.repeat(64))).not.toThrow();
});
