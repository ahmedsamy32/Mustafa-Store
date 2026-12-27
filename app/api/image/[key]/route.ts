import {productImage} from "@/lib/product-image";
import {env} from "cloudflare:workers";
export async function GET(req:Request){
 const key=new URL(req.url).pathname.split("/").pop()||"";
 if(!/^[0-9a-f-]{36}$/.test(key))return new Response(null,{status:404});
 let image:{body:ReadableStream|null}|null=null;
 try{
  const result=await productImage(key);
  if(result.ok)image=result;
  else if(result.status!==404&&result.status!==400&&!env.BUCKET)return new Response(null,{status:503});
 }catch{if(!env.BUCKET)return new Response(null,{status:503})}
 if(!image&&env.BUCKET)image=await env.BUCKET.get(key);
 if(!image)return new Response(null,{status:404});
 return new Response(image.body,{headers:{"Content-Type":"image/webp","X-Content-Type-Options":"nosniff","Cache-Control":"public,max-age=31536000,immutable"}});
}
