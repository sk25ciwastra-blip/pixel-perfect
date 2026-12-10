/** Presentation-only category stored in the existing logo_key field.
 * No schema change, bank account number rewrite, or payment routing mutation.
 */
export type OwnerAccountChannel='bank'|'ewallet';
const ewNames=new Set(['DANA','OVO','GOPAY','GO-PAY','SHOPEEPAY','SHOPEE PAY',
  'LINKAJA','LINK AJA','SAKUKU','ISAKU','ASTRAPAY']);
export const bankProviders=['AlloBank','Bank Jago','Bank Mega','BCA','BNI','BRI',
  'BSI','BTN','CIMB Niaga','Danamon','Mandiri','OCBC NISP','Permata Bank',
  'SeaBank','Superbank'] as const;
export const ewalletProviders=['AstraPay','DANA','GoPay','LinkAja','OVO','Sakuku','ShopeePay'] as const;
export const compareOwnerProviderNames=(a:string,b:string)=>
  a.localeCompare(b,'id',{sensitivity:'base',numeric:true});
export const bankCodeByName:Record<string,string>={
  BCA:'014',BNI:'009',BRI:'002',MANDIRI:'008','BANK MANDIRI':'008',
  BSI:'451',ALLOBANK:'567','ALLO BANK':'567',SUPERBANK:'562','SUPER BANK':'562',
  DANAMON:'011','BANK DANAMON':'011',
  'OCBC NISP':'028','CIMB NIAGA':'022','BANK MEGA':'426',SEABANK:'535',
  BTN:'200','PERMATA BANK':'013','BANK JAGO':'542',
};
const tidy=(str:string)=>str.toUpperCase().replace(/\s+/g,' ').trim();
export function ownerAccountChannel(bankName:string,logoKey=''):OwnerAccountChannel {
  const key=logoKey.toLowerCase();
  if(key.startsWith('ewallet:'))return 'ewallet';
  if(key.startsWith('bank:'))return 'bank';
  return ewNames.has(tidy(bankName))?'ewallet':'bank';
}
export function ownerAccountLogoKey(channel:OwnerAccountChannel,bankName:string,original=''){
  const slug=bankName.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  if(channel==='ewallet')return 'ewallet:'+slug;
  // Existing legacy custom bank logo keys are preserved when editing.
  if(original&&!original.startsWith('ewallet:')&&!original.startsWith('bank:'))
    return original;
  return 'bank:'+slug;
}
export function ownerBankCode(bankName:string){
  return bankCodeByName[tidy(bankName)]??null;
}
export function accountMonogram(bankName:string){
  const label=bankName.trim();
  if(!label)return '?';
  if(label.length<=8)return label.toUpperCase();
  return label.split(/\s+/).slice(0,2).map(x=>x.slice(0,1)).join('').toUpperCase();
}
