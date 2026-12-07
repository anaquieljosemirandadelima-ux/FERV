import {useEffect,useRef,useState} from 'react';
import {ScrollView,Text,View,AppState} from 'react-native';
import {useLocalSearchParams,useRouter} from 'expo-router';
import {doc,getDocFromServer} from 'firebase/firestore';
import {useAuth} from '@/context/AuthProvider';
import {BackHeader,GhostButton,Notice,PrimaryButton,Screen,Chip} from '@/components/ui';
import {openChatV3,type ChatV3Runtime} from '@/lib/chatV3Runtime';
import {chatV3Enabled} from '@/lib/chatV3Enabled';
import {watchSharedAlbum,watchShares,type Album,type AlbumShare} from '@/lib/albums';
import {MediaPreview,type PreviewData} from '@/components/MediaPreview';
import {pickMedia} from '@/lib/mediaPicker';
import {type MediaPointer} from '@/lib/mediaCrypto';
import {db} from '@/lib/firebase';
import {friendlyError} from '@/lib/errors';
import {T,C} from '@/theme';
let closing:Promise<unknown>=Promise.resolve();
export default function AlbumMedia(){
 const uid=useAuth().user?.uid??'',router=useRouter(),params=useLocalSearchParams<{id:string}>(),id=typeof params.id==='string'?params.id:'';
 const [album,setAlbum]=useState<Album|null>(null),[rt,setRt]=useState<ChatV3Runtime|null>(null),[active,setActive]=useState(false),[items,setItems]=useState<MediaPointer[]>([]),[shares,setShares]=useState<AlbumShare[]>([]),[selected,setSelected]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[rev,setRev]=useState(0),[preview,setPreview]=useState<PreviewData|null>(null);
 const lock=useRef(false),generation=useRef(0);
 useEffect(()=>{
  let live=true,instance:ChatV3Runtime|undefined;const g=++generation.current;setAlbum(null);setRt(null);setActive(false);setItems([]);setShares([]);setSelected(null);setError('');
  if(!uid||!id||!chatV3Enabled)return;
  const watch=watchSharedAlbum(id,a=>{if(live){setAlbum(a);if(!a){setItems([]);setPreview(null);}}},()=>{if(live){setAlbum(null);setItems([]);setPreview(null);setError('Acesso ao álbum indisponível.');}});
  const stop=watchShares(uid,'owner',s=>{if(live)setShares(s.filter(x=>x.albumId===id&&x.expiresAt.toMillis()>Date.now()));},()=>{if(live)setShares([]);});
  const task=closing.catch(()=>{}).then(async()=>{const snap=await getDocFromServer(doc(db(),'albums',id));if(!live||!snap.exists())return;instance=await openChatV3(uid);if(!live)return;const resolved=await instance.resolve();if(live){setRt(instance);setActive(!!resolved.deviceId);if(resolved.deviceId)setItems(await instance.albumItems(id));}}).catch(e=>{if(live)setError(friendlyError(e));});
  const sub=AppState.addEventListener('change',s=>{if(s!=='active')setItems([]);else if(instance&&generation.current===g)void getDocFromServer(doc(db(),'albums',id)).then(snap=>{if(snap.exists())return instance!.albumItems(id);return [];}).then(rows=>{if(live)setItems(rows);}).catch(()=>setItems([]));});
  return()=>{live=false;++generation.current;watch();stop();sub.remove();closing=task.then(()=>instance?.close()).catch(()=>{});};
 },[uid,id,rev]);
 useEffect(()=>{if(!album||album.owner===uid)return;let live=true;const timer=setInterval(()=>{void getDocFromServer(doc(db(),'albums',id)).catch(()=>{if(live){setAlbum(null);setItems([]);setPreview(null);}});},30000);return()=>{live=false;clearInterval(timer);};},[album?.owner,uid,id]);
 async function act(fn:()=>Promise<void>){if(lock.current||!rt||!album||!active)return;lock.current=true;setBusy(true);setError('');const g=generation.current;try{await getDocFromServer(doc(db(),'albums',id));await fn();}catch(e){if(g===generation.current)setError(friendlyError(e));}finally{lock.current=false;if(g===generation.current)setBusy(false);}}
 const owner=album?.owner===uid;
 async function upload(){const file=await pickMedia('gallery');if(!file||!rt)return;await rt.albumUpload(id,file);setItems(await rt.albumItems(id));}
 async function share(p:MediaPointer){if(!rt||!selected)return;const grant=shares.find(s=>s.viewer===selected&&s.expiresAt.toMillis()>Date.now());if(!grant)throw Error('Autorização expirada.');const a=await getDocFromServer(doc(db(),'requests',uid+':'+selected)),b=await getDocFromServer(doc(db(),'requests',selected+':'+uid));const req=a.data()?.status==='accepted'?a:b.data()?.status==='accepted'?b:null;if(!req)throw Error('Contato não aceito.');const data=await rt.downloadMedia(p);const row=await rt.sendMedia(req.id,selected,{data,name:p.name,mime:p.mime},id);if(row.error)throw Error(row.error);setNotice('Arquivo enviado ao contato. Ele precisa sincronizar a conversa para vê-lo no álbum.');}
 return <Screen edges={['top','bottom']}><BackHeader title={album?.title??'Álbum privado'} onBack={()=>router.canGoBack()?router.back():router.replace('/(tabs)/albuns')}/><ScrollView contentContainerStyle={{padding:16,gap:12}}>
 {!chatV3Enabled?<Notice>O armazenamento criptografado está desativado até a liberação do servidor seguro.</Notice>:null}
 {error?<Text style={[T.small,{color:C.danger}]}>{error}</Text>:null}{notice?<Notice>{notice}</Notice>:null}
 {chatV3Enabled&&!active?<><Notice>Ative e verifique este aparelho em uma conversa antes de usar mídia privada.</Notice><GhostButton title="Tentar novamente" onPress={()=>setRev(v=>v+1)}/></>:null}
 {album&&active&&rt?<><Notice>Arquivos de até 2 MB. Acesso controlado no servidor; cópias já exportadas não podem ser apagadas remotamente. Arquivos próprios ficam no álbum até remoção; compartilhamentos respeitam o prazo concedido.</Notice>{owner?<><PrimaryButton title="Adicionar foto ou vídeo" loading={busy} onPress={()=>void act(upload)}/><Text style={T.label}>Compartilhar com contato autorizado</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{shares.filter(s=>s.expiresAt.toMillis()>Date.now()).map(s=><Chip key={s.id} label={s.viewer.slice(0,12)} on={selected===s.viewer} onPress={()=>setSelected(s.viewer)}/>)}</View></>:<GhostButton title="Atualizar catálogo" onPress={()=>void act(async()=>setItems(await rt.albumItems(id)))}/>}
 {!items.length?<Text style={T.small}>Nenhum arquivo disponível neste aparelho. Arquivos compartilhados chegam por conversa criptografada.</Text>:null}
 {items.map(p=><View key={p.mediaId} style={{padding:12,gap:6,borderWidth:1,borderColor:C.border,borderRadius:12}}><Text style={T.title}>{p.name}</Text><Text style={T.small}>{Math.ceil(p.bytes/1024)} KB · {p.mime}</Text><GhostButton title="Abrir / salvar" onPress={()=>void act(async()=>setPreview({data:await rt.downloadMedia(p),name:p.name,mime:p.mime}))}/>{owner?<><PrimaryButton title="Compartilhar arquivo" disabled={!selected} loading={busy} onPress={()=>void act(()=>share(p))}/><GhostButton danger title="Remover arquivo" onPress={()=>void act(async()=>{await rt.removeMedia(p);setItems(await rt.albumItems(id));})}/></>:null}</View>)}
 </>:null}
 </ScrollView><MediaPreview value={preview} onClose={()=>setPreview(null)}/></Screen>;
}
