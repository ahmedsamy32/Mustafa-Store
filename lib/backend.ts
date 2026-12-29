import {database,DatabaseError} from "./supabase";
import {env} from "cloudflare:workers";
import {storeName,type Store} from "./catalog";
export const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export const error=(error:string,status=400)=>json({error},status);
export const invalid=()=>error("يرجى مراجعة البيانات ثم إعادة المحاولة.");
export const db=database(env);
export function withDatabase(handler:(req:Request)=>Promise<Response>){
 return async (req:Request)=>{
  try{return await handler(req)}catch(e){
   if(e instanceof DatabaseError && e.code==="23505")return error("الرقم مسجّل بالفعل ببيانات أخرى.",409);
   console.error("Store request failed",e instanceof DatabaseError?e.code:"UNAVAILABLE");
   return error("تعذّر تأكيد العملية مع قاعدة البيانات. يرجى التحقق من الاتصال وإعادة المحاولة.",503);
  }
 };
}
export {owner,loginMode} from "@/lib/admin-auth";
export function safe(req:Request,format="application/json"){
 if(req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!==format||req.headers.get("sec-fetch-site")==="cross-site")return false;
 const origin=req.headers.get("Origin");
 if(!origin)return false;
 // Next can normalize a loopback address to localhost in req.url.
 // Use the actual request Host when present, including its port.
 const url=new URL(req.url);
 const host=(req.headers.get("host")||url.host).toLowerCase();
 try{
  const source=new URL(origin);
  return source.origin===origin && source.host===host && (source.protocol==="https:"||
   (source.protocol==="http:" && url.protocol==="http:" && ["localhost","127.0.0.1","[::1]"].includes(source.hostname)));
 }catch{return false}
}
export function configured(){
 return Boolean(env.PAYMOB_PUBLIC_KEY && env.PAYMOB_SECRET_KEY && env.PAYMOB_HMAC_SECRET && /^[1-9]\d*$/.test(env.PAYMOB_INTEGRATION_ID||"") && /^https:\/\/[a-z0-9.-]+$/i.test(env.STORE_PUBLIC_URL||""));
}
export async function getStore(settingsRead?:ReturnType<typeof db.readSettings>,admin=false):Promise<Store>{
 const store=await db.store(settingsRead,admin);
 // Recognize the previous default without overwriting a custom name or writing to Supabase.
 const settings=/^luna(?:[ -]store)?$/i.test(store.settings.name.trim())
  ? {...store.settings,name:storeName} : store.settings;
 return {...store,settings,cardReady:configured(),owner:false};
}
