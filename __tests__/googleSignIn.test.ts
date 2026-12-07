import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { GoogleAuthProvider,signInWithCredential,signOut as fbSignOut } from 'firebase/auth';
import {signInWithGoogle,signOut} from '@/lib/googleSignIn';

jest.mock('@react-native-google-signin/google-signin',()=>({
 GoogleSignin:{configure:jest.fn(),hasPlayServices:jest.fn(),signIn:jest.fn(),signOut:jest.fn()},
 isSuccessResponse:(v:{type:string})=>v.type==='success'
}));
jest.mock('firebase/auth',()=>({
 GoogleAuthProvider:{credential:jest.fn((token:string)=>({token}))},
 signInWithCredential:jest.fn(),signOut:jest.fn()
}));
jest.mock('@/lib/firebase',()=>({auth:()=>({})}));

beforeEach(()=>{
 jest.clearAllMocks();
 process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID='test.apps.googleusercontent.com';
});
test('login cancelado não cria sessão Firebase',async()=>{
 (GoogleSignin.signIn as jest.Mock).mockResolvedValue({type:'cancelled'});
 expect(await signInWithGoogle()).toBe(false);
 expect(signInWithCredential).not.toHaveBeenCalled();
});
test('login duplicado compartilha operação e autentica apenas uma vez',async()=>{
 (GoogleSignin.signIn as jest.Mock).mockResolvedValue({type:'success',data:{idToken:'test-token'}});
 const a=signInWithGoogle(),b=signInWithGoogle();
 expect(a).toBe(b);
 expect(await a).toBe(true);
 expect(GoogleSignin.signIn).toHaveBeenCalledTimes(1);
 expect(GoogleAuthProvider.credential).toHaveBeenCalledWith('test-token');
 expect(signInWithCredential).toHaveBeenCalledTimes(1);
});
test('token ausente impede login e permite nova tentativa',async()=>{
 (GoogleSignin.signIn as jest.Mock).mockResolvedValueOnce({type:'success',data:{idToken:null}}).mockResolvedValueOnce({type:'cancelled'});
 await expect(signInWithGoogle()).rejects.toThrow(/token/);
 expect(await signInWithGoogle()).toBe(false);
 expect(signInWithCredential).not.toHaveBeenCalled();
});
test('logout encerra sessão Firebase mesmo se Google falhar',async()=>{
 (GoogleSignin.signOut as jest.Mock).mockRejectedValueOnce(new Error('Google indisponível'));
 await expect(signOut()).resolves.toBeUndefined();
 expect(fbSignOut).toHaveBeenCalledTimes(1);
});
