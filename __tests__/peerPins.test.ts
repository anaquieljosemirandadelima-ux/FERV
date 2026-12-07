import AsyncStorage from '@react-native-async-storage/async-storage';
import {vaultGet,vaultSet,vaultDelete,vaultDeletePrefix} from '../src/lib/chatVault';
import {readPeerPin,savePeerPin,erasePeerPins} from '../src/lib/peerPins';
jest.mock('../src/lib/chatVault',()=>({vaultGet:jest.fn(),vaultSet:jest.fn(),vaultDelete:jest.fn(),vaultDeletePrefix:jest.fn()}));
const values=new Map<string,string>();
beforeEach(async()=>{await AsyncStorage.clear();values.clear();jest.clearAllMocks();jest.mocked(vaultGet).mockImplementation(async k=>values.get(k)??null);jest.mocked(vaultSet).mockImplementation(async(k,v)=>{values.set(k,v);});jest.mocked(vaultDelete).mockImplementation(async k=>{values.delete(k);});jest.mocked(vaultDeletePrefix).mockResolvedValue(undefined);});
test('account/peer boundaries are not ambiguous and deletion is account-specific',async()=>{
 await savePeerPin('a','bc','key1');await savePeerPin('ab','c','key2');
 expect(await readPeerPin('a','bc','key1')).toBe(true);expect(await readPeerPin('ab','c','key2')).toBe(true);
 await erasePeerPins('a');expect(await readPeerPin('a','bc','key1')).toBe(false);expect(await readPeerPin('ab','c','key2')).toBe(true);
});
test('legacy pins never silently grant trust and changed keys still fail closed',async()=>{
 values.set('ferv.chat.peer.v2.61.62','original');
 expect(await readPeerPin('a','b','original')).toBe(false);await expect(savePeerPin('a','b','changed')).rejects.toThrow();
 await savePeerPin('a','b','original');expect(await readPeerPin('a','b','original')).toBe(true);
});
test('a failed write is still indexed for confirmed deletion',async()=>{
 jest.mocked(vaultSet).mockRejectedValueOnce(Error('crash'));await expect(savePeerPin('a','b','key')).rejects.toThrow();
 await erasePeerPins('a');expect(vaultDelete).toHaveBeenCalledWith('ferv.chat.peer.v3.61_62');
});
test('confirmed local deletion blocks new pins',async()=>{
 await AsyncStorage.setItem('ferv.localDeletion.confirmed.a','1');await expect(savePeerPin('a','b','key')).rejects.toThrow();expect(vaultSet).not.toHaveBeenCalled();
});
