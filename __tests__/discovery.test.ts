import {DEFAULT_FILTERS,filterNearby,freshDiscovery,shouldWrite,DISCOVERY_MAX_AGE,WRITE_INTERVAL} from '@/lib/discovery';
import type {Nearby} from '@/lib/social';
const p=(uid:string,displayName:string,age:number,km:number):Nearby=>({uid,km,profile:{displayName,age,visible:true,photoURL:null,bio:'',heightCm:null,weightKg:null,bodyType:'Normal',styles:['Discreto'],lookingFor:['Amizade'],interests:[]}});
const rows=[p('a','João',24,10),p('b','José',37,3),p('c','Maria',29,5)];
test('filtra nome sem acentos, idade, estilo e procura',()=>expect(filterNearby(rows,{...DEFAULT_FILTERS,name:'joao',maxAge:25,style:'Discreto',lookingFor:'Amizade'}).map(x=>x.uid)).toEqual(['a']));
test('bloqueios, visibilidade, foto e ordenação',()=>{expect(filterNearby(rows,DEFAULT_FILTERS,['b']).map(x=>x.uid)).toEqual(['c','a']);expect(filterNearby(rows,{...DEFAULT_FILTERS,photoOnly:true})).toEqual([]);expect(filterNearby(rows,{...DEFAULT_FILTERS,sort:'age'}).map(x=>x.uid)).toEqual(['a','c','b']);});
test('descarta localização antiga ou inválida',()=>{expect(freshDiscovery(0,DISCOVERY_MAX_AGE+1)).toBe(false);expect(freshDiscovery(undefined,100)).toBe(false);expect(freshDiscovery(100,100)).toBe(true);});
test('não grava repetidamente dentro da mesma célula',()=>{expect(shouldWrite('a','a',100,101)).toBe(false);expect(shouldWrite('a','b',100,101)).toBe(true);expect(shouldWrite('a','a',100,100+WRITE_INTERVAL)).toBe(true);});

import { acceptFix } from '../src/lib/discovery';
test('leitura ruim do GPS não substitui posição boa recente', () => {
  expect(acceptFix(12, 8, 60000)).toBe(true);
  expect(acceptFix(900, 10, 60000)).toBe(false);
  expect(acceptFix(900, 10, 31 * 60000)).toBe(true);
  expect(acceptFix(300, 400, 60000)).toBe(true);
});
