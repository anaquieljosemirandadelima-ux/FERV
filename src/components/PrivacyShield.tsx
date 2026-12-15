import {useEffect,useState} from 'react';
import {AppState,View,Text} from 'react-native';
import {usePreventScreenCapture} from 'expo-screen-capture';
import { useTheme, makeStyles } from '@/theme';
// APK de teste (fora da main) libera capturas para o dono mandar prints. Builds da main continuam protegidos.
const allowCapture=process.env.EXPO_PUBLIC_FERV_ALLOW_CAPTURE==='true';
export function PrivacyShield({enabled}:{enabled:boolean}){
 return enabled&&!allowCapture?<Protected/>:null;
}
function Protected(){
  const { T } = useTheme(); const st = useSt();
 usePreventScreenCapture('ferv-sensitive');
 const [hidden,setHidden]=useState(AppState.currentState!=='active');
 useEffect(()=>{const sub=AppState.addEventListener('change',s=>setHidden(s!=='active'));return()=>sub.remove();},[]);
 return hidden?<View pointerEvents="auto" style={st.shield}><Text style={T.title}>FERV</Text><Text style={T.small}>Conteúdo protegido</Text></View>:null;
}
const useSt=makeStyles(({ C }) => ({shield:{position:'absolute',top:0,right:0,bottom:0,left:0,backgroundColor:C.bg,justifyContent:'center',alignItems:'center',zIndex:999,elevation:999,gap:8}}));
