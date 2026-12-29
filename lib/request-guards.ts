// Limit actual bytes read, including requests without a Content-Length header.
const reject=(status:number,message:string)=>Response.json({error:message},{
 status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}
});
const tooLarge=()=>reject(413,"حجم الطلب أكبر من المسموح.");
const malformed=()=>reject(400,"بيانات الطلب غير صالحة.");

export async function readBytes(req:Request,max:number):Promise<ArrayBuffer|Response>{
 const length=req.headers.get("content-length");
 if(length!==null){
  if(!/^\d+$/.test(length))return malformed();
  if(Number(length)>max)return tooLarge();
 }
 if(!req.body)return malformed();
 const reader=req.body.getReader();
 let buffer=new Uint8Array(Math.min(max,4096)),size=0;
 try{
  for(;;){
   const {value,done}=await reader.read();
   if(done)break;
   if(size+value.byteLength>max){
    await reader.cancel().catch(()=>{});
    return tooLarge();
   }
   if(size+value.byteLength>buffer.length){
    const next=new Uint8Array(Math.min(max,Math.max(buffer.length*2,size+value.byteLength)));
    next.set(buffer);buffer=next;
   }
   buffer.set(value,size);
   size+=value.byteLength;
  }
 }catch{return malformed()}
 finally{reader.releaseLock()}
 if(!size||(length!==null&&size!==Number(length)))return malformed();
 return buffer.buffer.slice(0,size);
}

export async function readJson(req:Request,max:number):Promise<{data:unknown}|Response>{
 if(req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")
  return reject(415,"نوع البيانات غير مدعوم.");
 const bytes=await readBytes(req,max);
 if(bytes instanceof Response)return bytes;
 try{return {data:JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes))}}
 catch{return malformed()}
}

// Short-lived, per-instance backstop. A platform-wide quota belongs at the edge.
const perMinute={login:8,account:6,customerLogin:10,customerRegister:5,customerPassword:6,checkout:20,wishlist:90,tracking:60,upload:20,catalog:90};
type Scope=keyof typeof perMinute;
const buckets=new Map<string,number>();
let minute=-1;

function client(req:Request){
 // Only use forwarding metadata from a platform that supplies it.
 const address=process.env.VERCEL==="1"
  ? req.headers.get("x-vercel-forwarded-for")
  : ("cf" in req && req.cf)?req.headers.get("cf-connecting-ip"):null;
 if(!address)return "local";
 const ip=address.split(",")[0].trim();
 return /^[a-fA-F0-9:.]{2,45}$/.test(ip)?ip:"unknown";
}

export function throttle(req:Request,scope:Scope,now=Date.now()){
 const window=Math.floor(now/60000);
 if(window!==minute){buckets.clear();minute=window}
 const key=scope+":"+client(req);
 const bucket=buckets.has(key)||buckets.size<4096?key:scope+":overflow";
 const count=(buckets.get(bucket)??0)+1;
 buckets.set(bucket,count);
 if(count<=perMinute[scope])return null;
 if(count===perMinute[scope]+1)console.warn("Request limit reached",scope);
 return Response.json({error:"طلبات كثيرة. يرجى الانتظار قليلًا ثم إعادة المحاولة."},{
  status:429,headers:{"Retry-After":String(Math.ceil((60000-now%60000)/1000)),"Cache-Control":"private, no-store"}
 });
}
