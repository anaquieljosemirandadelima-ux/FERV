import nacl from 'tweetnacl';
export const CHAT_FORMAT='ferv-box-v2' as const;
export const MAX_TEXT=2000;
export type ChatPayload={v:2;requestId:string;id:string;from:string;to:string;text:string};
export function hex(bytes:Uint8Array){return Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');}
export function unhex(s:string,size?:number){
 if(typeof s!=='string'||s.length%2||!/^[0-9a-f]+$/.test(s)||(size!==undefined&&s.length!==size*2))throw new Error('Dados criptográficos inválidos.');
 const b=new Uint8Array(s.length/2);for(let i=0;i<b.length;i++)b[i]=parseInt(s.slice(i*2,i*2+2),16);return b;
}
function utf8(s:string){
 const e=encodeURIComponent(s),out:number[]=[];
 for(let i=0;i<e.length;i++){if(e[i]==='%'){out.push(parseInt(e.slice(i+1,i+3),16));i+=2;}else out.push(e.charCodeAt(i));}
 return Uint8Array.from(out);
}
function decode(b:Uint8Array){return decodeURIComponent(Array.from(b,x=>'%'+x.toString(16).padStart(2,'0')).join(''));}
export function keyPair(secret:Uint8Array){return nacl.box.keyPair.fromSecretKey(secret);}
export function validPublicKey(publicKey:string){
 const b=unhex(publicKey,32);
 // Rejeita chaves que produzam segredo Diffie-Hellman nulo (pontos de baixa ordem).
 const shared=nacl.scalarMult(new Uint8Array(32).fill(31),b);
 if(shared.every(x=>x===0))throw new Error('Chave pública inválida.');
 return b;
}
export function safetyCode(a:string,b:string,requestId:string){
 validPublicKey(a);validPublicKey(b);
 const digest=hex(nacl.hash(utf8(JSON.stringify(['FERV safety v2',requestId,...[a,b].sort()])))).slice(0,32);
 return digest.match(/.{4}/g)!.join(' ');
}
export function seal(payload:ChatPayload,secret:Uint8Array,peer:string,nonce:Uint8Array){
 if(nonce.length!==24||!payload.text.trim()||payload.text.length>MAX_TEXT)throw new Error('Mensagem inválida.');
 const encrypted=nacl.box(utf8(JSON.stringify(payload)),nonce,validPublicKey(peer),secret);
 return hex(nonce)+hex(encrypted);
}
export function open(ciphertext:string,secret:Uint8Array,peer:string,expected:Omit<ChatPayload,'text'>):string{
 if(ciphertext.length>48000||ciphertext.length<82)throw new Error('Envelope inválido.');
 const bytes=unhex(ciphertext),plain=nacl.box.open(bytes.slice(24),bytes.slice(0,24),validPublicKey(peer),secret);
 if(!plain)throw new Error('Não foi possível autenticar a mensagem.');
 const p=JSON.parse(decode(plain)) as ChatPayload;
 if(p.v!==2||p.id!==expected.id||p.requestId!==expected.requestId||p.from!==expected.from||p.to!==expected.to||typeof p.text!=='string'||!p.text.trim()||p.text.length>MAX_TEXT)throw new Error('Contexto da mensagem inválido.');
 return p.text;
}

/** Código de recuperação contém a chave privada. Não registrar nem enviar ao servidor. */
export function recoveryCode(secret:Uint8Array){
 if(secret.length!==32)throw new Error('Chave inválida.');
 return 'FERV2-'+hex(secret).match(/.{8}/g)!.join('-');
}
export function recoverIdentity(code:string,expectedPublic:string){
 const raw=code.trim().toLowerCase();
 if(!/^ferv2-(?:[0-9a-f]{8}-){7}[0-9a-f]{8}$/.test(raw))throw new Error('Código de recuperação inválido.');
 const secret=unhex(raw.slice(6).replace(/-/g,''),32);
 if(hex(keyPair(secret).publicKey)!==expectedPublic)throw new Error('O código não pertence a esta conta.');
 return secret;
}
