import {env} from "cloudflare:workers";
import {json,owner,error,safe} from "@/lib/backend";
export async function POST(req:Request){
 if(!safe(req,"image/webp")||!await owner(req))return error("غير مصرح برفع الصور.",403);
 if(Number(req.headers.get("content-length"))>3000000)return error("الصورة كبيرة جدًا.",413);
 const data=await req.arrayBuffer();
 const head=new TextDecoder().decode(data.slice(0,12));
 if(data.byteLength>3000000||head.slice(0,4)!=="RIFF"||head.slice(8,12)!=="WEBP")return error("تعذّر قراءة الصورة.");
 if(!env.BUCKET)return error("تخزين الصور غير مهيأ على الخادم.",503);
 const key=crypto.randomUUID();
 await env.BUCKET.put(key,data,{httpMetadata:{contentType:"image/webp"}});
 return json({photo:"/api/image/"+key});
}
