'use strict';
// Contagem de itens dos álbuns do próprio dono (tela Álbuns: "3 itens").
// Só metadados que o servidor já guarda para a cota: nenhum nome de arquivo, chave, tipo ou conteúdo cifrado
// sai daqui, e só o dono autenticado recebe a contagem dos próprios álbuns ativos.
const MAX=100;
function albumService({auth,db}){
 async function counts(token,input){
  const {uid}=await auth.verifyIdToken(token,true);
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid))throw Error('Invalid account');
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length)throw Error('Invalid album count request');
  const [albums,items]=await Promise.all([
   db.collection('albums').where('owner','==',uid).limit(MAX).get(),
   // Itens próprios de álbum: sem destinatário (as cópias enviadas a contatos têm targetUid e expiram).
   db.collection('chatV3Media/'+uid+'/items').where('targetUid','==',null).select('albumId','complete').limit(MAX).get(),
  ]);
  const out={};
  for(const a of albums.docs){const d=a.data();if(d?.owner===uid&&d.archived!==true)out[a.id]=0;}
  for(const m of items.docs){const d=m.data();if(d?.complete===true&&typeof d.albumId==='string'&&Object.hasOwn(out,d.albumId))out[d.albumId]++;}
  return {counts:out};
 }
 return {counts};
}
module.exports={albumService};
