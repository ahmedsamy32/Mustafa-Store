import {env} from "cloudflare:workers";
export async function productImage(key:string,body?:ArrayBuffer){
 const secret=env.SUPABASE_SECRET_KEY?.trim();
 const base=env.SUPABASE_URL?.trim();
 if(!secret||!base||!/^https:\/\/[\w.-]+\/?$/.test(base)||!/^[-a-f0-9]{36}$/.test(key))throw Error("Invalid media configuration");
 const headers:Record<string,string>={apikey:secret};
 if(secret.startsWith("eyJ"))headers.Authorization="Bearer "+secret;
 if(body)headers["Content-Type"]="image/webp";
 return fetch(new URL("/storage/v1/object/"+(body?"":"authenticated/")+"mustafa-products/"+key+".webp",base),{
  method:body?"POST":"GET",headers,body:body?new Uint8Array(body):undefined,redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(20000)
 });
}
