import { doc, getDoc, serverTimestamp, setDoc, Timestamp, runTransaction, updateDoc } from 'firebase/firestore';
import { db } from './firebase';
import { ageOn } from './age';

// Listas iguais às do protótipo aprovado.
export const BODY_TYPES = ['Magro', 'Atlético', 'Normal', 'Parrudo', 'Forte'] as const;
export const STYLES = ['Discreto', 'Ativo', 'Passivo', 'Versátil', 'Ursos', 'Barbados'] as const;
export const LOOKING_FOR = ['Amizade', 'Encontro', 'Relacionamento'] as const;
export const INTERESTS = ['#academia', '#praia', '#role', '#musica', '#viagem', '#games', '#cinema', '#cafe', '#balada', '#natureza'] as const;

// Campos opcionais do protótipo (Editar perfil > Identidade / Orientação). Mesmas listas das regras do Firestore.
export const GENDERS = ['Homem cis', 'Homem trans', 'Não binário', 'Outro'] as const;
export const ORIENTATIONS = ['Gay', 'Bissexual', 'Pansexual', 'Queer', 'Outro'] as const;
export const PHOTO_SLOTS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'] as const;
export type PhotoSlot = typeof PHOTO_SLOTS[number];
/** "Disponível agora" dura 1 h (as regras aceitam até 2 h). */
export const AVAILABLE_MS = 60 * 60 * 1000;
/** "Novos" no Perto: perfis criados nos últimos 7 dias. */
export const NEW_PROFILE_MS = 7 * 24 * 60 * 60 * 1000;

export const LIMITS = { name: 30, bio: 300, minHeight: 120, maxHeight: 230, minWeight: 35, maxWeight: 250, maxInterests: 6 } as const;

/** Perfil público: o que outras pessoas logadas podem ler. Nunca guarda data de nascimento nem localização exata. */
export type PublicProfile = {
  displayName: string;
  age: number;
  photoURL: string | null;
  bio: string;
  heightCm: number | null;
  weightKg: number | null;
  bodyType: string | null;
  styles: string[];
  lookingFor: string[];
  interests: string[];
  visible: boolean;
  /** Posições da galeria em ordem (a 1ª é a principal se não houver foto do Google). */
  photos?: PhotoSlot[];
  /** Miniatura JPEG (data URI) da 1ª foto da galeria, usada nos cards. */
  photoThumb?: string | null;
  gender?: string | null;
  orientation?: string | null;
  availableUntil?: Timestamp | null;
  joinedAt?: Timestamp;
  /** Selo gravado só por moderador (regra do Firestore). */
  verified?: boolean;
};

/** Dados privados: só a própria pessoa lê. */
export type PrivateUser = {
  email: string | null;
  birthDate: Timestamp;
  adultSelfDeclared: true;
  termsAcceptedAt: unknown;
  createdAt: unknown;
};

export type ProfileEdit = Pick<PublicProfile, 'displayName' | 'bio' | 'heightCm' | 'weightKg' | 'bodyType' | 'styles' | 'lookingFor' | 'interests'> & { gender?: string | null; orientation?: string | null };

const millis = (t: unknown) => (t as { toMillis?: () => number } | null | undefined)?.toMillis?.() ?? 0;
export const isAvailable = (p: Pick<PublicProfile, 'availableUntil'>, now = Date.now()) => millis(p.availableUntil) > now;
export const isNewProfile = (p: Pick<PublicProfile, 'joinedAt'>, now = Date.now()) => { const t = millis(p.joinedAt); return t > 0 && now - t <= NEW_PROFILE_MS; };
/** Foto do card: a do Google, senão a miniatura da galeria. */
export const cardPhoto = (p: Pick<PublicProfile, 'photoURL' | 'photoThumb'>) => p.photoURL ?? p.photoThumb ?? null;

export function validateProfile(p: ProfileEdit): string | null {
  const name = p.displayName.trim();
  if (!name) return 'Digite seu nome.';
  if (name.length > LIMITS.name) return `Nome com no máximo ${LIMITS.name} letras.`;
  if (p.bio.length > LIMITS.bio) return `Descrição com no máximo ${LIMITS.bio} letras.`;
  if (p.heightCm != null && (p.heightCm < LIMITS.minHeight || p.heightCm > LIMITS.maxHeight)) return 'Altura entre 120 e 230 cm.';
  if (p.weightKg != null && (p.weightKg < LIMITS.minWeight || p.weightKg > LIMITS.maxWeight)) return 'Peso entre 35 e 250 kg.';
  if (p.bodyType != null && !(BODY_TYPES as readonly string[]).includes(p.bodyType)) return 'Porte físico inválido.';
  if (p.styles.some((s) => !(STYLES as readonly string[]).includes(s))) return 'Estilo inválido.';
  if (p.lookingFor.some((s) => !(LOOKING_FOR as readonly string[]).includes(s))) return 'Opção de "procura" inválida.';
  if (p.interests.length > LIMITS.maxInterests) return `Escolha até ${LIMITS.maxInterests} interesses.`;
  if (p.interests.some((s) => !(INTERESTS as readonly string[]).includes(s))) return 'Interesse inválido.';
  if (p.gender != null && !(GENDERS as readonly string[]).includes(p.gender)) return 'Identidade inválida.';
  if (p.orientation != null && !(ORIENTATIONS as readonly string[]).includes(p.orientation)) return 'Orientação inválida.';
  return null;
}

export function parseOptionalInt(text: string): number | null {
  const t = text.replace(/\D/g, '');
  return t ? Number(t) : null;
}

export async function loadProfile(uid: string): Promise<PublicProfile | null> {
  const account = await getDoc(doc(db(), 'users', uid));
  if (!account.exists()) return null;
  const snap = await getDoc(doc(db(), 'profiles', uid));
  if (!snap.exists()) throw new Error('Sua conta existe, mas o perfil está incompleto. Procure o suporte para recuperar o cadastro.');
  return snap.exists() ? (snap.data() as PublicProfile) : null;
}

type SignupInput = { uid: string; email: string | null; displayName: string; photoURL: string | null; birthDate: Date };

/** Cria users/{uid} e profiles/{uid} juntos. As regras do Firestore conferem os 18 anos de novo no servidor. */
export async function createAccount(input: SignupInput) {
  const displayName = input.displayName.trim();
  const age=ageOn(input.birthDate);
  if(!displayName||displayName.length>LIMITS.name)throw new Error('Informe um nome válido de até 30 caracteres.');
  if(!Number.isFinite(input.birthDate.getTime())||age<18||age>100||input.birthDate.getTime()>Date.now())throw new Error('Informe uma data de nascimento válida para maiores de 18 anos.');
  const profile: PublicProfile = {
    displayName,
    age,
    photoURL: input.photoURL,
    bio: '',
    heightCm: null,
    weightKg: null,
    bodyType: null,
    styles: [],
    lookingFor: [],
    interests: [],
    visible: true,
  };
  const store=db();
  return runTransaction(store,async tx=>{
    const accountRef=doc(store,'users',input.uid),profileRef=doc(store,'profiles',input.uid);
    const account=await tx.get(accountRef);
    // Não consultar perfil inexistente antes do cadastro, compatível com as regras antigas.
    if(account.exists()){
      const existing=await tx.get(profileRef);
      if(existing.exists())return existing.data() as PublicProfile;
      throw new Error('Cadastro anterior incompleto. Procure o suporte.');
    }
    tx.set(accountRef,{email:input.email,birthDate:Timestamp.fromDate(input.birthDate),adultSelfDeclared:true,termsAcceptedAt:serverTimestamp(),createdAt:serverTimestamp()});
    tx.set(profileRef,{...profile,joinedAt:serverTimestamp(),updatedAt:serverTimestamp()});
    return profile;
  });
}

export async function saveProfile(uid: string, edit: ProfileEdit) {
  const err = validateProfile(edit);
  if (err) throw new Error(err);
  await setDoc(doc(db(), 'profiles', uid), { ...edit, gender: edit.gender ?? null, orientation: edit.orientation ?? null, displayName: edit.displayName.trim(), updatedAt: serverTimestamp() }, { merge: true });
}

/** Liga/desliga "Disponível agora" por 1 h (hora do servidor, para não depender do relógio do celular). */
export async function setAvailable(uid: string, on: boolean, now: number) {
  const availableUntil = on ? Timestamp.fromMillis(now + AVAILABLE_MS) : null;
  await updateDoc(doc(db(), 'profiles', uid), { availableUntil, updatedAt: serverTimestamp() });
  return availableUntil;
}
