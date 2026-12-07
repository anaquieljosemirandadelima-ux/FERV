import {signInWithPopup,signOut as firebaseSignOut} from 'firebase/auth';
import {signInWithGoogle,signOut} from '@/lib/googleSignIn.web';
jest.mock('firebase/auth',()=>({
 GoogleAuthProvider:jest.fn().mockImplementation(()=>({setCustomParameters:jest.fn()})),
 signInWithPopup:jest.fn(),signOut:jest.fn()
}));
jest.mock('@/lib/firebase',()=>({auth:()=>({})}));
beforeEach(()=>jest.clearAllMocks());
test('login web usa fluxo Google do Firebase e bloqueia abertura duplicada',async()=>{
 (signInWithPopup as jest.Mock).mockResolvedValue({});
 const first=signInWithGoogle();expect(signInWithGoogle()).toBe(first);
 expect(await first).toBe(true);expect(signInWithPopup).toHaveBeenCalledTimes(1);
});
test('cancelar login web não é falha',async()=>{
 (signInWithPopup as jest.Mock).mockRejectedValue({code:'auth/popup-closed-by-user'});
 expect(await signInWithGoogle()).toBe(false);
});
test('logout web encerra Firebase',async()=>{await signOut();expect(firebaseSignOut).toHaveBeenCalledTimes(1);});
