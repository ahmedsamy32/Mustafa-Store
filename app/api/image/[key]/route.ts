import {env} from "cloudflare:workers";
export async function GET(req:Request){
 const key=new URL(req.url).pathname.split("/").pop()||"";
 if(!/^[0-9a-f-]{36}$/.test(key))return new Response(null,{status:404});
 if(!env.BUCKET)return new Response(null,{status:503});
 const image=await env.BUCKET.get(key);
 if(!image)return new Response(null,{status:404});
 return new Response(image.body,{headers:{"Content-Type":"image/webp","X-Content-Type-Options":"nosniff","Cache-Control":"public,max-age=31536000,immutable"}});
}
