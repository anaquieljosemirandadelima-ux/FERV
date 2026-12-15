// Núcleo do chat v3 com o SDK de protocolo substituído por um falso (texto em base64 no lugar da cifra)
// e um relay em memória. Testa reações, foto única, fila persistida e histórico paginado
// pelo mesmo caminho de código do app (ChatV3Runtime), sem rede.
import {ChatV3Runtime,HISTORY_PAGE,ONCE_FALLBACK,type LocalChatMessage,type Store} from '../src/lib/chatV3Core';

jest.mock('@open-e2ee/signal-protocol-sdk',()=>({
 ProtocolAddress:{create:(userId:string,deviceId:number)=>({userId,deviceId})},
 createSignalProtocolClient:async()=>({
  hasSession:async()=>true,
  establishSession:async()=>{},
  encryptMessage:async(_a:unknown,plain:string)=>Buffer.from(plain,'utf8').toString('base64'),
  processIncomingEnvelope:async(e:{id:string;ciphertext:string})=>({kind:'processed',messageId:e.id,plaintext:Buffer.from(e.ciphertext,'base64').toString('utf8')}),
  completeReceive:async()=>{},
  stop:async()=>{},
 }),
}));
jest.mock('@open-e2ee/signal-protocol-sdk/keys',()=>({createCompositeIdentityV1:(x:unknown)=>x}));
jest.mock('@open-e2ee/signal-protocol-sdk/encoding',()=>({bytesToBase64:(b:Uint8Array)=>Buffer.from(b).toString('base64')}));

const R='alice:bob';
const DEV:{[uid:string]:string}={alice:'a'.repeat(32),bob:'b'.repeat(32)};
const identity=(uid:string)=>({version:1 as const,x25519PublicKey:'x-'+uid,ed25519PublicKey:'e-'+uid});
type Env={senderUid:string;senderDevice:string;senderProtocolDevice:number;requestId:string;messageId:string;ciphertext:string;createdAt:number};

function relay(){
 const inbox=new Map<string,Env[]>(),media=new Map<string,{chunks:string[];bytes:number;digest:string}>(),removed:string[]=[],sent:{to:string;plain:Record<string,unknown>}[]=[];
 let clock=1700000000000;
 const offline=new Set<string>(),hang=new Set<string>();
 function transport(uid:string){
  const t={
   hang:false,
   publicKey:'pk-'+uid,
   signDevice:()=>'sig',
   enroll:async()=>{},
   call:async<T>(op:string,_actor:string|null,p:Record<string,any>):Promise<T>=>{
    if(t.hang||hang.has(uid))return new Promise<T>(()=>{});
    if(offline.has(uid)&&op!=='resolveDevice')throw Object.assign(new Error('Sem rede'),{status:503});
    const other=uid==='alice'?'bob':'alice';
    switch(op){
     case 'resolveDevice':return {deviceId:DEV[uid],registered:true,revoked:false} as T;
     case 'listPeerDevices':return {devices:[{deviceId:DEV[other],protocolDeviceId:1,identity:identity(other),createdAt:0}]} as T;
     case 'sendEnvelope':{
      const list=inbox.get(p.targetDevice)??[];
      list.push({senderUid:uid,senderDevice:DEV[uid],senderProtocolDevice:1,requestId:p.requestId,messageId:p.messageId,ciphertext:Buffer.from(p.ciphertext,'base64').toString('latin1'),createdAt:clock++});
      inbox.set(p.targetDevice,list);
      sent.push({to:p.targetUid,plain:JSON.parse(Buffer.from(p.ciphertext,'base64').toString('utf8'))});
      return {} as T;
     }
     case 'readInbox':return {items:(inbox.get(DEV[uid])??[]).filter(e=>e.requestId===p.requestId)} as T;
     case 'ackEnvelopes':inbox.set(DEV[uid],(inbox.get(DEV[uid])??[]).filter(e=>!p.messageIds.includes(e.messageId)));return {} as T;
     case 'mediaBegin':media.set(uid+'/'+p.mediaId,{chunks:[],bytes:p.bytes,digest:p.digest});return {} as T;
     case 'mediaPut':media.get(uid+'/'+p.mediaId)!.chunks[p.index]=p.chunk;return {} as T;
     case 'mediaCommit':return {} as T;
     case 'mediaRemove':removed.push(p.mediaId);media.delete(uid+'/'+p.mediaId);return {} as T;
     case 'mediaInfo':{const m=media.get(p.owner+'/'+p.mediaId);if(!m)throw new Error('Arquivo não encontrado.');return {bytes:m.bytes,chunks:m.chunks.length,digest:m.digest} as T;}
     case 'mediaGet':return {chunk:media.get(p.owner+'/'+p.mediaId)!.chunks[p.index]} as T;
     default:throw new Error('operação inesperada: '+op);
    }
   },
  };
  return t;
 }
 return {inbox,removed,sent,offline,hang,transport};
}
function memoryStore(){
 const data=new Map<string,string>(),contacts=new Map<string,{identity:unknown;trustState:string}>();
 const store={
  data,
  getMetadata:async(k:string)=>data.get(k)??null,
  setMetadata:async(k:string,v:string)=>{data.set(k,v);},
  deleteMetadata:async(k:string)=>{data.delete(k);},
  listMetadataKeys:async({prefix,after,limit}:{prefix:string;after?:string;limit:number})=>[...data.keys()].filter(k=>k.startsWith(prefix)&&(!after||k>after)).sort().slice(0,limit),
  getIdentityKey:async()=>({registrationId:1}),
  getContactIdentity:async(a:{userId:string})=>contacts.get(a.userId)??null,
  saveContactIdentity:async(a:{userId:string},identity:unknown)=>{contacts.set(a.userId,{identity,trustState:'UNVERIFIED'});},
  verifyContactIdentity:async(a:{userId:string},identity:unknown)=>{contacts.set(a.userId,{identity,trustState:'VERIFIED'});},
  close:async()=>{},
 };
 return store;
}
let n=0;
const env={hash:async(s:string)=>s,random:async(len:number)=>{const b=new Uint8Array(len);let x=++n;for(let i=0;i<len;i++){b[i]=(x*31+i*7)&255;if(i%4===3)x=Math.floor(x/3)+n;}b[0]=n&255;b[1]=(n>>8)&255;b[2]=(n>>16)&255;return b;},assertSession:()=>{}};
async function party(uid:string,net:ReturnType<typeof relay>,storage=memoryStore()){
 const transport=net.transport(uid),rt=new ChatV3Runtime(uid,storage as unknown as Store,transport as never,env);
 await rt.resolve();return {rt,storage,transport};
}
const find=async(rt:ChatV3Runtime,id:string)=>(await rt.history(R)).find(x=>x.id===id);

test('reação: vale na hora, chega cifrada ao contato e pode ser removida',async()=>{
 const net=relay(),{rt:a}=await party('alice',net),{rt:b}=await party('bob',net);
 const msg=await a.send(R,'bob','Oi Bruno');await a.settled();
 await b.receive(R,'alice');
 await b.react(R,'alice',{id:msg.id,from:'alice'},'❤️');
 expect((await find(b,msg.id))?.reactions).toEqual({bob:'❤️'});
 await b.settled();
 // Viaja como recibo vazio: APK antigo confirma e ignora sem quebrar.
 const ctl=net.sent.find(s=>s.plain.reaction)!.plain;
 expect(ctl.text).toBe('');expect(ctl.receipt).toEqual([]);expect(ctl.reaction).toEqual({id:msg.id,from:'alice',emoji:'❤️'});
 await a.receive(R,'bob');
 expect((await find(a,msg.id))?.reactions).toEqual({bob:'❤️'});
 // A reação não vira mensagem nova no histórico.
 expect((await a.history(R)).length).toBe(1);
 await a.react(R,'bob',{id:msg.id,from:'alice'},'👍');await a.settled();
 await b.receive(R,'alice');
 expect((await find(b,msg.id))?.reactions).toEqual({bob:'❤️',alice:'👍'});
 await b.react(R,'alice',{id:msg.id,from:'alice'},'');await b.settled();
 await a.receive(R,'bob');
 expect((await find(a,msg.id))?.reactions).toEqual({alice:'👍'});
 await expect(b.react(R,'alice',{id:msg.id,from:'alice'},'💩')).rejects.toThrow('Reação inválida');
 await expect(b.react(R,'alice',{id:'f'.repeat(32),from:'alice'},'👍')).rejects.toThrow('não encontrada');
});

test('reação sem rede fica na fila cifrada e sai depois',async()=>{
 const net=relay(),{rt:a}=await party('alice',net),{rt:b,storage}=await party('bob',net);
 const msg=await a.send(R,'bob','Tudo bem?');await a.settled();await b.receive(R,'alice');
 net.offline.add('bob');
 await b.react(R,'alice',{id:msg.id,from:'alice'},'😂');await b.settled();
 expect([...storage.data.keys()].some(k=>k.startsWith('ferv.v3.ctl.'))).toBe(true);
 net.offline.delete('bob');
 await b.flushPending(R);
 expect([...storage.data.keys()].some(k=>k.startsWith('ferv.v3.ctl.'))).toBe(false);
 await a.receive(R,'bob');
 expect((await find(a,msg.id))?.reactions).toEqual({bob:'😂'});
});

test('payload desconhecido (versão futura) é confirmado e ignorado sem travar as próximas',async()=>{
 const net=relay(),{rt:b}=await party('bob',net);
 const plain={v:3,id:'c'.repeat(32),requestId:R,from:'alice',to:'bob',fromDevice:DEV.alice,toDevice:DEV.bob,text:'',edit:{id:'d'.repeat(32),text:'novo'}};
 net.inbox.set(DEV.bob,[{senderUid:'alice',senderDevice:DEV.alice,senderProtocolDevice:1,requestId:R,messageId:plain.id,ciphertext:Buffer.from(JSON.stringify(plain),'utf8').toString('latin1'),createdAt:1}]);
 const {rt:a}=await party('alice',net);
 const msg=await a.send(R,'bob','Depois do desconhecido');await a.settled();
 await expect(b.receive(R,'alice')).resolves.toBeUndefined();
 const rows=await b.history(R);
 expect(rows.map(r=>r.text)).toEqual(['Depois do desconhecido']);expect(rows[0].id).toBe(msg.id);
 expect(net.inbox.get(DEV.bob)?.filter(e=>e.senderUid==='alice').length).toBe(0);
});

test('foto única: APK antigo só vê o aviso; o contato abre uma vez, a mídia some e quem mandou vê "aberta"',async()=>{
 const net=relay(),{rt:a}=await party('alice',net),{rt:b}=await party('bob',net);
 const photo=Uint8Array.from([137,80,78,71,1,2,3,4,5]);
 await expect(a.sendMedia(R,'bob',{data:photo,name:'doc.pdf',mime:'application/pdf'},null,true)).rejects.toThrow('só para fotos');
 const sent=await a.sendMedia(R,'bob',{data:photo,name:'praia.png',mime:'image/png'},null,true);
 expect(sent.status).toBe('sent');expect(sent.once).toBe(true);expect(sent.text).toBe('Foto');
 const wire=net.sent.find(s=>s.plain.once)!.plain;
 expect(wire.text).toBe(ONCE_FALLBACK);expect(wire.media).toBeUndefined();
 await b.receive(R,'alice');
 const got=(await find(b,sent.id))!;
 expect(got.once).toBe(true);expect(got.text).toBe('Foto');expect(got.media?.mime).toBe('image/png');
 const opened=await b.openOnce(R,'alice',sent.id);
 expect(Array.from(opened.data)).toEqual(Array.from(photo));
 const after=(await find(b,sent.id))!;
 expect(after.opened).toBe(true);expect(after.media).toBeUndefined();
 await expect(b.openOnce(R,'alice',sent.id)).rejects.toThrow('já aberta');
 await b.settled();
 await a.receive(R,'bob');
 const mine=(await find(a,sent.id))!;
 expect(mine.opened).toBe(true);expect(mine.media).toBeUndefined();
 expect(net.removed).toContain(sent.media!.mediaId);
 // O ponteiro não está mais em nenhum lugar do banco local de quem recebeu.
 expect(JSON.stringify([...(await party('bob',net)).storage.data])).not.toContain(sent.media!.key);
});

test('foto única: se a remoção no servidor falhar, fica na fila persistente e sai na sincronização',async()=>{
 const net=relay(),{rt:a,storage,transport}=await party('alice',net),{rt:b}=await party('bob',net);
 const sent=await a.sendMedia(R,'bob',{data:Uint8Array.from([1,2,3,4]),name:'x.jpg',mime:'image/jpeg'},null,true);
 await b.receive(R,'alice');await b.openOnce(R,'alice',sent.id);await b.settled();
 // Servidor recusa a remoção (rede caiu no meio): o ponteiro some, mas o arquivo fica registrado para remover.
 const call=transport.call;let fail=true;
 transport.call=(async(op:string,actor:string|null,p:Record<string,any>)=>{if(op==='mediaRemove'&&fail)throw Object.assign(new Error('Sem rede'),{status:503});return call(op,actor,p);}) as typeof call;
 await a.receive(R,'bob');
 expect((await find(a,sent.id))?.opened).toBe(true);expect((await find(a,sent.id))?.media).toBeUndefined();
 expect(net.removed).not.toContain(sent.media!.mediaId);
 expect(storage.data.has('ferv.v3.rm.'+sent.media!.mediaId)).toBe(true);
 // "App fechou e abriu": outra instância no mesmo banco reprocessa a fila ao sincronizar.
 fail=false;
 const {rt:again}=await party('alice',net,storage);
 await again.flushPending();
 expect(net.removed).toContain(sent.media!.mediaId);
 expect(storage.data.has('ferv.v3.rm.'+sent.media!.mediaId)).toBe(false);
});

test('foto única não pode ser aberta por quem mandou',async()=>{
 const net=relay(),{rt:a}=await party('alice',net);await party('bob',net);
 const sent=await a.sendMedia(R,'bob',{data:Uint8Array.from([1,2,3]),name:'x.jpg',mime:'image/jpeg'},null,true);
 await expect(a.openOnce(R,'alice',sent.id)).rejects.toThrow('indisponível');
});

test('fila de envio sobrevive a fechar o app: a mensagem já está gravada quando send() volta',async()=>{
 const net=relay(),storage=memoryStore(),{rt:a,transport}=await party('alice',net,storage);
 // Rede travada: o núcleo nunca termina o envio nesta instância.
 transport.hang=true;
 const msg=await a.send(R,'bob','Escrevi e fechei o app');
 // "App fechou": outra instância abre o mesmo banco cifrado. A mensagem continua lá, pendente.
 const {rt:again}=await party('alice',net,storage);
 const row=await find(again,msg.id);
 expect(row?.text).toBe('Escrevi e fechei o app');expect(row?.status).toBe('pending');
 expect(await again.flushPending()).toBe(1);
 expect((await find(again,msg.id))?.status).toBe('sent');
 expect([...storage.data.keys()].some(k=>k.startsWith('ferv.v3.pending.'))).toBe(false);
 const {rt:b}=await party('bob',net);await b.receive(R,'alice');
 expect((await find(b,msg.id))?.text).toBe('Escrevi e fechei o app');
});

test('fila: sem rede continua pendente e na ordem; pendentes antigos (sem fila) também saem',async()=>{
 const net=relay(),storage=memoryStore(),{rt:a}=await party('alice',net,storage);
 net.offline.add('alice');
 const one=await a.send(R,'bob','primeira');const two=await a.send(R,'bob','segunda');await a.settled();
 expect((await find(a,one.id))?.status).toBe('pending');
 // Linha pendente gravada por uma versão antiga do app (sem a chave de fila).
 const legacy:LocalChatMessage={id:'e'.repeat(32),requestId:R,from:'alice',to:'bob',text:'antiga',createdAt:1,status:'pending',copies:[],targetDevices:[]};
 storage.data.set('ferv.v3.message.'+encodeURIComponent(R)+'.alice.'+legacy.id,JSON.stringify(legacy));
 net.offline.delete('alice');
 const {rt:again}=await party('alice',net,storage);
 expect(await again.flushPending()).toBe(3);
 const order=net.sent.map(s=>s.plain.text);
 expect(order).toEqual(['antiga','primeira','segunda']);
 expect(two.id).not.toBe(one.id);
});

test('histórico paginado: últimas N, mais antigas sob demanda; conversa antiga é indexada uma vez',async()=>{
 const net=relay(),storage=memoryStore();
 const base='ferv.v3.message.'+encodeURIComponent(R)+'.';
 for(let i=0;i<120;i++){
  const id=i.toString(16).padStart(32,'0'),from=i%2?'bob':'alice';
  storage.data.set(base+from+'.'+id,JSON.stringify({id,requestId:R,from,to:from==='bob'?'alice':'bob',text:'m'+i,createdAt:1700000000000+i*1000,status:from==='alice'?'sent':'received'}));
 }
 // Outra conversa com prefixo parecido não se mistura.
 storage.data.set('ferv.v3.message.'+encodeURIComponent(R+'x')+'.alice.'+'9'.repeat(32),JSON.stringify({id:'9'.repeat(32),requestId:R+'x',from:'alice',to:'bob',text:'outra',createdAt:1800000000000,status:'sent'}));
 const {rt:a}=await party('alice',net,storage);
 const first=await a.historyPage(R);
 expect(first.rows.length).toBe(HISTORY_PAGE);expect(first.more).toBe(true);
 expect(first.rows[0].text).toBe('m70');expect(first.rows[first.rows.length-1].text).toBe('m119');
 const second=await a.historyPage(R,100);
 expect(second.rows[0].text).toBe('m20');expect(second.more).toBe(true);
 const all=await a.historyPage(R,500);
 expect(all.rows.length).toBe(120);expect(all.more).toBe(false);
 expect(all.rows.map(r=>r.text)).toEqual(Array.from({length:120},(_,i)=>'m'+i));
 // Mensagem nova entra no índice e aparece primeiro na página.
 const fresh=await a.send(R,'bob','nova');
 const last=await a.historyPage(R,1);
 expect(last.rows.map(r=>r.id)).toEqual([fresh.id]);
 expect(storage.data.get('ferv.v3.idxready.'+encodeURIComponent(R))).toBe('1');
});
