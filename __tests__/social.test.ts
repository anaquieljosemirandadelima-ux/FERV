import { coarseDistance,distanceText,discoveryCell,mutual,relationId } from '@/lib/social';
test('localização em célula de ~5 m (nove caracteres)',()=>expect(discoveryCell([-3.73,-38.52])).toMatch(/^[0123456789bcdefghjkmnpqrstuvwxyz]{9}$/));
test('distância em metros quando o servidor manda',()=>{expect(distanceText({km:5,m:35})).toBe('35 m');expect(distanceText({km:5,m:1000})).toBe('1 km');expect(distanceText({km:5,m:1300})).toBe('1,3 km');expect(distanceText({km:10})).toBe('Cerca de 10 km');});
test('distâncias apresentadas em faixas aproximadas',()=>{expect(coarseDistance(1)).toBe('Até 5 km');expect(coarseDistance(11)).toBe('Cerca de 15 km');});
test('identificadores direcionais não permitem interação consigo mesmo',()=>{expect(relationId('a','b')).toBe('a:b');expect(()=>relationId('a','a')).toThrow();});
test('curtidas mútuas exigem as duas direções',()=>expect(mutual([{id:'a:b',from:'a',to:'b'},{id:'a:c',from:'a',to:'c'}],[{id:'b:a',from:'b',to:'a'}]).map(x=>x.to)).toEqual(['b']));
