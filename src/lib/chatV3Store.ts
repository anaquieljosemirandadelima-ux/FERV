import {expoStore} from '@open-e2ee/signal-protocol-sdk/local/store/expo';
import * as Crypto from 'expo-crypto';
export async function openV3Store(uid:string){
 const name='ferv-v3-'+await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,uid)+'.db';
 // Never permit a plaintext fallback or auto-reset on key loss.
 return expoStore({name,encryptionAtRest:true});
}
