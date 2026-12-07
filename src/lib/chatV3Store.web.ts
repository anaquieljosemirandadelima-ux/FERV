import {webSqliteStore,resetWebSqliteStore} from '@open-e2ee/signal-protocol-sdk/local/store/web-sqlite';
import * as Crypto from 'expo-crypto';
async function options(uid:string){
 if(!window.isSecureContext)throw new Error('O chat seguro exige HTTPS.');
 return {name:'ferv-v3-'+await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,uid)+'.db',encryptionAtRest:true as const};
}
export async function openV3Store(uid:string){return webSqliteStore(await options(uid));}
export async function resetV3Store(uid:string){
 // The SDK rejects reset if another tab or worker still holds the database.
 const empty=await resetWebSqliteStore(await options(uid));
 await empty.close();
}
