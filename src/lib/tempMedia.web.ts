// Native file caches are not used by the browser. Release only generated object URLs.
export function removeTemporaryMedia(uri:string|null|undefined){if(uri?.startsWith('blob:'))URL.revokeObjectURL(uri);}
export async function clearTemporaryMediaAtStartup(){}
export function makeTempMedia(_name:string):never{throw Error('Native temporary file unavailable on web');}
