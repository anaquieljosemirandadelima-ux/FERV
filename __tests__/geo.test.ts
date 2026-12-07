import { approximate, cellCenter, distanceKm, distanceLabel, queryBounds } from '@/lib/geo';
import { geohashForLocation } from 'geofire-common';

describe('localização aproximada', () => {
  const fortaleza: [number, number] = [-3.7319, -38.5267];

  test('o centro da célula cai dentro da mesma célula', () => {
    const h = geohashForLocation(fortaleza, 5);
    const c = cellCenter(h);
    expect(geohashForLocation(c, 5)).toBe(h);
  });
  test('a posição pública fica a menos de ~4 km da real, mas não é a real', () => {
    const { approx } = approximate(fortaleza);
    const d = distanceKm(fortaleza, approx);
    expect(d).toBeLessThan(4);
    expect(approx).not.toEqual(fortaleza);
  });
  test('gera intervalos de consulta para o raio', () => {
    const b = queryBounds(fortaleza, 10);
    expect(b.length).toBeGreaterThan(0);
    for (const [start, end] of b) expect(start <= end).toBe(true);
  });
  test('arredonda a distância mostrada', () => {
    expect(distanceLabel(0.4)).toBe('Até 5 km');
    expect(distanceLabel(3.6)).toBe('Até 5 km');
    expect(distanceLabel(23)).toBe('Cerca de 25 km');
  });
});
