import { distanceBetween, geohashForLocation, geohashQueryBounds } from 'geofire-common';

// Preparado para a etapa 3 (pessoas por perto).
// Regra: ninguém recebe a coordenada exata de outra pessoa.
// Guardamos no perfil público só o centro de uma célula de geohash com 6 caracteres (~1,2 km × 0,6 km).
export const PUBLIC_PRECISION = 6;
const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

export type LatLng = [number, number];

/** Centro da célula de geohash: é a "posição aproximada" que fica pública. */
export function cellCenter(hash: string): LatLng {
  let even = true;
  let lat: [number, number] = [-90, 90];
  let lng: [number, number] = [-180, 180];
  for (const ch of hash) {
    const v = BASE32.indexOf(ch);
    if (v < 0) throw new Error('geohash inválido');
    for (let bit = 4; bit >= 0; bit--) {
      const on = (v >> bit) & 1;
      const r = even ? lng : lat;
      const mid = (r[0] + r[1]) / 2;
      if (on) r[0] = mid;
      else r[1] = mid;
      even = !even;
    }
  }
  return [(lat[0] + lat[1]) / 2, (lng[0] + lng[1]) / 2];
}

export function approximate(pos: LatLng) {
  const geohash = geohashForLocation(pos, PUBLIC_PRECISION);
  return { geohash, approx: cellCenter(geohash) };
}

/** Intervalos de geohash para consultar no Firestore (orderBy('geohash').startAt(a).endAt(b)). */
export function queryBounds(center: LatLng, radiusKm: number) {
  return geohashQueryBounds(center, radiusKm * 1000);
}

export function distanceKm(a: LatLng, b: LatLng) {
  return distanceBetween(a, b);
}

/** Texto mostrado no card. Arredonda para não revelar a posição exata por triangulação fina. */
export function distanceLabel(km: number): string {
  if (km < 1) return 'menos de 1 km';
  if (km < 10) return `${Math.round(km)} km`;
  return `${Math.round(km / 5) * 5} km`;
}
