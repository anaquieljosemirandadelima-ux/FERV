import {acceptedContacts,interactionEvents,visibleRelations,latestFirst} from '@/lib/interactions';
import type {Relation} from '@/lib/social';
import {Timestamp} from 'firebase/firestore';
const row=(from:string,to:string,status:Relation['status']='pending',created=10,updated=20):Relation=>({id:from+':'+to,from,to,status,createdAt:Timestamp.fromMillis(created),updatedAt:Timestamp.fromMillis(updated)});
test('lista filtra bloqueados e relações que não pertencem ao usuário',()=>expect(visibleRelations('a',[row('a','b'),row('c','a'),row('b','c')],['b']).map(x=>x.id)).toEqual(['c:a']));
test('conversas legadas cruzadas não duplicam contato aceito',()=>expect(acceptedContacts('a',[row('a','b','accepted'),row('b','a','accepted',10,30),row('a','c')]).map(x=>x.id)).toEqual(['b:a']));
test('aceite ordena pelo horário de resposta, não pelo envio',()=>expect(interactionEvents('a',[row('b','a','pending',50)],[row('d','a')],[row('a','c','accepted',1,100)],['d']).map(x=>x.key)).toEqual(['accepted:a:c:100','like:b:a:50']));
test('ordenação não altera lista original',()=>{const rows=[row('a','b','pending',1),row('a','c','pending',20)];expect(latestFirst(rows)[0].id).toBe('a:c');expect(rows[0].id).toBe('a:b');});
