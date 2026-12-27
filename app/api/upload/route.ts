import {throttle} from "@/lib/request-limits";
import {readBytes} from "@/lib/request-body";
import {env} from "cloudflare:workers";
import {json,owner,error,safe} from "@/lib/backend";
export async function POST(req:Request){
 if(!safe(req,"image/webp")||!await owner(req))return error("غير مصرح برفع الصور.",403);
 const limited=throttle(req,"upload");
 if(limited)return limited;
 const data=await readBytes(req,3000000);
 if(data instanceof Response)return data;
 const head=new TextDecoder().decode(data.slice(0,12));
 if(data.byteLength<20||head.slice(0,4)!=="RIFF"||head.slice(8,12)!=="WEBP"||new DataView(data).getUint32(4,true)!==data.byteLength-8)return error("تعذّر قراءة الصورة.");
 if(!env.BUCKET)return error("تخزين الصور غير مهيأ على الخادم.",503);
 const key=crypto.randomUUID();
 await env.BUCKET.put(key,data,{httpMetadata:{contentType:"image/webp"}});
 return json({photo:"/api/image/"+key});
}
