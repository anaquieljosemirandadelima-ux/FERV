import {useRef,type ReactNode} from 'react';
import {Animated,PanResponder,View,type StyleProp,type ViewStyle} from 'react-native';
import {Icon} from '@/components/Icon';
import { useTheme, makeStyles } from '@/theme';

// Arrastar a mensagem para a direita responde a ela (como no WhatsApp). Toque longo continua copiando o texto.
// style: a largura máxima fica aqui (fora do balão). Sem ela o balão calcula % de si mesmo e o Android quebra o texto letra por letra.
export function SwipeReply({children,onReply,enabled=true,style}:{children:ReactNode;onReply:()=>void;enabled?:boolean;style?:StyleProp<ViewStyle>}){
  const { C } = useTheme(); const st = useSt();
 const x=useRef(new Animated.Value(0)).current,cb=useRef(onReply);cb.current=onReply;
 const pan=useRef(PanResponder.create({
  onMoveShouldSetPanResponder:(_,g)=>g.dx>12&&Math.abs(g.dy)<Math.abs(g.dx)*0.6,
  onPanResponderMove:(_,g)=>x.setValue(Math.max(0,Math.min(84,g.dx))),
  onPanResponderRelease:(_,g)=>{if(g.dx>60)cb.current();Animated.spring(x,{toValue:0,useNativeDriver:true,bounciness:6,speed:18}).start();},
  onPanResponderTerminate:()=>Animated.spring(x,{toValue:0,useNativeDriver:true}).start(),
  onPanResponderTerminationRequest:()=>false,
 })).current;
 if(!enabled)return <View style={style}>{children}</View>;
 const iconOpacity=x.interpolate({inputRange:[0,30,60],outputRange:[0,0.4,1]}),iconScale=x.interpolate({inputRange:[0,60],outputRange:[0.6,1],extrapolate:'clamp'});
 return <View style={style} {...pan.panHandlers}>
  <Animated.View style={[st.icon,{opacity:iconOpacity,transform:[{scale:iconScale}]}]} pointerEvents="none"><Icon name="reply" size={18} color={C.ink} stroke={2.2}/></Animated.View>
  <Animated.View style={{transform:[{translateX:x}]}}>{children}</Animated.View>
 </View>;
}
const useSt=makeStyles(({ C }) => ({icon:{position:'absolute',left:10,top:'50%',marginTop:-16,width:32,height:32,borderRadius:16,backgroundColor:C.field,alignItems:'center',justifyContent:'center'}}));
