import {useRef,useState} from 'react';
import {Text,View} from 'react-native';
import {Chip,GhostButton,PrimaryButton} from './ui';
import {REPORT_REASONS,reportProfile,setPrivateItem,type ReportReason} from '@/lib/social';
import {friendlyError} from '@/lib/errors';
import { useTheme } from '@/theme';

export function PersonActions({uid,other,favorite,onBlocked}:{uid:string;other:string;favorite:boolean;onBlocked:()=>void}){
  const { C, T } = useTheme();
 const [mode,setMode]=useState<'none'|'block'|'report'>('none'),[reason,setReason]=useState<ReportReason|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const lock=useRef(false);
 async function act(fn:()=>Promise<void>,ok:string){if(lock.current)return;lock.current=true;setBusy(true);setError('');setMessage('');try{await fn();setMode('none');setReason(null);setMessage(ok);}catch(e){setError(friendlyError(e));}finally{lock.current=false;setBusy(false);}}
 return <View style={{gap:8}}>
 <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
 <Chip label={favorite?'Favoritado':'Favoritar'} on={favorite} onPress={()=>void act(()=>setPrivateItem('favorites',uid,other,!favorite),favorite?'Removido dos favoritos.':'Salvo nos favoritos.')}/>
 <Chip label="Bloquear" on={mode==='block'} onPress={()=>{if(!busy)setMode(mode==='block'?'none':'block');}}/>
 <Chip label="Denunciar" on={mode==='report'} onPress={()=>{if(!busy)setMode(mode==='report'?'none':'report');}}/>
 </View>
 {mode==='block'?<><Text style={T.bodyMuted}>Impedir novas interações com este perfil? Você poderá desbloquear em Perfil. As interações anteriores ficam indisponíveis enquanto o bloqueio estiver ativo.</Text><PrimaryButton title="Confirmar bloqueio" loading={busy} onPress={()=>void act(async()=>{await setPrivateItem('blocks',uid,other,true);onBlocked();},'Perfil bloqueado.')}/><GhostButton title="Cancelar" onPress={()=>setMode('none')}/></>:null}
 {mode==='report'?<><Text style={T.label}>Motivo da denúncia</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{REPORT_REASONS.map(r=><Chip key={r.id} label={r.label} on={reason===r.id} onPress={()=>setReason(r.id)}/>)}</View><PrimaryButton title="Enviar denúncia" disabled={!reason} loading={busy} onPress={()=>{if(reason)void act(()=>reportProfile(uid,other,reason),'Denúncia registrada.');}}/><GhostButton title="Cancelar" onPress={()=>setMode('none')}/></>:null}
 {message?<Text style={T.small} accessibilityLiveRegion="polite">{message}</Text>:null}{error?<Text style={[T.small,{color:C.danger}]} accessibilityLiveRegion="polite">{error}</Text>:null}
 </View>;
}
