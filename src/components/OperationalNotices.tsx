import {Modal,ScrollView,Text,View} from 'react-native';
import {BackHeader,Screen} from './ui';
import {usageNotices,privacyNotices} from '@/lib/operationalNotices';
import { useTheme } from '@/theme';
export type NoticeKind='usage'|'privacy';
export function OperationalNotices({kind,onClose}:{kind:NoticeKind|null;onClose:()=>void}){
  const { T } = useTheme();
 const data=kind==='privacy'?privacyNotices:usageNotices;
 return <Modal visible={kind!==null} onRequestClose={onClose} animationType="slide"><Screen edges={['top','bottom']}><BackHeader title={kind==='privacy'?'Avisos de privacidade':'Condições de uso'} onBack={onClose}/><ScrollView contentContainerStyle={{padding:20,gap:16}}>
 {data.map(([title,body])=><View key={title} style={{gap:5}}><Text style={T.label}>{title}</Text><Text style={T.bodyMuted}>{body}</Text></View>)}
 </ScrollView></Screen></Modal>;
}
