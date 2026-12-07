import {chromium} from 'playwright';
import {build} from 'esbuild';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
await build({entryPoints:['browser-call.ts'],outfile:'browser-call.bundle.js',bundle:true,platform:'browser',resolveExtensions:['.web.ts','.ts','.js','.json']});
const server=createServer((req,res)=>{if(req.url==='/app.js'){res.setHeader('Content-Type','text/javascript');res.end(readFileSync('browser-call.bundle.js'));}else{res.setHeader('Content-Type','text/html');res.end('<html><script src="/app.js"></script></html>');}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});const page=await browser.newPage({permissions:['camera','microphone']});await page.goto('http://127.0.0.1:'+server.address().port);assert.equal(await page.evaluate(()=>globalThis.runFervCalls()),true);console.log('PASS: Chromium real audio/video WebRTC peers with simulated camera/microphone, mute, camera toggle, connection and track cleanup.');}finally{await browser?.close();server.close();}
