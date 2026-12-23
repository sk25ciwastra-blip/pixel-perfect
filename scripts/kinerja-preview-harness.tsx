import {createRoot} from 'react-dom/client';
import '@/styles.css';
import {KinerjaKaryawanPreview} from '@/components/kinerja-karyawan-preview';
const el=document.getElementById('root');
if(!el)throw Error('Missing harness root');
createRoot(el).render(<main className="mx-auto max-w-[1480px] p-3 sm:p-6"><KinerjaKaryawanPreview/></main>);
