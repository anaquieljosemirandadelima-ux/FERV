import * as SecureStore from 'expo-secure-store';
const options={keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY};
export const vaultAvailable=()=>SecureStore.isAvailableAsync();
export const vaultGet=(key:string)=>SecureStore.getItemAsync(key,options);
export const vaultDelete=(key:string)=>SecureStore.deleteItemAsync(key,options);
export const vaultSet=(key:string,value:string)=>SecureStore.setItemAsync(key,value,options);

// SecureStore cannot enumerate keys. New pins are registered before writes.
export async function vaultDeletePrefix(_prefix:string){}
