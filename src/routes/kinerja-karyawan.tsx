import {createFileRoute} from '@tanstack/react-router';
import {Kerangka} from '@/components/kerangka';
import {KinerjaKaryawanPreview} from '@/components/kinerja-karyawan-preview';
import {meta} from '@/lib/meta';
import {usePeran} from '@/lib/peran';
import {canViewKinerjaPreview} from '@/lib/kinerja-preview-access';
export const Route=createFileRoute('/kinerja-karyawan')({
  head:()=>meta('Kinerja Karyawan','Pratinjau produktivitas tim dan komisi bulanan.'),
  component:HalamanKinerja,
});
function HalamanKinerja(){
  const {masuk,peran,posisiKode}=usePeran();
  if(!masuk||!canViewKinerjaPreview(peran,posisiKode))return null;
  return <Kerangka judul="Kinerja Karyawan" keterangan="Produktivitas tim, kontribusi omzet, dan akumulasi komisi bulanan."><KinerjaKaryawanPreview/></Kerangka>;
}
