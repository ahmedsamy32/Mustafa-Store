import {z} from "zod";
import {error,json,safe} from "@/lib/backend";
import {signIn,signOut} from "@/lib/admin-auth";

const input=z.object({email:z.string().trim().email().max(254),password:z.string().min(1).max(1024)});

export async function POST(req:Request){
 if(!safe(req)||!req.headers.get("origin"))return error("طلب غير مسموح.",403);
 if(Number(req.headers.get("content-length"))>4096)return error("حجم الطلب كبير.",413);
 const body=await req.json().catch(()=>null);
 const response=json({ok:true});
 if(body && typeof body==="object" && "action" in body && body.action==="logout"){
  response.headers.set("Set-Cookie",await signOut(req));
  return response;
 }
 const credentials=input.safeParse(body);
 if(!credentials.success)return error("أدخل البريد الإلكتروني وكلمة المرور.");
 try{
  const result=await signIn(credentials.data);
  if(result.status===429)return error("محاولات كثيرة. انتظر قليلًا قبل المحاولة مرة أخرى.",429);
  if(result.status===401)return error("تعذّر تسجيل الدخول. راجع بيانات حساب المالك.",401);
  if(!result.cookie)return error("تسجيل الدخول غير متاح حاليًا. حاول لاحقًا.",503);
  response.headers.set("Set-Cookie",result.cookie);
  return response;
 }catch{return error("تعذّر الاتصال بخدمة تسجيل الدخول. حاول مرة أخرى.",503)}
}
