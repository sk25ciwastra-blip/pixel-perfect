/** On-demand locally bundled administrative kelurahan + kecamatan indices.
 * Source/license: public/data/kelurahan/ATTRIBUTION.md (CC BY 4.0).
 * Prioritize Kota Bandung and Kabupaten Bandung but keep all Indonesia searchable.
 * No guest address, search term or coordinates are sent to third-party services.
 */
export type KelurahanRow = readonly [village: string, district: string, city: string];
export type KecamatanRow = readonly [district: string, city: string];
export type KelurahanSuggestion = {
  key: string; label: string; village: string;
  kind?: 'kelurahan' | 'kecamatan'; city?: string;
};
const loaded = new Map<string, Promise<KelurahanRow[]>>();
let kecamatanLoaded: Promise<KecamatanRow[]> | undefined;

function compact(value:string):string {
  return value.toLocaleLowerCase('id-ID').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
}
function searchText(term:string) {
  return term.trim().replace(/^kec(?:amatan)?[.\s]+/i,'');
}
function bandungPriority(city:string):number {
  const n=compact(city);
  if(n==='kotabandung') return 0;
  if(n==='kabupatenbandung') return 1;
  if(n==='kabupatenbandungbarat') return 2;
  return 3;
}

export function kelurahanIndexFile(term: string): string | null {
  const initial = searchText(term).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().charAt(0);
  if (!/^[a-z]$/.test(initial)) return null;
  return initial;
}

export function formatKelurahanSuggestion([village, district, city]: KelurahanRow) {
  return `${village}, ${district}, ${city}`;
}
export function formatKecamatanSuggestion([district,city]:KecamatanRow) {
  return `Kecamatan ${district}, ${city}`;
}

export function filterKelurahanSuggestions(term: string, rows: readonly KelurahanRow[], max = 8): KelurahanSuggestion[] {
  const needle=compact(searchText(term));
  if (needle.length<2) return [];
  const matches=rows.filter(([village])=>compact(village).startsWith(needle))
    .map(row=>({
      key:row.join('|'),village:row[0],label:formatKelurahanSuggestion(row),
      kind:'kelurahan' as const,city:row[2],
      score:bandungPriority(row[2])*10+(compact(row[0])===needle?0:3),
    }))
    .sort((a,b)=>a.score-b.score||a.label.localeCompare(b.label,'id',{sensitivity:'base'}));
  return matches.slice(0,max).map(({key,village,label,kind,city})=>({key,village,label,kind,city}));
}

export function filterKecamatanSuggestions(term:string,rows:readonly KecamatanRow[],max=8):KelurahanSuggestion[]{
  const needle=compact(searchText(term));
  if(needle.length<2)return [];
  const seen=new Set<string>();
  const matches=rows.filter(([district])=>compact(district).startsWith(needle))
    .filter(row=>{const key=row.join('|');if(seen.has(key))return false;seen.add(key);return true;})
    .map(row=>({
      key:`kecamatan|${row.join('|')}`,
      village:'',label:formatKecamatanSuggestion(row),
      kind:'kecamatan' as const,city:row[1],
      score:bandungPriority(row[1])*10+(compact(row[0])===needle?0:3),
    }))
    .sort((a,b)=>a.score-b.score||a.label.localeCompare(b.label,'id',{sensitivity:'base'}));
  return matches.slice(0,max).map(({key,village,label,kind,city})=>({key,village,label,kind,city}));
}

export function combineAddressSuggestions(term:string,kelurahan:readonly KelurahanSuggestion[],kecamatan:readonly KelurahanSuggestion[],max=8):KelurahanSuggestion[]{
  const needle=compact(searchText(term));
  const all=[...kelurahan,...kecamatan];
  const scored=all.map(item=>{
    const target=item.kind==='kecamatan'
      ?item.label.replace(/^Kecamatan\s+/i,'').split(',')[0]??''
      :item.village;
    return {...item,score:bandungPriority(item.city??'')*100+
      (compact(target)===needle?0:10)+(item.kind==='kecamatan'?2:0)};
  });
  scored.sort((a,b)=>a.score-b.score||a.label.localeCompare(b.label,'id',{sensitivity:'base'}));
  return scored.slice(0,max).map(({score:_,...item})=>item);
}

function getKelurahanFile(key:string):Promise<KelurahanRow[]> {
  if(!loaded.has(key))loaded.set(key,fetch(`/data/kelurahan/${key}.json`,{cache:'force-cache'})
    .then(async res=>{
      if(!res.ok)throw new Error('Indeks kelurahan tidak tersedia');
      return await res.json() as KelurahanRow[];
    }).catch(error=>{loaded.delete(key);throw error;}));
  return loaded.get(key)!;
}
function getKecamatanIndex():Promise<KecamatanRow[]> {
  if(!kecamatanLoaded)kecamatanLoaded=fetch('/data/kelurahan/kecamatan-index.json',{cache:'force-cache'})
    .then(async res=>{
      if(!res.ok)throw new Error('Indeks kecamatan tidak tersedia');
      return await res.json() as KecamatanRow[];
    }).catch(error=>{kecamatanLoaded=undefined;throw error;});
  return kecamatanLoaded;
}

export async function findKelurahan(term: string): Promise<KelurahanSuggestion[]> {
  const key=kelurahanIndexFile(term);
  if(!key||searchText(term).trim().length<2)return [];
  const [villages,districts]=await Promise.all([
    getKelurahanFile(key).catch(()=>([] as KelurahanRow[])),
    getKecamatanIndex().catch(()=>([] as KecamatanRow[])),
  ]);
  return combineAddressSuggestions(term,
    filterKelurahanSuggestions(term,villages,20),
    filterKecamatanSuggestions(term,districts,20));
}
