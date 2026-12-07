import {encode64,decode64,mediaDigest,DIRECT_MAX} from './mediaCrypto';
export const DIRECT_CHUNK=12*1024;
export function directFrame(data:Uint8Array,index:number){
 return JSON.stringify({type:'part',index,data:encode64(data.slice(index*DIRECT_CHUNK,(index+1)*DIRECT_CHUNK))});
}
export function directCollector(bytes:number,digest:string){
 if(!Number.isSafeInteger(bytes)||bytes<=40||bytes>DIRECT_MAX+40||!/^[a-f0-9]{64}$/.test(digest))throw Error('Transferência inválida.');
 const result=new Uint8Array(bytes);let offset=0,index=0,done=false;
 return {push(raw:string){
  if(done||typeof raw!=='string'||raw.length>17000)throw Error('Quadro inválido.');
  const p=JSON.parse(raw);
  if(p.type==='finish'){
   if(offset!==bytes||mediaDigest(result)!==digest)throw Error('Arquivo incompleto ou adulterado.');
   done=true;return result;
  }
  if(p.type!=='part'||p.index!==index||typeof p.data!=='string')throw Error('Sequência de transferência inválida.');
  const b=decode64(p.data);if(b.length!==Math.min(DIRECT_CHUNK,bytes-offset)||!b.length)throw Error('Bloco inválido.');
  result.set(b,offset);offset+=b.length;index++;return null;
 },progress:()=>offset/bytes};
}
