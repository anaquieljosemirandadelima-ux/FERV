import type { PublicProfile } from './profile';

// Guarda em memória o perfil tocado no Perto para abrir a tela da pessoa sem esperar nova leitura.
type Entry = { profile: PublicProfile; distance?: string };
const cache = new Map<string, Entry>();
export function rememberPerson(uid: string, entry: Entry) { cache.set(uid, entry); if (cache.size > 200) cache.delete(cache.keys().next().value!); }
export function recallPerson(uid: string) { return cache.get(uid) ?? null; }
