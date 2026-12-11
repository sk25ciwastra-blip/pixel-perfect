const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const files = fs.readdirSync('src',{recursive:true}).filter(p=>p.endsWith('.tsx'));
const remaining = files.filter(p=>p!=='components/premium-select.tsx' && /<select(?=[\s>])/.test(fs.readFileSync(path.join('src',p),'utf8')));
assert.deepEqual(remaining, [], 'No exposed raw native select remains');
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'b25-dropdown-'));
try {
 const build=spawnSync('bun',['build','scripts/premium-dropdown-runtime.fixture.tsx','--target','browser','--outdir',dir],{encoding:'utf8',timeout:60000});
 assert.equal(build.status,0,build.stderr);
 const html=path.join(dir,'index.html');
 fs.writeFileSync(html,'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="premium-dropdown-runtime.fixture.css"><div id="root"></div><span id="count">0</span><pre id="result">PENDING</pre><script src="premium-dropdown-runtime.fixture.js"></script>');
 const chrome=process.env.CHROME_BIN||['google-chrome','chromium','chromium-browser'].find(bin=>spawnSync(bin,['--version']).status===0);
 assert.ok(chrome,'Chromium required');
 for(const size of ['400,800','1366,900']){
   const result=spawnSync(chrome,['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--user-data-dir='+path.join(dir,size),'--window-size='+size,'--virtual-time-budget=15000','--dump-dom',pathToFileURL(html).href],{encoding:'utf8',timeout:45000,maxBuffer:4*1024*1024});
   assert.equal(result.status,0,result.error?.message||result.stderr);
   assert.ok(result.stdout.includes('<pre id="result">B25_DROPDOWN_PASS</pre>'),result.stdout.match(/<pre id="result">[^<]*<\/pre>/)?.[0]||'No browser result');
   console.log('PASS: actual React/Radix dropdown fixture '+size);
 }
} finally { fs.rmSync(dir,{recursive:true,force:true}); }
