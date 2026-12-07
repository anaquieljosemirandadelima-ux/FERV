import {webSqliteStore} from '@open-e2ee/signal-protocol-sdk/local/store/web-sqlite';
import * as Crypto from 'expo-crypto';
export async function openV3Store(uid:string){
 if(!window.isSecureContext)throw new Error('O chat seguro exige HTTPS.');
 const name='ferv-v3-'+await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,uid)+'.db';
 return webSqliteStore({name,encryptionAtRest:true});
}
