import {auth} from '../src/lib/firebase';
import {getDocFromServer} from 'firebase/firestore';
import {requestDeletion} from '../src/lib/moderation';
import {finishConfirmedLocalDeletion} from '../src/lib/localDeletion';
import {signOut} from '../src/lib/googleSignIn';
import {deleteAccount,finishDeletionOnDevice} from '../src/lib/accountDeletion';
const mockSession={currentUser:{uid:'alice'}};
jest.mock('../src/lib/firebase',()=>({auth:()=>mockSession,db:()=>({})}));
jest.mock('firebase/firestore',()=>({doc:jest.fn(),getDocFromServer:jest.fn()}));
jest.mock('../src/lib/moderation',()=>({requestDeletion:jest.fn()}));
jest.mock('../src/lib/localDeletion',()=>({finishConfirmedLocalDeletion:jest.fn()}));
jest.mock('../src/lib/googleSignIn',()=>({signOut:jest.fn()}));
const request=jest.mocked(requestDeletion),erase=jest.mocked(finishConfirmedLocalDeletion),read=jest.mocked(getDocFromServer);
beforeEach(()=>{jest.clearAllMocks();mockSession.currentUser={uid:'alice'};erase.mockResolvedValue(undefined);});
test('retry refuses an unconfirmed deletion request',async()=>{
 read.mockResolvedValue({exists:()=>true,data:()=>({uid:'alice',state:'pending',confirmed:false})} as never);
 await expect(finishDeletionOnDevice('alice')).rejects.toThrow();expect(erase).not.toHaveBeenCalled();
});
test('retry verifies the authoritative request for this account',async()=>{
 read.mockResolvedValue({exists:()=>true,data:()=>({uid:'alice',state:'processing',confirmed:true})} as never);
 await finishDeletionOnDevice('alice');expect(erase).toHaveBeenCalledWith('alice');expect(signOut).toHaveBeenCalled();
});
test('a failed server request never erases history',async()=>{
 request.mockRejectedValueOnce(Error('network'));await expect(deleteAccount()).rejects.toThrow();expect(erase).not.toHaveBeenCalled();expect(signOut).not.toHaveBeenCalled();
});
test('a session switch during the request does not sign out the new account',async()=>{
 request.mockImplementationOnce(async()=>{mockSession.currentUser={uid:'bob'};return {status:'pending'};});
 await deleteAccount();expect(erase).toHaveBeenCalledWith('alice');expect(signOut).not.toHaveBeenCalled();
});
