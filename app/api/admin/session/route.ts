import {readJson,throttle} from "@/lib/request-guards";
import {z} from "zod";
import {error,json,safe} from "@/lib/backend";
import {signIn,signOut} from "@/lib/admin-auth";

const input=z.object({email:z.string().trim().email().max(254),password:z.string().min(1).max(1024)});

export async function POST(req:Request){
 if(!safe(req))return error("طلب غير مسموح.",403);
 const payload=await readJson(req,4096);
 if(payload instanceof Response)return payload;
 const body=payload.data;
 const response=json({ok:true});
 if(body && typeof body==="object" && "action" in body && body.action==="logout"){
  response.headers.set("Set-Cookie",await signOut(req));
  return response;
 }
 const limited=throttle(req,"login");
 if(limited)return limited;
 const credentials=input.safeParse(body);
 if(!credentials.success)return error("البريد الإلكتروني وكلمة المرور مطلوبان.");
 try{
  const result=await signIn(credentials.data);
  if(result.status===429){
   const limited=error("محاولات كثيرة. يرجى الانتظار قليلًا قبل إعادة المحاولة.",429);
   limited.headers.set("Retry-After","60");
   return limited;
  }
  if(result.status===401){
   console.warn("Admin sign-in rejected");
   return error("تعذّر تسجيل الدخول. يرجى مراجعة بيانات حساب المالك.",401);
  }
  if(!result.cookie)return error("تسجيل الدخول غير متاح حاليًا. يرجى المحاولة لاحقًا.",503);
  console.info("Admin sign-in accepted");
  response.headers.set("Set-Cookie",result.cookie);
  return response;
 }catch{return error("تعذّر الاتصال بخدمة تسجيل الدخول. يرجى إعادة المحاولة.",503)}
}
