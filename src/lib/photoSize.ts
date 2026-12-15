// Fotos do Google vêm em 96 px (=s96-c) e ficam borradas no card. Pede uma versão maior do mesmo arquivo.
export function sizedPhoto(url: string | null | undefined, px = 600): string | null {
  if (!url) return null;
  if (!/^https:\/\/lh\d\.googleusercontent\.com\//.test(url)) return url;
  return /=s\d+(-c)?$/.test(url) ? url.replace(/=s\d+(-c)?$/, '=s' + px + '-c') : url;
}
