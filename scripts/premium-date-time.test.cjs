const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');const {pathToFileURL}=require('node:url');
const expected={'src/components/form-karyawan.tsx':1,'src/components/formulir-pemesanan.tsx':2,'src/components/keuangan-ringkasan-grafik.tsx':1,'src/components/riwayat-pengeluaran-keuangan.tsx':1,'src/routes/booking.tsx':1,'src/components/booking-revision-dialog.tsx':1,'src/components/owner-booking-historical-correction.tsx':2};
for(const [file,count] of Object.entries(expected)) assert.equal((fs.readFileSync(file,'utf8').match(/<PremiumDateTime\b/g)||[]).length,count,file);
const remaining=fs.readdirSync('src',{recursive:true}).filter(p=>p.endsWith('.tsx')&&p!=='components/premium-date-time.tsx'&&/<input\b[^>]*\btype=["'](?:date|time|datetime-local)["']/.test(fs.readFileSync(path.join('src',p),'utf8')));
assert.deepEqual(remaining,[]);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'b25-date-time-'));
try{
 const build=spawnSync('bun',['build','scripts/premium-date-time.fixture.tsx','--target','browser','--outdir',dir],{encoding:'utf8',timeout:60000});
 assert.equal(build.status,0,build.stderr);
 const html=path.join(dir,'index.html');
 fs.writeFileSync(html,'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="premium-date-time.fixture.css"><div id="root"></div><span id="count">0</span><pre id="result">PENDING</pre><script src="premium-date-time.fixture.js"></script>');
 const chrome=process.env.CHROME_BIN||['google-chrome','chromium','chromium-browser'].find(bin=>spawnSync(bin,['--version']).status===0);
 assert.ok(chrome,'Chromium required');
 for(const size of ['400,800','1366,900']){
  const result=spawnSync(chrome,['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--user-data-dir='+path.join(dir,size),'--window-size='+size,'--virtual-time-budget=15000','--dump-dom',pathToFileURL(html).href],{encoding:'utf8',timeout:45000,maxBuffer:4*1024*1024});
  assert.equal(result.status,0,result.error?.message||result.stderr);
  assert.ok(result.stdout.includes('<pre id="result">B25_DATE_PASS</pre>'),result.stdout.match(/<pre id="result">[^<]*<\/pre>/)?.[0]||'No browser result');
  console.log('PASS: React calendar and time picker '+size);
 }
}finally{fs.rmSync(dir,{recursive:true,force:true});}
