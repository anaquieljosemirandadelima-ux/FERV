import nacl from 'tweetnacl';
import {callProofText,verifyCallProof,activeInvite,type CallContext} from '@/lib/callProtocol';
import {hex} from '@/lib/chatCrypto';
import {encode64} from '@/lib/mediaCrypto';
const c:CallContext={callId:'a'.repeat(32),requestId:'ana:bia',caller:'ana',callerDevice:'b'.repeat(32),callee:'bia',calleeDevice:'c'.repeat(32),mode:'video'};
test('assinatura SDP vincula chamada, aparelho, destinatário e modalidade',()=>{const k=nacl.sign.keyPair.fromSeed(new Uint8Array(32).fill(9)),s='v=0\r\no=offer',sig=hex(nacl.sign.detached(callProofText(c,'offer',s),k.secretKey)),pub=encode64(k.publicKey);expect(()=>verifyCallProof(c,'offer',s,sig,pub)).not.toThrow();expect(()=>verifyCallProof({...c,mode:'audio'},'offer',s,sig,pub)).toThrow();expect(()=>verifyCallProof(c,'answer',s,sig,pub)).toThrow();expect(()=>verifyCallProof(c,'offer',s+'x',sig,pub)).toThrow();});
test('convites expiram e não aceitam estados ou aparelhos inválidos',()=>{const p={callId:c.callId,requestId:c.requestId,other:'ana',deviceId:c.calleeDevice,incoming:true,mode:'video',state:'ringing',expiresAt:1000};expect(activeInvite(p,500)).toBe(true);expect(activeInvite(p,1001)).toBe(false);expect(activeInvite({...p,state:'accepted'},500)).toBe(false);expect(activeInvite({...p,deviceId:'x'},500)).toBe(false);});
