import {throttle} from "@/lib/request-limits";
import {readBytes} from "@/lib/request-body";
import {productImage} from "@/lib/product-image";
import {json,owner,error,safe} from "@/lib/backend";
export async function POST(req:Request){
 if(!safe(req,"image/webp")||!await owner(req))return error("غير مصرح برفع الصور.",403);
 const limited=throttle(req,"upload");
 if(limited)return limited;
 const data=await readBytes(req,3000000);
 if(data instanceof Response)return data;
 const head=new TextDecoder().decode(data.slice(0,12));
 if(data.byteLength<20||head.slice(0,4)!=="RIFF"||head.slice(8,12)!=="WEBP"||new DataView(data).getUint32(4,true)!==data.byteLength-8)return error("تعذّر قراءة الصورة.");
 const key=crypto.randomUUID();
 try{
  const result=await productImage(key,data);
  if(!result.ok)throw Error();
 }catch{return error("تعذّر حفظ الصورة في مساحة التخزين.",503)}
 return json({photo:"/api/image/"+key});
}
