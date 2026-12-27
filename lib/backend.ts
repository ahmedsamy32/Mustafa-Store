import {database,DatabaseError} from "./supabase";
import {env} from "cloudflare:workers";
import {storeName,type Store} from "./catalog";
export const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export const error=(error:string,status=400)=>json({error},status);
export const invalid=()=>error("راجعي البيانات ثم حاولي مرة أخرى.");
export const db=database(env);
export function withDatabase(handler:(req:Request)=>Promise<Response>){
 return async (req:Request)=>{
  try{return await handler(req)}catch(e){
   if(e instanceof DatabaseError && e.code==="23505")return error("الرقم مسجّل بالفعل ببيانات أخرى.",409);
   console.error("Store request failed",e instanceof DatabaseError?e.code:"UNAVAILABLE");
   return error("تعذّر تأكيد العملية مع قاعدة البيانات. راجعي الاتصال وحاولي مرة أخرى.",503);
  }
 };
}
export function owner(req:{headers: Pick<Headers,"get">}){
 const email=req.headers.get("oai-authenticated-user-email");
 return Boolean(req.headers.get("oai-authenticated-user-id") && env.STORE_OWNER_EMAIL && email && env.STORE_OWNER_EMAIL.trim().toLowerCase()===email.trim().toLowerCase());
}
export function safe(req:Request,format="application/json"){
 const origin=req.headers.get("Origin");
 return (!origin||origin===new URL(req.url).origin) && req.headers.get("content-type")?.split(";")[0]===format && req.headers.get("sec-fetch-site")!=="cross-site";
}
export function configured(){
 return Boolean(env.PAYMOB_PUBLIC_KEY && env.PAYMOB_SECRET_KEY && env.PAYMOB_HMAC_SECRET && /^[1-9]\d*$/.test(env.PAYMOB_INTEGRATION_ID||"") && /^https:\/\/[a-z0-9.-]+$/i.test(env.STORE_PUBLIC_URL||""));
}
export async function getStore():Promise<Store>{
 const store=await db.store();
 // Recognize the previous default without overwriting a custom name or writing to Supabase.
 const settings=/^luna(?:[ -]store)?$/i.test(store.settings.name.trim())
  ? {...store.settings,name:storeName} : store.settings;
 return {...store,settings,cardReady:configured(),owner:false};
}
