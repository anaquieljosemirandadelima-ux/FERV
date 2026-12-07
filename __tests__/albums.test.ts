import {cleanTitle,expiry,shareId} from '@/lib/albums';
test('nomes de álbuns têm limite e não podem ser vazios',()=>{expect(cleanTitle('  Fotos  ')).toBe('Fotos');expect(()=>cleanTitle('')).toThrow();expect(()=>cleanTitle('x'.repeat(61))).toThrow();});
test('autorizações têm ID determinístico e não permitem auto compartilhamento',()=>{expect(shareId('a','album','b')).toBe('a:album:b');expect(()=>shareId('a','album','a')).toThrow();});
test('prazo de autorização é restrito',()=>{expect(()=>expiry(60)).toThrow();expect(expiry(7,0).toMillis()).toBe(7*86400000-60000);});
