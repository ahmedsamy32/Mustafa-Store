import {z} from "zod";
import {ownerProfile,updateAccount} from "@/lib/admin-auth";
import {error,json,safe} from "@/lib/backend";
import {readJson} from "@/lib/request-body";
import {throttle} from "@/lib/request-limits";

export const dynamic="force-dynamic";
const currentPassword=z.string().min(1).max(1024);
const changes=z.discriminatedUnion("action",[
 z.object({action:z.literal("email"),currentPassword,email:z.string().trim().email().max(254)}).strict(),
 z.object({action:z.literal("password"),currentPassword,password:z.string().min(8).max(128),
  confirmation:z.string().max(128)}).strict()
]);

export async function GET(req:Request){
 try{
  const account=await ownerProfile(req);
  return account?json(account):error("سجّل الدخول بحساب المالك.",403);
 }catch{return error("تعذّر تحميل حساب المالك.",503)}
}
export async function POST(req:Request){
 if(!safe(req))return error("طلب غير مسموح.",403);
 const limited=throttle(req,"account");
 if(limited)return limited;
 const input=await readJson(req,8192);
 if(input instanceof Response)return input;
 const result=changes.safeParse(input.data);
 if(!result.success)return error("أدخل كلمة المرور الحالية وتحقّق من الحقول الجديدة.");
 const fields=result.data;
 if(fields.action==="password"){
  if(fields.password!==fields.confirmation)return error("تأكيد كلمة المرور غير مطابق.");
  if(!fields.password.trim()||fields.password===fields.currentPassword)return error("اختر كلمة مرور جديدة مختلفة عن الحالية.");
 }
 try{
  const saved=await updateAccount(req,fields);
  if(!saved.ok)return error(saved.error,saved.status);
  const response=json({email:saved.email,pendingEmail:saved.pendingEmail});
  response.headers.set("Set-Cookie",saved.cookie);
  return response;
 }catch{return error("تعذّر تأكيد التحديث من خدمة تسجيل الدخول. تحقّق من حسابك قبل إعادة المحاولة.",503)}
}
