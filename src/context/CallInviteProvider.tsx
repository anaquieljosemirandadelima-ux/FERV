import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {useRouter,usePathname} from 'expo-router';
import {Text,View,AppState} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useAuth} from './AuthProvider';
import {chatV3Enabled} from '@/lib/chatV3Enabled';
import {watchCallInvite} from '@/lib/callInvites';
import type {CallInvite} from '@/lib/callProtocol';
import {PrimaryButton,GhostButton} from '@/components/ui';
import { useTheme, makeStyles } from '@/theme';
const Context=createContext<CallInvite|null>(null);
export const useCallInvite=()=>useContext(Context);
export function CallInviteProvider({children}:{children:ReactNode}){
  const { T } = useTheme(); const st = useSt();
 const {status,user}=useAuth(),uid=status==='ready'?user?.uid:null;
 const [invite,setInvite]=useState<CallInvite|null>(null),[dismissed,setDismissed]=useState(''),[active,setActive]=useState(AppState.currentState==='active');
 const router=useRouter(),path=usePathname(),insets=useSafeAreaInsets();
 useEffect(()=>{setInvite(null);setDismissed('');if(!uid||!chatV3Enabled)return;return watchCallInvite(uid,setInvite);},[uid]);
 useEffect(()=>{const sub=AppState.addEventListener('change',s=>setActive(s==='active'));return()=>sub.remove();},[]);
 const show=!!invite&&active&&dismissed!==invite.callId&&path!=='/chat/'+invite.requestId&&path!=='/chat/'+encodeURIComponent(invite.requestId);
 return <Context.Provider value={invite}>{children}{show&&invite?<View style={[st.banner,{top:insets.top+8}]}><Text style={T.title}>{invite.mode==='video'?'Chamada de vídeo':'Chamada de áudio'} recebida</Text><Text style={T.small}>Abra a conversa para verificar o contato e atender ou recusar.</Text><PrimaryButton title="Abrir chamada" onPress={()=>router.push({pathname:'/chat/[id]',params:{id:invite.requestId}})}/><GhostButton title="Ocultar aviso" onPress={()=>setDismissed(invite.callId)}/></View>:null}</Context.Provider>;
}
const useSt=makeStyles(({ C }) => ({banner:{position:'absolute',left:16,right:16,padding:16,gap:8,backgroundColor:C.bg,borderWidth:1,borderColor:C.border,borderRadius:20,elevation:16,zIndex:100,shadowColor: C.shadow,shadowOpacity:.15,shadowRadius:12}}));
