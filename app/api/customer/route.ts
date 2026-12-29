import {z} from "zod";
import {db,json,error,safe,withDatabase} from "@/lib/backend";
import {cleanMobile,mobile} from "@/lib/catalog";
import {authenticate,changePassword,signOut,withCustomer} from "@/lib/customer-session";
import {readJson} from "@/lib/request-body";
import {throttle} from "@/lib/request-limits";

export const dynamic="force-dynamic";

const number=z.string().trim().max(40).transform(cleanMobile).refine(n=>mobile.test(n));
const password=z.string().min(8).max(128);
const input=z.discriminatedUnion("action",[
 z.object({action:z.literal("logout")}).strict(),
 z.object({action:z.literal("password"),accountId:z.string().uuid(),currentPassword:password,
  newPassword:password,confirmation:password}).strict(),
 z.object({action:z.literal("login"),phone:number,password}).strict(),
 z.object({action:z.literal("register"),name:z.string().trim().max(90).default(""),phone:number,password,confirmation:password}).strict()
]);

export const GET=withCustomer(null,async(req,session)=>{
 if(!session)return json({customer:null});
 const {customer,remaining}=session;
 const orders=new URL(req.url).searchParams.get("orders")==="1"?await db.customerOrders(customer.id):undefined;
 return json({customer,orders,remaining});
});

export const POST=withDatabase(async req=>{
 if(!safe(req))return error("طلب غير مسموح.",403);
 const body=await readJson(req,4096);
 if(body instanceof Response)return body;
 const result=input.safeParse(body.data);
 if(!result.success){
  if(body.data&&typeof body.data==="object"&&"action" in body.data&&body.data.action==="password")
   return error("راجعي كلمة المرور الحالية والجديدة والتأكيد. طول كلمة المرور من 8 إلى 128 حرفًا.");
  return error("راجعي رقم الموبايل المصري وكلمة المرور من 8 إلى 128 حرفًا.");
 }
 const data=result.data;
 if(data.action==="logout")return signOut(req);
 if(data.action==="password")return throttle(req,"customerPassword")??changePassword(req,data);
 const limited=throttle(req,data.action==="register"?"customerRegister":"customerLogin");
 if(limited)return limited;
 if(data.action==="register"){
  if(data.password!==data.confirmation)return error("كلمتا المرور غير متطابقتين.");
  if(!data.password.trim())return error("اختاري كلمة مرور لا تتكون من مسافات فقط.");
 }
 return authenticate(data);
});
