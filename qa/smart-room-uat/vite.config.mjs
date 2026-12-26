import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {fileURLToPath,URL} from 'node:url';
const at=(x)=>fileURLToPath(new URL(x,import.meta.url));
export default defineConfig({
 plugins:[react(),tailwindcss()],
 resolve:{alias:[
 {find:'@/components/receipt-actions',replacement:at('./no-write.tsx')},
 {find:'@/components/check-in-berhasil',replacement:at('./no-write.tsx')},
 {find:'@/integrations/supabase/client',replacement:at('./supabase.ts')},
 {find:'@/lib/data-live',replacement:at('./data-live.ts')},
 {find:'@/lib/peran',replacement:at('./peran.ts')},
 {find:'@/lib/sesi-kas',replacement:at('./sesi.ts')},
 {find:'@',replacement:at('../../src')}
 ]},
 build:{rollupOptions:{input:at('./index.html')},outDir:'/tmp/b25-smart-uat/build',emptyOutDir:true},
 optimizeDeps:{entries:['qa/smart-room-uat/index.html']},
 server:{host:'127.0.0.1',port:4191,strictPort:true}
});
