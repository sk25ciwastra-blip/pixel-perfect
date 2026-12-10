import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState, type FormEvent } from 'react';
import { Landmark, ShieldCheck, Pencil, Power, WalletCards, Building2, CreditCard, Copy, Check, Plus } from 'lucide-react';
import {ownerAccountChannel, ownerAccountLogoKey, bankProviders, ewalletProviders,ownerBankCode,type OwnerAccountChannel} from '@/lib/owner-account-channel';
import '@/components/owner-account-cards.css';
import { ActionResultDialog, type ActionResultState } from '@/components/action-result-dialog';
import { matchesOwnerBankReadback, type OwnerBankReadback } from '@/lib/owner-bank-readback';
import { supabase } from '@/integrations/supabase/client';
import { Kerangka } from '@/components/kerangka';
import { SubPengaturan } from '@/components/pengaturan-sub';
import { Button } from '@/components/ui/button';
import { rpc, useTable } from '@/lib/data-live';
import { usePeran } from '@/lib/peran';
import { meta } from '@/lib/meta';

export const Route = createFileRoute('/pengaturan-rekening-owner')({
  head: () => meta('Rekening Owner', 'Kelola rekening penerima transfer Baturaden 25 Homestay.'),
  component: RekeningOwner,
});

type Bank = ReturnType<typeof useTable<'finance_bank_accounts'>>['rows'][number];
function RekeningOwner() {
  const { siap, posisiKode, training } = usePeran();
  const owner = siap && posisiKode === 'owner' && !training.is_training;
  const banks = useTable('finance_bank_accounts', owner);
  const [selected, setSelected] = useState<Bank | null>(null);
  const [bankName, setBankName] = useState('');
  const [channel,setChannel]=useState<OwnerAccountChannel>('bank');
  const [viewChannel,setViewChannel]=useState<OwnerAccountChannel>('bank');
  const [showForm,setShowForm]=useState(false);
  const [accountName, setAccountName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [actionResult, setActionResult] = useState<ActionResultState | null>(null);

  async function verifiedBankRow(expected: OwnerBankReadback): Promise<boolean> {
    // Use a read-only lookup by the UUID returned from the existing RPC.
    // Successful list refresh alone does not establish that values persisted.
    if (!expected.id) return false;
    const { data, error: readError } = await supabase.from('finance_bank_accounts')
      .select('id, bank_name, account_name, account_number, logo_key, active')
      .eq('id', expected.id).maybeSingle();
    return !readError && matchesOwnerBankReadback(expected, data);
  }

  function edit(bank: Bank) {
    setSelected(bank);
    const nextChannel=ownerAccountChannel(bank.bank_name,bank.logo_key);
    setChannel(nextChannel);
    setViewChannel(nextChannel);
    setShowForm(true);
    setBankName(bank.bank_name);
    setAccountName(bank.account_name);
    setAccountNumber(bank.account_number);
    setError('');
  }
  function reset() {
    setShowForm(false);
    setSelected(null);
    setChannel('bank');
    setBankName('');
    setAccountName('');
    setAccountNumber('');
    setError('');
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!owner || busy || banks.loading || !!banks.error) return;
    const name = bankName.trim();
    const holder = accountName.trim();
    const number = accountNumber.replace(/\s/g, '');
    const logoKey=ownerAccountLogoKey(channel,name,selected?.logo_key ?? '');
    const numberValid=channel==='bank' ? /^[0-9]{5,30}$/.test(number) : /^[0-9]{8,20}$/.test(number);
    if (!name || !holder || !numberValid) {
      const detail = channel==='bank'
        ? 'Periksa nama bank, nama pemilik rekening, dan nomor rekening (5–30 digit).'
        : 'Periksa penyedia e-wallet, nama pemilik, dan nomor akun (8–20 digit).';
      setError(detail);
      setActionResult({ kind: 'error', title: 'Rekening belum dapat disimpan', description: detail });
      return;
    }
    setBusy(true);
    setError('');
    const editing = selected !== null;
    let writeConfirmed = false;
    try {
      const { data: writtenId, error: writeError } = await rpc('upsert_finance_bank_account', {
        _id: selected?.id ?? null, _bank_name: name, _account_name: holder,
        _account_number: number, _logo_key: logoKey,
        _active: selected?.active ?? true,
      });
      if (writeError) throw new Error(writeError.message);
      writeConfirmed = true;
      await banks.refresh({ throwOnError: true });
      const id = typeof writtenId === 'string' ? writtenId : '';
      const verified = (!selected || id === selected.id) && await verifiedBankRow({
        id,
        bank_name: name,
        account_name: holder,
        account_number: number,
        logo_key: logoKey.trim(),
        active: selected?.active ?? true,
      });
      if (!verified) throw new Error('Saved bank values not verified');
      reset();
      setActionResult({
        kind: 'success',
        title: editing ? 'Rekening berhasil diperbarui' : 'Rekening berhasil ditambahkan',
        description: editing
          ? 'Perubahan rekening telah disimpan dan daftar rekening berhasil diperbarui.'
          : 'Rekening Owner telah disimpan dan muncul dalam daftar rekening.',
      });
    } catch {
      const detail = writeConfirmed
        ? 'Perubahan mungkin sudah tersimpan, tetapi nilai rekening belum cocok atau tidak dapat diverifikasi saat dibaca ulang. Periksa daftar rekening sebelum mengulangi.'
        : 'Penyimpanan rekening belum berhasil dikonfirmasi. Periksa data dan akses sebelum mencoba kembali.';
      setError(detail);
      setActionResult({
        kind: 'error',
        title: writeConfirmed ? 'Periksa kembali data rekening' : 'Rekening gagal disimpan',
        description: detail,
      });
    } finally {
      setBusy(false);
    }
  }
  async function toggle(bank: Bank) {
    if (!owner || busy || banks.loading || !!banks.error) return;
    setBusy(true);
    setError('');
    let writeConfirmed = false;
    try {
      const { data: writtenId, error: writeError } = await rpc('upsert_finance_bank_account', {
        _id: bank.id, _bank_name: bank.bank_name, _account_name: bank.account_name,
        _account_number: bank.account_number, _logo_key: bank.logo_key, _active: !bank.active,
      });
      if (writeError) throw new Error(writeError.message);
      writeConfirmed = true;
      await banks.refresh({ throwOnError: true });
      const verified = writtenId === bank.id && await verifiedBankRow({
        id: bank.id,
        bank_name: bank.bank_name.trim(),
        account_name: bank.account_name.trim(),
        account_number: bank.account_number.trim(),
        logo_key: bank.logo_key.trim(),
        active: !bank.active,
      });
      if (!verified) throw new Error('Saved bank status not verified');
      if (selected?.id === bank.id) reset();
      setActionResult({
        kind: 'success',
        title: bank.active ? 'Rekening berhasil dinonaktifkan' : 'Rekening berhasil diaktifkan',
        description: bank.active
          ? 'Status rekening telah diperbarui menjadi nonaktif.'
          : 'Status rekening telah diperbarui menjadi aktif.',
      });
    } catch {
      const detail = writeConfirmed
        ? 'Status rekening mungkin sudah berubah, tetapi nilai atau status aktif belum cocok atau tidak dapat diverifikasi. Periksa daftar sebelum mengulangi.'
        : 'Perubahan status rekening belum berhasil dikonfirmasi. Periksa data sebelum mencoba kembali.';
      setError(detail);
      setActionResult({
        kind: 'error',
        title: writeConfirmed ? 'Periksa kembali status rekening' : 'Perubahan status rekening gagal',
        description: detail,
      });
    } finally {
      setBusy(false);
    }
  }

  useEffect(()=>{
    if(showForm)document.getElementById('owner-account-editor')?.scrollIntoView({block:'nearest',behavior:'smooth'});
  },[showForm,selected]);

  const bankRows=banks.rows.filter(row=>ownerAccountChannel(row.bank_name,row.logo_key)==='bank');
  const walletRows=banks.rows.filter(row=>ownerAccountChannel(row.bank_name,row.logo_key)==='ewallet');

  if (!siap) return <Kerangka judul="Rekening Owner"><SubPengaturan><p>Memeriksa akses…</p></SubPengaturan></Kerangka>;
  if (!owner) return <Kerangka judul="Rekening Owner"><SubPengaturan><p role="alert">Halaman ini khusus Owner.</p></SubPengaturan></Kerangka>;

  return (
    <Kerangka judul="Rekening Owner" keterangan="Rekening tujuan transfer milik Owner.">
      <SubPengaturan>
        <div className="mx-auto max-w-6xl space-y-5">
          <header className="owner-accounts-intro">
            <span className="owner-accounts-heading-icon">
              {viewChannel==='bank'?<Landmark aria-hidden="true"/>:<WalletCards aria-hidden="true"/>}
            </span>
            <div className="owner-accounts-intro-copy">
              <h1>{viewChannel==='bank'?'Rekening Bank':'E-Wallet'}</h1>
              <p>{viewChannel==='bank'?'Tujuan transfer bank resmi milik Owner':'Dompet digital tujuan pembayaran milik Owner'}</p>
            </div>
            <span className="owner-accounts-intro-count"><CreditCard aria-hidden="true"/>
              {viewChannel==='bank'?bankRows.length:walletRows.length} {viewChannel==='bank'?'Rekening':'Akun'}</span>
          </header>

          <div className="owner-accounts-tabbar">
            <div className="owner-accounts-tabs" role="tablist" aria-label="Jenis rekening Owner">
              <button type="button" role="tab" id="owner-bank-tab" aria-controls="owner-bank-panel"
                aria-selected={viewChannel==='bank'} onClick={()=>setViewChannel('bank')}>
                <Landmark aria-hidden="true"/> Rekening Bank</button>
              <button type="button" role="tab" id="owner-wallet-tab" aria-controls="owner-wallet-panel"
                aria-selected={viewChannel==='ewallet'} onClick={()=>setViewChannel('ewallet')}>
                <WalletCards aria-hidden="true"/> E-Wallet</button>
            </div>
            <Button type="button" className="owner-accounts-add"
              onClick={()=>{setSelected(null);setChannel(viewChannel);setBankName('');setAccountName('');setAccountNumber('');setError('');setShowForm(current=>!current);}}>
              <Plus aria-hidden="true"/> {showForm?'Tutup Form':'Tambah '+(viewChannel==='bank'?'Rekening':'E-Wallet')}
            </Button>
          </div>

          {showForm&&<section id="owner-account-editor" className="panel-mewah owner-accounts-form" aria-labelledby="rekening-owner-title">
            <div className="mb-4 flex items-start gap-3">
              <span className="ikon-bulat flex size-11 shrink-0 items-center justify-center text-gold">
                {channel==='bank'?<Landmark aria-hidden="true"/>:<WalletCards aria-hidden="true"/>}</span>
              <div><h2 id="rekening-owner-title" className="font-serif text-xl font-bold">
                {selected?'Ubah':'Tambah'} {channel==='bank'?'Rekening Bank':'E-Wallet'}</h2>
                <p className="mt-1 text-xs text-muted-foreground">Hanya Owner dapat menambah, mengubah, dan mengaktifkan rekening.</p></div>
            </div>
            <div className="owner-accounts-channel" role="group" aria-label="Jenis rekening">
              <button type="button" aria-pressed={channel==='bank'} disabled={busy} onClick={()=>{setChannel('bank');setBankName('');setError('');}}>
                <Building2 aria-hidden="true"/> Rekening Bank</button>
              <button type="button" aria-pressed={channel==='ewallet'} disabled={busy} onClick={()=>{setChannel('ewallet');setBankName('');setError('');}}>
                <WalletCards aria-hidden="true"/> E-Wallet</button>
            </div>
            <form onSubmit={e=>void save(e)} className="owner-accounts-form-fields">
              <label>{channel==='bank'?'Nama Bank':'Penyedia E-Wallet'}
                <input required list={channel==='bank'?'owner-bank-providers':'owner-wallet-providers'}
                  maxLength={100} value={bankName}
                  onChange={e=>setBankName(e.target.value)} disabled={busy}
                  placeholder={channel==='bank'?'Contoh: BCA, BRI, Mandiri':'Contoh: DANA, GoPay, OVO'} />
              </label>
              <datalist id="owner-bank-providers">{bankProviders.map(p=><option key={p} value={p}/>)}</datalist>
              <datalist id="owner-wallet-providers">{ewalletProviders.map(p=><option key={p} value={p}/>)}</datalist>
              <label>Nama Pemilik
                <input required maxLength={150} value={accountName} onChange={e=>setAccountName(e.target.value)} disabled={busy} placeholder="Nama sesuai rekening atau akun"/>
              </label>
              <label>{channel==='bank'?'No. Rekening':'No. E-Wallet'}
                <input required inputMode="numeric" maxLength={30} value={accountNumber}
                  onChange={e=>setAccountNumber(e.target.value.replace(/[^0-9\s]/g,''))} disabled={busy}
                  placeholder={channel==='bank'?'Nomor rekening resmi':'Nomor akun/HP yang terdaftar'} />
              </label>
              <p className="owner-accounts-help"><ShieldCheck aria-hidden="true"/> Periksa kembali nama dan nomor tujuan pembayaran sebelum disimpan.</p>
              {(error||banks.error)&&<p role="alert" className="text-sm text-destructive">{error||banks.error}</p>}
              <div className="owner-accounts-form-actions">
                <Button disabled={busy||banks.loading||!!banks.error}>
                  {busy?'Menyimpan…':selected?'Simpan Perubahan':'Tambah '+(channel==='bank'?'Rekening':'E-Wallet')}
                </Button>
                {selected&&<Button type="button" variant="outline" disabled={busy} onClick={reset}>Batal Mengubah</Button>}
              </div>
            </form>
          </section>}

          {viewChannel==='bank'&&<section id="owner-bank-panel" role="tabpanel" aria-labelledby="owner-bank-tab"
            className="owner-accounts-section">
            <div className="owner-accounts-section-title">
              <span className="owner-accounts-section-icon"><Building2 aria-hidden="true"/></span>
              <div><h2>Rekening Bank</h2><p>Tujuan transfer bank resmi milik Owner</p></div>
              <span className="owner-accounts-count">{bankRows.length} rekening</span>
            </div>
            {banks.loading&&<p role="status">Memuat rekening…</p>}
            {!banks.loading&&!banks.error&&bankRows.length===0&&<p className="owner-accounts-empty">Belum ada rekening bank.</p>}
            <div className="owner-accounts-grid">
              {bankRows.map(bank=><AccountCard key={bank.id} bank={bank} channel="bank"
                busy={busy} edit={edit} toggle={toggle}/>)}
            </div>
          </section>}

          {viewChannel==='ewallet'&&<section id="owner-wallet-panel" role="tabpanel" aria-labelledby="owner-wallet-tab"
            className="owner-accounts-section">
            <div className="owner-accounts-section-title">
              <span className="owner-accounts-section-icon"><WalletCards aria-hidden="true"/></span>
              <div><h2>E-Wallet</h2><p>Dompet digital tujuan pembayaran</p></div>
              <span className="owner-accounts-count">{walletRows.length} akun</span>
            </div>
            {!banks.loading&&!banks.error&&walletRows.length===0&&<p className="owner-accounts-empty">Belum ada akun e-wallet.</p>}
            <div className="owner-accounts-grid">
              {walletRows.map(bank=><AccountCard key={bank.id} bank={bank} channel="ewallet"
                busy={busy} edit={edit} toggle={toggle}/>)}
            </div>
          </section>}
        </div>
        <ActionResultDialog result={actionResult} onClose={() => setActionResult(null)} />
      </SubPengaturan>
    </Kerangka>
  );
}

/**
 * Official provider-site favicons are requested at display time rather than
 * redistributing logo collections with noncommercial-only asset licenses.
 * The readable wordmark remains available if the image cannot load.
 */
const providerDomains:Record<string,string>={
  bca:'bca.co.id',bri:'bri.co.id',bni:'bni.co.id',
  mandiri:'bankmandiri.co.id','bank-mandiri':'bankmandiri.co.id',
  danamon:'danamon.co.id',allobank:'allobank.com','allo-bank':'allobank.com',
  superbank:'superbank.id',bsi:'bankbsi.co.id',seabank:'seabank.co.id',
  dana:'dana.id',ovo:'ovo.id',gopay:'gopay.co.id',shopeepay:'shopeepay.co.id',
  linkaja:'linkaja.id','link-aja':'linkaja.id',
};
function ProviderMark({slug,channel,name}:{
  slug:string;channel:OwnerAccountChannel;name:string;
}){
  const [broken,setBroken]=useState(false);
  const domain=providerDomains[slug];
  return <span className="owner-account-mark" aria-hidden="true">
    {domain&&!broken
      ?<img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`}
        alt="" title={name} width={30} height={30} loading="lazy" referrerPolicy="no-referrer"
        onError={()=>setBroken(true)}/>
      :channel==='bank'?<Landmark/>:<WalletCards/>}
  </span>;
}

function AccountCard({bank,channel,busy,edit,toggle}:{
  bank:Bank;channel:OwnerAccountChannel;busy:boolean;
  edit:(bank:Bank)=>void;toggle:(bank:Bank)=>Promise<void>;
}){
  const [copied,setCopied]=useState(false);
  const code=channel==='bank'?ownerBankCode(bank.bank_name):null;
  const slug=bank.bank_name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  async function copyAccount(){
    try{await navigator.clipboard.writeText(bank.account_number);setCopied(true);}
    catch{setCopied(false);}
  }
  return <article className="owner-account-card" data-channel={channel} data-active={bank.active}
    data-provider={slug}>
    <header className="owner-account-card-head">
      <ProviderMark slug={slug} channel={channel} name={bank.bank_name}/>
      <span className="owner-account-brand">{bank.bank_name}</span>
      <span className="owner-account-status">{bank.active?'✓ AKTIF':'NONAKTIF'}</span>
    </header>
    <div className="owner-account-card-details">
      <p className="owner-account-holder">{bank.account_name}</p>
      <div className="owner-account-type-code"><span>{channel==='bank'?'REKENING BANK':'E-WALLET'}</span>
        {code&&<span>Kode Bank <strong>{code}</strong></span>}</div>
      <div className="owner-account-number">
        <CreditCard aria-hidden="true"/>
        <span className="owner-account-number-text">{bank.account_number}</span>
        <button type="button" className="owner-account-copy" disabled={busy}
          aria-label={`Salin nomor ${channel==='bank'?'rekening':'akun'} ${bank.bank_name}`}
          title={copied?'Tersalin':'Salin nomor'} onClick={()=>void copyAccount()}>
          {copied?<Check aria-hidden="true"/>:<Copy aria-hidden="true"/>}
        </button>
      </div>
    </div>
    <footer className="owner-account-card-actions">
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>edit(bank)}>
        <Pencil aria-hidden="true"/> Ubah</Button>
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void toggle(bank)}>
        <Power aria-hidden="true"/> {bank.active?'Nonaktifkan':'Aktifkan'}</Button>
    </footer>
  </article>;
}
