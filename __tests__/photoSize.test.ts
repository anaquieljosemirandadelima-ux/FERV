import { sizedPhoto } from '../src/lib/photoSize';
test('foto do Google pedida em tamanho maior', () => {
  expect(sizedPhoto('https://lh3.googleusercontent.com/a/abc=s96-c')).toBe('https://lh3.googleusercontent.com/a/abc=s600-c');
  expect(sizedPhoto('https://example.com/x.jpg')).toBe('https://example.com/x.jpg');
  expect(sizedPhoto(null)).toBeNull();
});
