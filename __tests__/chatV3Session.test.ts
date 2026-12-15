import {openChatV3} from '../src/lib/chatV3Runtime';
import {resetV3Store} from '../src/lib/chatV3Store';
import {signInWithGoogle} from '../src/lib/googleSignIn';
import {chatRuntime,chatDevice,takeOverHere,dropChatSession,DeviceReplacedError} from '../src/lib/chatV3Session';
import {peerFromId} from '../src/lib/chatIds';
jest.mock('../src/lib/chatV3Runtime',()=>({openChatV3:jest.fn()}));
jest.mock('../src/lib/chatV3Store',()=>({resetV3Store:jest.fn()}));
jest.mock('../src/lib/googleSignIn',()=>({signInWithGoogle:jest.fn()}));
jest.mock('../src/lib/firebase',()=>({auth:()=>({})}));
jest.mock('firebase/auth',()=>({onAuthStateChanged:jest.fn()}));
const open=jest.mocked(openChatV3),reset=jest.mocked(resetV3Store),google=jest.mocked(signInWithGoogle);
function fakeRuntime(resolve:()=>Promise<unknown>,replace=jest.fn(async()=>({deviceId:'dev-new',registered:true,revoked:false}))){
 return {resolve:jest.fn(resolve),replace,close:jest.fn(async()=>{})} as never;
}
beforeEach(async()=>{await dropChatSession();jest.clearAllMocks();reset.mockResolvedValue(undefined);});
test('reabrir conversas reaproveita a mesma sessão e não refaz a verificação do aparelho',async()=>{
 const rt=fakeRuntime(async()=>({deviceId:'dev-1',registered:true,revoked:false}));open.mockResolvedValue(rt);
 const a=await chatRuntime('alice'),b=await chatRuntime('alice');
 expect(a).toBe(b);expect(open).toHaveBeenCalledTimes(1);
 await chatDevice('alice');await chatDevice('alice');
 expect((rt as unknown as {resolve:jest.Mock}).resolve).toHaveBeenCalledTimes(1);
});
test('celular sem aparelho ativo é ativado automaticamente (mesmo fluxo para álbum e conversa)',async()=>{
 const rt=fakeRuntime(async()=>({deviceId:null,registered:false,revoked:false}));open.mockResolvedValue(rt);
 await expect(chatDevice('alice')).resolves.toEqual({deviceId:'dev-new',registered:true});
});
test('login recente exigido: confirma com Google e tenta de novo; cancelado vira erro claro',async()=>{
 const replace=jest.fn().mockRejectedValueOnce(Error('recent login')).mockResolvedValueOnce({deviceId:'dev-2',registered:true,revoked:false});
 open.mockResolvedValue(fakeRuntime(async()=>({deviceId:null,registered:true,revoked:false}),replace));google.mockResolvedValueOnce(true as never);
 await expect(chatDevice('alice')).resolves.toEqual({deviceId:'dev-2',registered:true});
 await dropChatSession();
 open.mockResolvedValue(fakeRuntime(async()=>({deviceId:null,registered:true,revoked:false}),jest.fn().mockRejectedValue(Error('recent login'))));google.mockResolvedValueOnce(false as never);
 await expect(chatDevice('alice')).rejects.toThrow('Entre com o Google');
});
test('celular substituído não apaga nada sozinho; só takeOverHere apaga o banco local',async()=>{
 open.mockResolvedValue(fakeRuntime(async()=>{throw Error('Este aparelho foi revogado.');}));
 await expect(chatDevice('alice')).rejects.toBeInstanceOf(DeviceReplacedError);
 expect(reset).not.toHaveBeenCalled();
 open.mockResolvedValue(fakeRuntime(async()=>({deviceId:null,registered:true,revoked:false})));
 await expect(takeOverHere('alice')).resolves.toEqual({deviceId:'dev-new',registered:true});
 expect(reset).toHaveBeenCalledWith('alice');
});
test('falha de rede na ativação não fica presa em cache: tentar de novo consulta outra vez',async()=>{
 const resolve=jest.fn().mockRejectedValueOnce(Error('rede')).mockResolvedValueOnce({deviceId:'dev-1',registered:true,revoked:false});
 open.mockResolvedValue({resolve,replace:jest.fn(),close:jest.fn(async()=>{})} as never);
 await expect(chatDevice('alice')).rejects.toThrow('rede');
 await expect(chatDevice('alice')).resolves.toEqual({deviceId:'dev-1',registered:true});
});
test('trocar de conta fecha a sessão anterior antes de abrir outra',async()=>{
 const a=fakeRuntime(async()=>({deviceId:'a',registered:true,revoked:false})),b=fakeRuntime(async()=>({deviceId:'b',registered:true,revoked:false}));
 open.mockResolvedValueOnce(a).mockResolvedValueOnce(b);
 await chatRuntime('alice');await chatRuntime('bob');
 expect((a as unknown as {close:jest.Mock}).close).toHaveBeenCalled();
});
test('contato derivado do id da conversa sem esperar o servidor',()=>{
 expect(peerFromId('alice:bob','alice')).toBe('bob');expect(peerFromId('alice:bob','bob')).toBe('alice');
 expect(peerFromId('alice:bob','carol')).toBe('');expect(peerFromId('alice','alice')).toBe('');expect(peerFromId('a:a','a')).toBe('');
});
