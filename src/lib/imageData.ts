import * as Picker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { removeTemporaryMedia } from './tempMedia';

// O projeto não usa Firebase Storage: fotos do perfil, status e selfie de verificação vão como JPEG em
// "data URI" dentro de um documento do Firestore (limite de 1 MiB por documento). As regras aceitam até
// 700.000 caracteres (~510 KB de JPEG); a miniatura do perfil, até 60.000 (~44 KB).
export const IMAGE_MAX_CHARS = 700000;
export const THUMB_MAX_CHARS = 60000;
const PREFIX = 'data:image/jpeg;base64,';
const B64 = /^[A-Za-z0-9+/]+=*$/;

export function isJpegDataUri(v: unknown, max = IMAGE_MAX_CHARS): v is string {
  return typeof v === 'string' && v.length > 30 && v.length <= max && v.startsWith(PREFIX) && B64.test(v.slice(PREFIX.length));
}
export function toDataUri(base64: string | undefined) { return base64 ? PREFIX + base64 : ''; }
/** Tamanho aproximado em bytes do JPEG guardado (para mensagens ao usuário). */
export function dataUriBytes(v: string) { return Math.floor((v.length - PREFIX.length) * 3 / 4); }

type Shrink = { side: number; compress: number };
// Tentativas em ordem: a primeira que couber no limite é usada.
export const PHOTO_STEPS: Shrink[] = [{ side: 1280, compress: 0.7 }, { side: 1080, compress: 0.6 }, { side: 900, compress: 0.5 }, { side: 720, compress: 0.45 }];
export const THUMB_STEPS: Shrink[] = [{ side: 360, compress: 0.6 }, { side: 280, compress: 0.5 }, { side: 200, compress: 0.45 }];

/** Reduz uma imagem local até caber no limite. Lança erro se nem a menor versão couber. */
export async function shrinkToDataUri(uri: string, width: number, height: number, steps: Shrink[], max: number): Promise<string> {
  for (const step of steps) {
    const ctx = ImageManipulator.manipulate(uri);
    try {
      if (width > step.side || height > step.side) ctx.resize(width >= height ? { width: step.side } : { height: step.side });
      const image = await ctx.renderAsync();
      try {
        const out = await image.saveAsync({ compress: step.compress, format: SaveFormat.JPEG, base64: true });
        const data = toDataUri(out.base64);
        removeTemporaryMedia(out.uri);
        if (isJpegDataUri(data, max)) return data;
      } finally { image.release(); }
    } finally { ctx.release(); }
  }
  throw new Error('Não foi possível reduzir a foto para o limite de ' + Math.round(max * 0.75 / 1000) + ' KB.');
}

export type PickedImage = { data: string; thumb: string };
/** Abre câmera (frontal para selfie) ou galeria e devolve a foto já reduzida, mais uma miniatura. */
export async function pickImage(source: 'camera' | 'gallery', opts: { front?: boolean; thumb?: boolean } = {}): Promise<PickedImage | null> {
  if (source === 'camera') {
    const permission = await Picker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error('Permissão de câmera não concedida.');
  }
  const options: Picker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9, allowsEditing: false, ...(opts.front ? { cameraType: Picker.CameraType.front } : {}) };
  const result = source === 'camera' ? await Picker.launchCameraAsync(options) : await Picker.launchImageLibraryAsync(options);
  if (result.canceled) return null;
  const a = result.assets[0];
  try {
    const data = await shrinkToDataUri(a.uri, a.width, a.height, PHOTO_STEPS, IMAGE_MAX_CHARS);
    const thumb = opts.thumb ? await shrinkToDataUri(a.uri, a.width, a.height, THUMB_STEPS, THUMB_MAX_CHARS) : '';
    return { data, thumb };
  } finally { removeTemporaryMedia(a.uri); }
}
