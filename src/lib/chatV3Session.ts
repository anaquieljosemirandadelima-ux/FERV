import {peerFromId} from './chatIds';
import {onAuthStateChanged} from 'firebase/auth';
import {auth} from './firebase';
import {openChatV3,type ChatV3Runtime} from './chatV3Runtime';
import {resetV3Store} from './chatV3Store';
import {signInWithGoogle} from './googleSignIn';
import {registerSessionCloser} from './localDeletion';

// Uma única sessão criptográfica por conta, compartilhada por conversas e álbuns.
// Antes cada tela abria e fechava o banco cifrado e refazia a verificação do aparelho a cada entrada
// ("Abrindo conversa protegida…" toda vez), e o álbum abria uma segunda instância concorrente.
type Device={deviceId:string;registered:boolean};
type Session={uid:string;runtime:Promise<ChatV3Runtime>;device:Promise<Device>|null};
let current:Session|null=null,watching=false;
export class DeviceReplacedError extends Error{constructor(){super('Suas conversas estão ativas em outro celular.');}}

function watchAuth(){
 if(watching)return;watching=true;
 // Logout ou troca de conta: fecha a sessão anterior para não vazar estado entre contas.
 onAuthStateChanged(auth(),u=>{if(current&&current.uid!==u?.uid)void dropChatSession();});
}
export function chatRuntime(uid:string):Promise<ChatV3Runtime>{
 watchAuth();
 if(current?.uid===uid)return current.runtime;
 const previous=current;
 const runtime=(previous?previous.runtime.then(r=>r.close()).catch(()=>{}):Promise.resolve()).then(()=>openChatV3(uid));
 const session:Session={uid,runtime,device:null};current=session;
 runtime.catch(()=>{if(current===session)current=null;});
 return runtime;
}
async function activate(rt:ChatV3Runtime,interactive=true){
 try{return await rt.replace();}catch(e){
  if(!interactive)throw e;
  // O servidor pede login recente para assumir a conta neste celular: confirma com o Google e tenta de novo.
  if(!await signInWithGoogle())throw new Error('Entre com o Google para usar as conversas neste celular.');
  return rt.replace();
 }
}
// Garante este aparelho ativo (mesmo fluxo para conversa e álbum). Resultado reaproveitado enquanto a sessão estiver aberta.
// Se outro celular assumiu a conta, lança DeviceReplacedError: só a pessoa decide usar aqui (takeOverHere).
export function chatDevice(uid:string,interactive=true):Promise<Device>{
 const run=chatRuntime(uid),session=current!;
 if(session.device)return session.device;
 const device=run.then(async rt=>{
  let r;
  try{r=await rt.resolve();}catch(e){if(e instanceof Error&&/revogado/.test(e.message))throw new DeviceReplacedError();throw e;}
  if(!r.deviceId)r=await activate(rt,interactive);
  if(!r.deviceId)throw new Error('Não foi possível ativar este celular.');
  return {deviceId:r.deviceId,registered:r.registered};
 });
 session.device=device;
 device.catch(()=>{if(session.device===device)session.device=null;});
 return device;
}
// Conversa aberta na tela agora (a própria tela cuida dela).
let openConversation:string|null=null;
export function setOpenConversation(id:string|null){openConversation=id;}
// Ao abrir o app: deixa este celular pronto para receber (publica a chave) e entrega mensagens que estavam na fila.
// Silencioso: nunca abre login; celular substituído (revogado) continua esperando o toque em "Usar neste celular".
// Também recebe em segundo plano as conversas aceitas, para o contato ver os dois tiques sem você abrir a conversa.
export async function warmChat(uid:string,conversations:string[]=[]){
 try{
  await chatDevice(uid,false);const rt=await chatRuntime(uid);
  // A conversa aberta na tela já recebe sozinha; aqui só as outras recentes, sem furar a fila dela.
  const others=conversations.filter(id=>id!==openConversation).slice(0,8);
  // Primeiro sai o que eu mandei (fila), depois recebe as outras conversas.
  await rt.flushPending().catch(()=>{});
  for(const id of others){const peer=peerFromId(id,uid);if(peer)await rt.receive(id,peer).catch(()=>{});}
 }catch{/* tenta de novo no próximo retorno ao app */}
}
// Celular substituído: apaga só o banco local deste celular e assume a conta aqui. Exige toque explícito.
export async function takeOverHere(uid:string){
 const session=current;current=null;
 if(session)await session.runtime.then(r=>r.close()).catch(()=>{});
 await resetV3Store(uid);
 return chatDevice(uid);
}
export async function dropChatSession(){
 const session=current;current=null;
 if(session)await session.runtime.then(r=>r.close()).catch(()=>{});
}
registerSessionCloser(dropChatSession);
