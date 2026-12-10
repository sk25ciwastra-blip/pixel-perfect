/** On-demand administrative kelurahan index, bundled as 25 small static files.
 * Source/license: public/data/kelurahan/ATTRIBUTION.md (CC BY 4.0).
 * Search only uses the village name; NO guest data is sent off-origin.
 */
export type KelurahanRow = readonly [village: string, district: string, city: string];
export type KelurahanSuggestion = { key: string; label: string; village: string };
const loaded = new Map<string, Promise<KelurahanRow[]>>();

export function kelurahanIndexFile(term: string): string | null {
  const initial = term.trim().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().charAt(0);
  if (!/^[a-z]$/.test(initial)) return null;
  return initial;
}

export function formatKelurahanSuggestion([village, district, city]: KelurahanRow) {
  return `${district}, ${village}, ${city}`;
}

export function filterKelurahanSuggestions(term: string, rows: readonly KelurahanRow[], max = 8): KelurahanSuggestion[] {
  const compact=(value:string)=>value.toLocaleLowerCase('id-ID').replace(/[^a-z0-9]/g,'');
  const needle = compact(term.trim());
  if (needle.length < 2) return [];
  const matches = rows
    // "Mekarjaya" must match the official spelling "Mekar Jaya".
    .filter(([village]) => compact(village).startsWith(needle))
    .map(row => ({
      key: row.join('|'), village: row[0], label: formatKelurahanSuggestion(row),
      score: (compact(row[0]) === needle ? 0 : 3) +
        (row[2].toLocaleLowerCase('id-ID') === 'kota bandung' ? 0 : 1),
    }))
    .sort((a,b)=>a.score-b.score || a.label.localeCompare(b.label,'id',{sensitivity:'base'}));
  return matches.slice(0, max).map(({key,village,label})=>({key,village,label}));
}

export async function findKelurahan(term: string): Promise<KelurahanSuggestion[]> {
  const key = kelurahanIndexFile(term);
  if (!key || term.trim().length < 2) return [];
  if (!loaded.has(key)) {
    loaded.set(key, fetch(`/data/kelurahan/${key}.json`, { cache:'force-cache' })
      .then(async response => {
        if (!response.ok) throw new Error('Indeks kelurahan tidak tersedia');
        return await response.json() as KelurahanRow[];
      }).catch(error => { loaded.delete(key); throw error; }));
  }
  return filterKelurahanSuggestions(term, await loaded.get(key)!);
}
