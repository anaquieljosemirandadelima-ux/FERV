import { coarseDistance,discoveryCell,mutual,relationId } from '@/lib/social';
test('localização reduzida a cinco caracteres',()=>expect(discoveryCell([-3.73,-38.52])).toMatch(/^[0123456789bcdefghjkmnpqrstuvwxyz]{5}$/));
test('distâncias apresentadas em faixas aproximadas',()=>{expect(coarseDistance(1)).toBe('Até 5 km');expect(coarseDistance(11)).toBe('Cerca de 15 km');});
test('identificadores direcionais não permitem interação consigo mesmo',()=>{expect(relationId('a','b')).toBe('a:b');expect(()=>relationId('a','a')).toThrow();});
test('curtidas mútuas exigem as duas direções',()=>expect(mutual([{id:'a:b',from:'a',to:'b'},{id:'a:c',from:'a',to:'c'}],[{id:'b:a',from:'b',to:'a'}]).map(x=>x.to)).toEqual(['b']));
