import {useRouter} from 'expo-router';
import {chatV3Enabled} from '@/lib/chatV3Enabled';
import {useEffect,useState} from 'react';
import {Text,View} from 'react-native';
import {useAuth} from '@/context/AuthProvider';
import {Chip,Field,GhostButton,Notice,PrimaryButton} from '@/components/ui';
import {Empty,Feedback,RelationPerson,Reveal,SocialScreen,useRelations} from '@/components/SocialUI';
import {ALBUM_DAYS,archiveAlbum,createAlbum,grantAlbum,watchSharedAlbum,renameAlbum,revokeAlbum,watchAlbums,watchShares,type Album,type AlbumShare} from '@/lib/albums';
import {friendlyError} from '@/lib/errors';
import {C,T} from '@/theme';

function SharedAlbum({share}:{share:AlbumShare}){
 const router=useRouter();
 const [album,setAlbum]=useState<Album|null>(null);
 useEffect(()=>{setAlbum(null);const left=share.expiresAt.toMillis()-Date.now();if(left<=0)return;const stop=watchSharedAlbum(share.albumId,setAlbum,()=>setAlbum(null));const timer=setTimeout(()=>{setAlbum(null);stop();},Math.min(left,2147483647));return()=>{clearTimeout(timer);stop();};},[share.albumId,share.expiresAt]);
 return album&&share.expiresAt.toMillis()>Date.now()?<RelationPerson uid={share.owner} detail={album.title}><Text style={T.small}>Acesso até {share.expiresAt.toDate().toLocaleString('pt-BR')}</Text>{chatV3Enabled?<PrimaryButton title="Abrir álbum" onPress={()=>router.push({pathname:'/album/[id]',params:{id:share.albumId}})}/>:null}</RelationPerson>:null;
}
export default function Albuns(){
 const uid=useAuth().user?.uid??'',router=useRouter();
 const [albums,setAlbums]=useState<Album[]>([]),[outgoing,setOutgoing]=useState<AlbumShare[]>([]),[incoming,setIncoming]=useState<AlbumShare[]>([]),[title,setTitle]=useState(''),[edit,setEdit]=useState<string|null>(null),[selected,setSelected]=useState<string|null>(null),[viewer,setViewer]=useState<string|null>(null),[days,setDays]=useState<number>(7),[tab,setTab]=useState<'mine'|'shared'>('mine'),[error,setError]=useState<string|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[confirm,setConfirm]=useState<string|null>(null);
 const contacts=useRelations('requests',uid);
 const others=[...new Set([...contacts.sent,...contacts.received].filter(x=>x.status==='accepted').map(x=>x.from===uid?x.to:x.from))];
 useEffect(()=>{let active=true;setAlbums([]);setOutgoing([]);setIncoming([]);setError(null);setLoading(true);if(!uid){setLoading(false);return;}
 let pending=3;const done=()=>{if(active&&--pending<=0)setLoading(false);};const fail=(e:Error)=>{if(active){setError(friendlyError(e));setLoading(false);}};
 let aReady=false,bReady=false,cReady=false;
 const a=watchAlbums(uid,v=>{if(active){setAlbums(v);if(!aReady){aReady=true;done();}}},fail);
 const b=watchShares(uid,'owner',v=>{if(active){setOutgoing(v);if(!bReady){bReady=true;done();}}},fail);
 const c=watchShares(uid,'viewer',v=>{if(active){setIncoming(v);if(!cReady){cReady=true;done();}}},fail);
 return()=>{active=false;a();b();c();};},[uid]);
 async function act(fn:()=>Promise<unknown>){if(busy||!uid)return;setBusy(true);setError(null);try{await fn();}catch(e){setError(friendlyError(e));}finally{setBusy(false);}}
 async function save(){await act(async()=>{if(edit)await renameAlbum(edit,title);else await createAlbum(uid,title);setTitle('');setEdit(null);});}
 return <SocialScreen title="Álbuns" icon="albums">
 <View style={{flexDirection:'row',gap:8}}><Chip label="Meus álbuns" on={tab==='mine'} onPress={()=>setTab('mine')}/><Chip label="Compartilhados" on={tab==='shared'} onPress={()=>setTab('shared')}/></View>
 <Notice>Álbuns privados com autorização temporária. {chatV3Enabled?'O catálogo de mídia é protegido por aparelho.':'O servidor de mídia ainda não foi liberado.'}</Notice>
 <Feedback loading={loading||busy} error={error||contacts.error}/>
 {tab==='mine'?<>
 <Field label={edit?'Renomear álbum':'Nome do novo álbum'} value={title} onChangeText={setTitle} maxLength={60}/>
 <PrimaryButton title={edit?'Salvar nome':'Criar álbum'} disabled={!title.trim()} loading={busy} onPress={()=>void save()}/>
 {edit?<GhostButton title="Cancelar edição" onPress={()=>{setEdit(null);setTitle('');}}/>:null}
 {!loading&&!albums.length?<Empty icon="albums" text="Nenhum álbum criado" detail="Crie seu primeiro álbum privado."/>:null}
 {albums.map(album=><Reveal key={album.id}><View style={{padding:14,borderWidth:1,borderColor:C.border,borderRadius:18,gap:10}}>
 <Text style={T.title}>{album.title}</Text><Text style={T.small}>Privado</Text>{chatV3Enabled?<PrimaryButton title="Abrir arquivos" onPress={()=>router.push({pathname:'/album/[id]',params:{id:album.id}})}/>:null}
 <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}><Chip label="Renomear" on={edit===album.id} onPress={()=>{setEdit(album.id);setTitle(album.title);}}/><Chip label="Autorizações" on={selected===album.id} onPress={()=>{setSelected(selected===album.id?null:album.id);setViewer(null);}}/><Chip label="Arquivar" on={confirm===album.id} onPress={()=>setConfirm(confirm===album.id?null:album.id)}/></View>
 {confirm===album.id?<><Text style={T.small}>Arquivar desativa todos os acessos a este álbum. Não é possível restaurá-lo nesta versão.</Text><GhostButton danger title="Confirmar arquivamento" onPress={()=>void act(async()=>{await archiveAlbum(album.id);setConfirm(null);setSelected(null);})}/></>:null}
 {selected===album.id?<><Text style={T.label}>Autorizar contato</Text>{!others.length?<Text style={T.small}>Nenhuma solicitação de conversa aceita.</Text>:null}
 {others.map(id=><RelationPerson uid={id} key={id}><Chip label="Selecionar contato" on={viewer===id} onPress={()=>setViewer(id)}/></RelationPerson>)}
 <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{ALBUM_DAYS.map(d=><Chip key={d} label={d+' dia(s)'} on={days===d} onPress={()=>setDays(d)}/>)}</View>
 <PrimaryButton title="Autorizar acesso" disabled={!viewer} loading={busy} onPress={()=>{if(viewer)void act(()=>grantAlbum(uid,album.id,viewer,days));}}/>
 <Text style={T.label}>Acessos concedidos</Text>{outgoing.filter(s=>s.albumId===album.id).map(s=><RelationPerson uid={s.viewer} key={s.id} detail={s.expiresAt.toMillis()>Date.now()?'Até '+s.expiresAt.toDate().toLocaleDateString('pt-BR'):'Expirado'}><GhostButton title="Revogar acesso" danger onPress={()=>void act(()=>revokeAlbum(s.id))}/></RelationPerson>)}</>:null}
 </View></Reveal>)}
 </>:<>{!loading&&!incoming.length?<Empty icon="lock" text="Nenhum álbum compartilhado" detail="As autorizações de outras pessoas aparecem aqui."/>:null}{incoming.map(s=><SharedAlbum key={s.id} share={s}/>)}</>}
 </SocialScreen>;
}
