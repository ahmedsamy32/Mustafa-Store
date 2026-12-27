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
