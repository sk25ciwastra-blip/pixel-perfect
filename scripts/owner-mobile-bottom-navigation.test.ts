import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const shell = readFileSync('src/components/kerangka.tsx', 'utf8');
const header = readFileSync('src/components/adaptive-header.tsx', 'utf8');
const hkNav = readFileSync('src/components/housekeeping-mobile-nav.tsx', 'utf8');

function listContent(variable: string) {
  const match = shell.match(new RegExp('const ' + variable + ': Menu\\[\\] = \\[([\\s\\S]*?)\\];'));
  if (!match) throw new Error('Missing ' + variable);
  return [...match[1].matchAll(/ke: "([^"]+)", label: "([^"]+)"/g)].map(m => ({ path: m[1], label: m[2] }));
}

test('Owner mobile quick navigation is Dashboard, Transaksi, Housekeeping, Keuangan + Lainnya', () => {
  expect(listContent('bawahOwner')).toEqual([
    {path:'/', label:'Dashboard'},
    {path:'/transaksi', label:'Transaksi'},
    {path:'/housekeeping', label:'Housekeeping'},
    {path:'/keuangan', label:'Keuangan'},
  ]);
  expect(shell).toContain('const menuBawah = peran === "owner" ? bawahOwner : bawah;');
  expect(shell).toContain('const menuLain = menu.filter((m) => !menuBawah.some((b) => b.ke === m.ke));');
  expect(shell).toContain('{menuBawah.filter((m) => bolehAksesMenu(m.ke, peran, posisiKode)).map((m) => (');
  expect(shell).toContain('<MoreHorizontal className="h-5 w-5" />');
  expect(shell).toContain('grid grid-cols-5');
});

test('Receptionist and other non-HK role links remain unchanged', () => {
  expect(listContent('bawah')).toEqual([
    {path:'/', label:'Dashboard'},
    {path:'/kamar', label:'Kamar'},
    {path:'/booking', label:'Booking'},
    {path:'/tamu', label:'Tamu'},
  ]);
  expect(shell).toContain('posisiKode === "housekeeping" ? <HousekeepingMobileNav />');
  expect(hkNav).toContain("bagian: 'checklist'");
  expect(hkNav).toContain("bagian: 'riwayat'");
});

test('Owner moved links remain accessible through Lainnya and header remains sticky after approved redesign', () => {
  expect(shell).toContain('{menuLain.map((m) => (');
  expect(shell).toContain('menu.filter((m) => !menuBawah.some');
  expect(shell).toContain('<AdaptiveMobileHeader>');
  expect(header).toContain('sticky top-0 z-20');
  expect(shell).toContain('min-w-0 flex-col items-center');
  expect(shell).toContain('sm:text-[11px]');
});
