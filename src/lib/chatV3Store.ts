import {expoStore,resetExpoStore} from '@open-e2ee/signal-protocol-sdk/local/store/expo';
import * as Crypto from 'expo-crypto';
const options=async(uid:string)=>({name:'ferv-v3-'+await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,uid)+'.db',encryptionAtRest:true as const});
export async function openV3Store(uid:string){
 // Never permit a plaintext fallback or auto-reset on key loss.
 return expoStore(await options(uid));
}
// Only called after an explicit, confirmed account deletion. The SDK replaces
// the encrypted database and its key. It refuses reset while the store is open.
export async function resetV3Store(uid:string){
 const empty=await resetExpoStore(await options(uid));
 await empty.close();
}
