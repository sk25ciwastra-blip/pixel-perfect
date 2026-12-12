/** Store only opaque request references, never a guest or payment payload.
 * Browser persistence is a recovery aid, not an authorization boundary.
 * Storage failure blocks sending a new shortened-stay commit. */
export type LimitedRecovery = {quoteId:string;requestKey:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function limitedRecoveryKey(actor:string){
 if(!uuid.test(actor))throw Error('Sesi pengguna tidak valid');
 return 'b25:limited-walkin:pending:'+actor;
}
export function readLimitedRecovery(store:Pick<Storage,'getItem'>,actor:string):LimitedRecovery|null{
 const raw=store.getItem(limitedRecoveryKey(actor));
 if(raw===null)return null;
 const r=JSON.parse(raw);
 if(!r||typeof r.quoteId!=='string'||typeof r.requestKey!=='string'||!uuid.test(r.quoteId)||!uuid.test(r.requestKey))throw Error('Referensi pemulihan tidak valid; hubungi Owner');
 return {quoteId:r.quoteId,requestKey:r.requestKey};
}
export function rememberLimitedRecovery(store:Pick<Storage,'getItem'|'setItem'>,actor:string,r:LimitedRecovery){
 const prior=readLimitedRecovery(store,actor);
 if(prior&&(prior.quoteId!==r.quoteId||prior.requestKey!==r.requestKey))throw Error('Selesaikan transaksi sebelumnya dahulu');
 if(!uuid.test(r.quoteId)||!uuid.test(r.requestKey))throw Error('Referensi permintaan tidak valid');
 store.setItem(limitedRecoveryKey(actor),JSON.stringify({quoteId:r.quoteId,requestKey:r.requestKey}));
 const saved=readLimitedRecovery(store,actor);
 if(saved?.quoteId!==r.quoteId||saved.requestKey!==r.requestKey)throw Error('Penyimpanan pemulihan gagal');
}
export function clearLimitedRecovery(store:Pick<Storage,'getItem'|'removeItem'>,actor:string,r:LimitedRecovery){
 const prior=readLimitedRecovery(store,actor);
 if(prior?.quoteId===r.quoteId&&prior.requestKey===r.requestKey)store.removeItem(limitedRecoveryKey(actor));
}
