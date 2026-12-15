import { useEffect,useRef,useState,type ReactNode } from 'react';
import { AccessibilityInfo,ActivityIndicator,Animated,ScrollView,Text,View } from 'react-native';
import { Image } from 'expo-image';
import { S, useTheme, makeStyles } from '@/theme';
import { TAB_BAR_SPACE } from './TabBar';
import { Icon,type IconName } from './Icon';
import { GhostButton,TabHeader,Screen } from './ui';
import { friendlyError } from '@/lib/errors';
import { watchRelationProfile,watchRelations,watchPrivateList,type PrivateList,type Relation,type Kind } from '@/lib/social';
import type { PublicProfile } from '@/lib/profile';

export function Reveal({children,delay=0}:{children:ReactNode;delay?:number}){
  const value=useRef(new Animated.Value(1)).current;
  useEffect(()=>{let active=true;let animation:Animated.CompositeAnimation|undefined;const listener=AccessibilityInfo.addEventListener('reduceMotionChanged',enabled=>{if(enabled){animation?.stop();value.setValue(1);}});
    void AccessibilityInfo.isReduceMotionEnabled().then(reduced=>{if(!active||reduced)return;value.setValue(0);animation=Animated.timing(value,{toValue:1,duration:220,delay,useNativeDriver:true});animation.start();}).catch(()=>{value.setValue(1);});
    return()=>{active=false;animation?.stop();listener.remove();};
  },[value,delay]);
  return <Animated.View style={{opacity:value,transform:[{translateY:value.interpolate({inputRange:[0,1],outputRange:[8,0]})}]}}>{children}</Animated.View>;
}
export function SocialScreen({title,icon,children}:{title:string;icon:IconName;children:ReactNode}){
  const styles = useStyles();
 return <Screen><TabHeader title={title} icon={icon}/><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>{children}</ScrollView></Screen>;
}
export function Empty({icon,text,detail}:{icon:IconName;text:string;detail?:string}){
  const { T } = useTheme(); const styles = useStyles();
 return <Reveal><View style={styles.empty}><View style={styles.circle}><Icon name={icon} size={30}/></View><Text style={[T.sheetTitle,{textAlign:'center'}]}>{text}</Text>{detail?<Text style={[T.bodyMuted,{textAlign:'center'}]}>{detail}</Text>:null}</View></Reveal>;
}
export function Feedback({loading,error,retry}:{loading?:boolean;error?:string|null;retry?:()=>void}){
  const { C, T } = useTheme();
 return <>{loading?<ActivityIndicator color={C.ink}/>:null}{error?<View style={{gap:8}}><Text accessibilityLiveRegion="polite" style={[T.small,{color:C.danger}]}>{error}</Text>{retry?<GhostButton title="Tentar novamente" onPress={retry}/>:null}</View>:null}</>;
}
export function PersonCard({profile,detail,children}:{profile:PublicProfile|null;detail?:string;children?:ReactNode}){
  const { T } = useTheme(); const styles = useStyles();
 return <Reveal><View style={styles.card}><View style={styles.person}>{profile?.photoURL?<Image source={{uri:profile.photoURL}} style={styles.avatar} contentFit="cover" transition={180}/>:<View style={[styles.avatar,styles.circle]}><Icon name="user" size={25}/></View>}<View style={{flex:1,gap:4}}><Text style={[T.title,{fontSize:17}]}>{profile?profile.displayName+', '+profile.age:'Perfil indisponível'}</Text>{detail?<Text style={T.small}>{detail}</Text>:null}{profile?.bio?<Text numberOfLines={2} style={T.bodyMuted}>{profile.bio}</Text>:null}</View></View>{children}</View></Reveal>;
}
export function RelationPerson({uid,detail,children,unavailable}:{uid:string;detail?:string;children?:ReactNode;unavailable?:ReactNode}){
  const { T } = useTheme();
 const [profile,setProfile]=useState<PublicProfile|null>(null),[checked,setChecked]=useState(false);
 useEffect(()=>{let active=true;setProfile(null);setChecked(false);const stop=watchRelationProfile(uid,p=>{if(active){setProfile(p);setChecked(true);}},()=>{if(active){setProfile(null);setChecked(true);}});return()=>{active=false;stop();};},[uid]);
 if(!profile)return checked&&unavailable?<View style={{gap:8,padding:10}}><Text style={T.small}>Perfil indisponível</Text>{unavailable}</View>:null;
 return <PersonCard profile={profile} detail={detail}>{children}</PersonCard>;
}
export function useRelations(kind:Kind,uid:string){
 const [sent,setSent]=useState<Relation[]>([]),[received,setReceived]=useState<Relation[]>([]),[error,setError]=useState<string|null>(null),[loading,setLoading]=useState(true),[rev,reload]=useState(0);
 useEffect(()=>{let active=true;let sReady=false,rReady=false;setSent([]);setReceived([]);setError(null);setLoading(true);
 if(!uid){setLoading(false);return;}
 const fail=(e:Error)=>{if(active){setError(friendlyError(e));setLoading(false);}};
 const a=watchRelations(kind,uid,'from',v=>{if(active){setSent(v);sReady=true;if(rReady)setLoading(false);}},fail);
 const b=watchRelations(kind,uid,'to',v=>{if(active){setReceived(v);rReady=true;if(sReady)setLoading(false);}},fail);
 return()=>{active=false;a();b();};
 },[kind,uid,rev]);
 return {sent,received,error,loading,retry:()=>reload(x=>x+1)};
}
const useStyles=makeStyles(({ C }) => ({body:{padding:S.lg,gap:S.md,paddingBottom:TAB_BAR_SPACE+48},empty:{paddingVertical:50,paddingHorizontal:20,alignItems:'center',gap:12},circle:{backgroundColor:C.yellowSoft,alignItems:'center',justifyContent:'center',width:64,height:64,borderRadius:32},card:{borderColor:C.border,borderWidth:1,borderRadius:20,padding:14,gap:12,backgroundColor:C.bg},person:{flexDirection:'row',alignItems:'center',gap:12},avatar:{width:64,height:64,borderRadius:32,backgroundColor:C.field}}));

export function usePrivateList(kind:PrivateList,uid:string){
 const [ids,setIds]=useState<string[]>([]),[error,setError]=useState<string|null>(null),[loading,setLoading]=useState(true),[rev,reload]=useState(0);
 useEffect(()=>{let active=true;setIds([]);setError(null);setLoading(true);
 if(!uid){setLoading(false);return;}
 const stop=watchPrivateList(kind,uid,v=>{if(active){setIds(v);setLoading(false);}},e=>{if(active){setError(friendlyError(e));setLoading(false);}});
 return()=>{active=false;stop();};
 },[kind,uid,rev]);
 return {ids,error,loading,retry:()=>reload(v=>v+1)};
}
