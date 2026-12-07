// No navegador, não usar localStorage para chaves privadas.
// Um CryptoKey AES-GCM não extraível protege cada registro no IndexedDB.
// Scripts executados na mesma origem ainda têm acesso ao cofre: exige proteção contra XSS.
type RecordValue={key:CryptoKey;iv:Uint8Array<ArrayBuffer>;ciphertext:ArrayBuffer};
const STORE='records',DATABASE='ferv-chat-vault-v2';
let opened:Promise<IDBDatabase>|undefined;
export async function vaultAvailable(){return typeof window!=='undefined'&&window.isSecureContext&&!!window.crypto?.subtle&&!!window.indexedDB;}
function database(){
 if(opened)return opened;
 opened=new Promise<IDBDatabase>((resolve,reject)=>{
   const req=window.indexedDB.open(DATABASE,1);
   req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE);};
   req.onerror=()=>reject(new Error('Armazenamento seguro indisponível no navegador.'));
   req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();opened=undefined;};resolve(db);};
 }).catch(e=>{opened=undefined;throw e;});
 return opened;
}
async function load(name:string):Promise<RecordValue|undefined>{
 if(!await vaultAvailable())throw new Error('Use HTTPS e permita o armazenamento do navegador.');
 const db=await database();
 return new Promise((resolve,reject)=>{
 const tx=db.transaction(STORE,'readonly'),req=tx.objectStore(STORE).get(name);
 req.onsuccess=()=>resolve(req.result as RecordValue|undefined);req.onerror=()=>reject(new Error('Falha ao ler o cofre.'));
 tx.onabort=()=>reject(new Error('Falha ao ler o cofre.'));
 });
}
export async function vaultGet(name:string){
 const record=await load(name);if(!record)return null;
 const plain=await window.crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData:new TextEncoder().encode(name)},record.key,record.ciphertext);
 return new TextDecoder().decode(plain);
}
export async function vaultSet(name:string,value:string){
 if(!await vaultAvailable())throw new Error('Cofre indisponível.');
 const key=await window.crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const iv=window.crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await window.crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(name)},key,new TextEncoder().encode(value));
 const db=await database();
 await new Promise<void>((resolve,reject)=>{
 const tx=db.transaction(STORE,'readwrite');
 tx.objectStore(STORE).put({key,iv,ciphertext} satisfies RecordValue,name);
 tx.oncomplete=()=>resolve();tx.onerror=()=>reject(new Error('Não foi possível salvar no cofre.'));tx.onabort=()=>reject(new Error('Não foi possível salvar no cofre.'));
 });
}

export async function vaultDelete(name:string){
 if(!await vaultAvailable())throw new Error('Cofre indisponível.');
 const db=await database();
 await new Promise<void>((resolve,reject)=>{
 const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).delete(name);
 tx.oncomplete=()=>resolve();tx.onerror=()=>reject(new Error('Não foi possível limpar o cofre.'));tx.onabort=()=>reject(new Error('Não foi possível limpar o cofre.'));
 });
}

// Only unambiguous account-scoped pins may be enumerated.
export async function vaultDeletePrefix(prefix:string){
 if(!/^ferv\.chat\.peer\.v3\.[0-9a-f.]+_$/.test(prefix))throw Error('Invalid pin prefix');
 if(!await vaultAvailable())throw Error('Cofre indisponível.');
 const db=await database();
 await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);
  const req=store.openKeyCursor(IDBKeyRange.bound(prefix,prefix+'\uffff'));
  req.onsuccess=()=>{const cursor=req.result;if(cursor){if(typeof cursor.key==='string'&&cursor.key.startsWith(prefix))store.delete(cursor.key);cursor.continue();}};
  tx.oncomplete=()=>resolve();tx.onerror=()=>reject(Error('Falha ao limpar pins.'));tx.onabort=()=>reject(Error('Falha ao limpar pins.'));
 });
}
