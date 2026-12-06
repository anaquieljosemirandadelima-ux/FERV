import { doc, getDoc, serverTimestamp, setDoc, Timestamp, runTransaction } from 'firebase/firestore';
import { db } from './firebase';
import { ageOn } from './age';

// Listas iguais às do protótipo aprovado.
export const BODY_TYPES = ['Magro', 'Atlético', 'Normal', 'Parrudo', 'Forte'] as const;
export const STYLES = ['Discreto', 'Ativo', 'Passivo', 'Versátil', 'Ursos', 'Barbados'] as const;
export const LOOKING_FOR = ['Amizade', 'Encontro', 'Relacionamento'] as const;
export const INTERESTS = ['#academia', '#praia', '#role', '#musica', '#viagem', '#games', '#cinema', '#cafe', '#balada', '#natureza'] as const;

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
};

/** Dados privados: só a própria pessoa lê. */
export type PrivateUser = {
  email: string | null;
  birthDate: Timestamp;
  adultSelfDeclared: true;
  termsAcceptedAt: unknown;
  createdAt: unknown;
};

export type ProfileEdit = Pick<PublicProfile, 'displayName' | 'bio' | 'heightCm' | 'weightKg' | 'bodyType' | 'styles' | 'lookingFor' | 'interests'>;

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
    tx.set(profileRef,{...profile,updatedAt:serverTimestamp()});
    return profile;
  });
}

export async function saveProfile(uid: string, edit: ProfileEdit) {
  const err = validateProfile(edit);
  if (err) throw new Error(err);
  await setDoc(doc(db(), 'profiles', uid), { ...edit, displayName: edit.displayName.trim(), updatedAt: serverTimestamp() }, { merge: true });
}
