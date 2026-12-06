import { TAMU_TERMASUK, TARIF_TAMU_TAMBAHAN } from './tamu-tambahan';

// Keep parity with the existing check-in form (2 included + at most 18 extra).
export const BATAS_JUMLAH_TAMU = 20;

export type PenambahanTamu = {
  sebelumnya: number;
  ditambahkan: number;
  sesudah: number;
  jumlahBerbayarSebelum: number;
  jumlahBerbayarSesudah: number;
  tambahanBerbayar: number;
  biaya: number;
};

export function hitungPenambahanTamu(sebelumnya: number, ditambahkan: number): PenambahanTamu {
  if (!Number.isSafeInteger(sebelumnya) || sebelumnya < 1 || sebelumnya > BATAS_JUMLAH_TAMU) {
    throw new Error('Jumlah tamu sebelumnya tidak valid');
  }
  if (!Number.isSafeInteger(ditambahkan) || ditambahkan < 1 || sebelumnya + ditambahkan > BATAS_JUMLAH_TAMU) {
    throw new Error('Jumlah tamu tambahan harus positif dan tidak melampaui batas input');
  }
  const sesudah = sebelumnya + ditambahkan;
  const jumlahBerbayarSebelum = Math.max(0, sebelumnya - TAMU_TERMASUK);
  const jumlahBerbayarSesudah = Math.max(0, sesudah - TAMU_TERMASUK);
  const tambahanBerbayar = jumlahBerbayarSesudah - jumlahBerbayarSebelum;
  return {
    sebelumnya, ditambahkan, sesudah, jumlahBerbayarSebelum, jumlahBerbayarSesudah,
    tambahanBerbayar, biaya: tambahanBerbayar * TARIF_TAMU_TAMBAHAN,
  };
}
