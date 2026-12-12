import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';
// The confirmation message component is the only runtime backend dependency.
// Replace it in this localhost-only harness, never in the application build.
export default defineConfig({
  plugins:[react(),tailwindcss(),{
    name:'synthetic-no-backend',enforce:'pre',
    resolveId(id){if(id==='@/components/pesan-template-konfirmasi')return '\0synthetic-confirmation-message';},
    load(id){if(id==='\0synthetic-confirmation-message')return 'export function PesanTemplateKonfirmasi(){return null;}';}
  }],
  resolve:{alias:{'@':fileURLToPath(new URL('../src',import.meta.url))}},
  server:{host:'127.0.0.1',port:4188,strictPort:true}
});