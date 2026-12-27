export const MAX_GUEST_QUANTITY=99;
/** Quantity selection is only local; it never grants access or sends an order. */
export function adjustGuestQuantity(cart:Record<string,number>,id:string,delta:1|-1):Record<string,number>{
 const before=cart[id]??0;
 const next=Math.min(MAX_GUEST_QUANTITY,Math.max(0,before+delta));
 if(next===before)return cart;
 const updated={...cart};
 if(next===0)delete updated[id];else updated[id]=next;
 return updated;
}
