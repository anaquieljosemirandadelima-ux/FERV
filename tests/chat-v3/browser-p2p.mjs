import {chromium} from 'playwright';
import {build} from 'esbuild';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
await build({entryPoints:['browser-p2p.ts'],outfile:'browser-p2p.bundle.js',bundle:true,platform:'browser',resolveExtensions:['.web.ts','.ts','.js','.json']});
const server=createServer((req,res)=>{if(req.url==='/app.js'){res.setHeader('Content-Type','text/javascript');res.end(readFileSync('browser-p2p.bundle.js'));}else{res.setHeader('Content-Type','text/html');res.end('<html><script src="/app.js"></script></html>');}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);assert.equal(await page.evaluate(()=>globalThis.runFervP2P()),true);console.log('PASS: browser Chromium WebRTC encrypted file transfer over real RTCDataChannel with integrity and receipt.');}finally{await browser?.close();server.close();}
