import AsyncStorage from '@react-native-async-storage/async-storage';
import {resetV3Store} from '../src/lib/chatV3Store';
import {vaultDelete} from '../src/lib/chatVault';
import {assertLocalDeletionNotPending,finishConfirmedLocalDeletion,resumeLocalDeletions} from '../src/lib/localDeletion';
jest.mock('../src/lib/chatV3Store',()=>({resetV3Store:jest.fn()}));
jest.mock('../src/lib/chatVault',()=>({vaultDelete:jest.fn(),vaultDeletePrefix:jest.fn()}));
const reset=jest.mocked(resetV3Store),del=jest.mocked(vaultDelete);
beforeEach(async()=>{await AsyncStorage.clear();jest.clearAllMocks();reset.mockResolvedValue(undefined);del.mockResolvedValue(undefined);});
test('confirmed deletion only clears the named account',async()=>{
 await AsyncStorage.multiSet([['ferv.presence.alice','true'],['ferv.presence.bob','true'],['ferv.push.token.alice','token'],['unrelated','keep']]);
 await finishConfirmedLocalDeletion('alice');
 expect(reset).toHaveBeenCalledWith('alice');expect(del).toHaveBeenCalledWith('ferv.chat.identity.v2.61.6c.69.63.65');
 expect(await AsyncStorage.getItem('ferv.presence.alice')).toBeNull();expect(await AsyncStorage.getItem('ferv.push.token.alice')).toBeNull();
 expect(await AsyncStorage.getItem('ferv.presence.bob')).toBe('true');expect(await AsyncStorage.getItem('unrelated')).toBe('keep');
 await assertLocalDeletionNotPending('alice');
});
test('failed cleanup blocks reopening and resumes after restart',async()=>{
 reset.mockRejectedValueOnce(Error('database open'));
 await expect(finishConfirmedLocalDeletion('alice')).rejects.toThrow('database open');
 await expect(assertLocalDeletionNotPending('alice')).rejects.toThrow();await assertLocalDeletionNotPending('bob');
 await resumeLocalDeletions();expect(reset).toHaveBeenCalledTimes(2);await assertLocalDeletionNotPending('alice');
});
test('startup never resets an account without its confirmed marker',async()=>{
 await AsyncStorage.setItem('ferv.localDeletion.confirmed.alice','0');await resumeLocalDeletions();expect(reset).not.toHaveBeenCalled();
});
test('failure after reset retains the marker and retries',async()=>{
 del.mockRejectedValueOnce(Error('vault unavailable'));await expect(finishConfirmedLocalDeletion('alice')).rejects.toThrow();
 await expect(assertLocalDeletionNotPending('alice')).rejects.toThrow();await resumeLocalDeletions();await assertLocalDeletionNotPending('alice');
});
