import {isOwnedTempUri,isLegacyTempName} from '../src/lib/tempMediaPaths';
const root='file:///data/user/0/com.fervo.app/cache/';
test.each(['ImagePicker/photo.jpg','DocumentPicker/document.pdf','Audio/record.m4a','ExpoAudio/record.m4a','ferv-temp-media/preview.png','ferv-preview-123-photo.png','ferv-123-document.pdf'])('accepts owned disposable file %s',path=>expect(isOwnedTempUri(root,root+path)).toBe(true));
test.each(['../files/private.db','ImagePicker/../private.db','ImagePicker/%2e%2e','ImagePicker/%2Fetc','ImagePicker/%5csecret','unrelated/file.jpg','ferv-v3-user.db','ferv-temp-media/nested/file.jpg','ImagePicker/'])('rejects traversal, unknown and persistent files %s',path=>expect(isOwnedTempUri(root,root+path)).toBe(false));
test('never deletes gallery, document or content-provider originals',()=>{
 expect(isOwnedTempUri(root,'file:///sdcard/DCIM/photo.jpg')).toBe(false);
 expect(isOwnedTempUri(root,'content://media/external/images/1')).toBe(false);
 expect(isOwnedTempUri(root,'file:///data/user/0/com.fervo.app/cache-other/Audio/record.m4a')).toBe(false);
 expect(isLegacyTempName('ferv-v3-user.db')).toBe(false);
});
