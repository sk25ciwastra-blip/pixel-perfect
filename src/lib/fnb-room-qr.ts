/** ISO QR Model 2, fixed version 8-L, byte mode, mask 0. Local-only encoding.
 * Capacity: 192 UTF-8 bytes. No room data is sent to a third-party QR service.
 */
const N=49, DATA=194, EC=24;
function mul(a:number,b:number){let r=0;for(let i=0;i<8;i++){if(b&1)r^=a;b>>>=1;a=(a<<1)^((a&128)?0x11d:0);}return r;}
function remainder(data:number[]){let gen=[1],root=1;for(let i=0;i<EC;i++){const next=Array<number>(gen.length+1).fill(0);gen.forEach((v,j)=>{next[j]!^=v;next[j+1]!^=mul(v,root);});gen=next;root=mul(root,2);}
 const r=[...data,...Array<number>(EC).fill(0)];for(let i=0;i<data.length;i++){const factor=r[i]!;gen.forEach((v,j)=>{r[i+j]!^=mul(v,factor);});}return r.slice(-EC);}
export function roomQrMatrix(value:string):boolean[][]{
 const bytes=new TextEncoder().encode(value);if(bytes.length>192)throw new Error('Alamat QR terlalu panjang.');
 const bits:number[]=[];const append=(v:number,n:number)=>{for(let i=n-1;i>=0;i--)bits.push((v>>>i)&1);};
 append(4,4);append(bytes.length,8);for(const b of bytes)append(b,8);append(0,Math.min(4,DATA*8-bits.length));while(bits.length%8)bits.push(0);
 const data:number[]=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>a*2+b,0));for(let i=0;data.length<DATA;i++)data.push(i%2?0x11:0xec);
 const blocks=[data.slice(0,97),data.slice(97)];const checks=blocks.map(remainder);const stream:number[]=[];for(let i=0;i<97;i++)for(const b of blocks)stream.push(b[i]!);for(let i=0;i<EC;i++)for(const b of checks)stream.push(b[i]!);
 const matrix=Array.from({length:N},()=>Array<boolean>(N).fill(false));const reserved=Array.from({length:N},()=>Array<boolean>(N).fill(false));
 const put=(x:number,y:number,v:boolean)=>{if(x>=0&&x<N&&y>=0&&y<N){matrix[y]![x]=v;reserved[y]![x]=true;}};
 for(const [x,y] of [[3,3],[N-4,3],[3,N-4]] as const)for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const d=Math.max(Math.abs(dx),Math.abs(dy));put(x+dx,y+dy,d!==2&&d!==4);}
 for(let i=8;i<N-8;i++){put(6,i,i%2===0);put(i,6,i%2===0);}
 for(const y of [6,24,42])for(const x of [6,24,42]){if((x===6&&y===6)||(x===42&&y===6)||(x===6&&y===42))continue;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)put(x+dx,y+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);}
 const format=0x77c4;const bit=(v:number,i:number)=>((v>>>i)&1)!==0;
 for(let i=0;i<=5;i++)put(8,i,bit(format,i));put(8,7,bit(format,6));put(8,8,bit(format,7));put(7,8,bit(format,8));for(let i=9;i<15;i++)put(14-i,8,bit(format,i));
 for(let i=0;i<8;i++)put(N-1-i,8,bit(format,i));for(let i=8;i<15;i++)put(8,N-15+i,bit(format,i));put(8,N-8,true);
 let version=8;for(let i=0;i<12;i++)version=(version<<1)^((version>>>11)*0x1f25);version=(8<<12)|version;
 for(let i=0;i<18;i++){const a=N-11+i%3,b=Math.floor(i/3);put(a,b,bit(version,i));put(b,a,bit(version,i));}
 let k=0;for(let right=N-1;right>=1;right-=2){if(right===6)right=5;for(let i=0;i<N;i++){const y=((right+1)&2)===0?N-1-i:i;for(let j=0;j<2;j++){const x=right-j;if(reserved[y]![x])continue;const value=k<stream.length*8&&bit(stream[k>>>3]!,7-(k&7));matrix[y]![x]=value!==((x+y)%2===0);k++;}}}
 return matrix;
}
export function roomQrSvg(value:string){const matrix=roomQrMatrix(value);const path=matrix.flatMap((row,y)=>row.flatMap((on,x)=>on?['M'+(x+4)+' '+(y+4)+'h1v1h-1z']:[])).join('');return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 57 57" shape-rendering="crispEdges"><rect width="57" height="57" fill="white"/><path d="'+path+'" fill="black"/></svg>';}

/** Permanent room labels always target the official guest app, including in editor preview. */
export function permanentRoomQrLink(roomId:string):string{
 return 'https://app.baturaden25.com/pesan-dapur?room='+encodeURIComponent(roomId);
}

/** Permanent QR for orders within the homestay area, without a room. */
export function permanentGeneralQrLink():string{return 'https://app.baturaden25.com/pesan-dapur?general=1';}

/** Preserve the public QR's canonical numeric parameter across router validation,
 * serialization, and a second validation (SSR/client hydration or reload).
 * The prior boolean output was rejected on the next validation pass.
 */
export function normalizeGuestQrSearch(s:Record<string,unknown>){
 const room=typeof s['room']==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s['room'])?s['room']:undefined;
 const general=s['general']===1||s['general']==='1'||s['general']===true?1 as const:undefined;
 return {room,general};
}
