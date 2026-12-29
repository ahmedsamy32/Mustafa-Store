import {z} from "zod";
import {db,json,error,safe,withDatabase} from "@/lib/backend";
import {phone,mobile} from "@/lib/catalog";
import {customerFor,matches,passwordHash,paymentResponse,sessionResponse,signIn,signOut} from "@/lib/customer-session";
import {readJson} from "@/lib/request-body";
import {throttle} from "@/lib/request-limits";

export const dynamic="force-dynamic";

const number=z.string().trim().max(24).transform(phone).refine(n=>mobile.test(n));
const password=z.string().min(8).max(128);
const input=z.discriminatedUnion("action",[
 z.object({action:z.literal("logout")}).strict(),
 z.object({action:z.literal("login"),phone:number,password}).strict(),
 z.object({action:z.literal("register"),name:z.string().trim().max(90).default(""),phone:number,password,confirmation:password}).strict()
]);

export const GET=withDatabase(async req=>{
 const profile=await customerFor(req);
 if(!profile)return json({customer:null});
 const {id,name,phone}=profile;
 const orders=new URL(req.url).searchParams.get("orders")==="1"?await db.customerOrders(id):undefined;
 const remaining=profile.expiresAt?Math.max(0,Date.parse(profile.expiresAt)-Date.now()):undefined;
 return json({customer:{name,phone},orders,remaining:orders?undefined:remaining});
});

export const POST=withDatabase(async req=>{
 if(!safe(req))return error("طلب غير مسموح.",403);
 const body=await readJson(req,4096);
 if(body instanceof Response)return body;
 const result=input.safeParse(body.data);
 if(!result.success)return error("راجعي رقم الموبايل المصري وكلمة المرور من 8 إلى 128 حرفًا.");
 const data=result.data;
 if(data.action==="logout"){
  await signOut(req);
  return paymentResponse(sessionResponse(json({customer:null})));
 }
 const limited=throttle(req,data.action==="register"?"customerRegister":"customerLogin");
 if(limited)return limited;
 if(data.action==="register"){
  if(data.password!==data.confirmation)return error("كلمتا المرور غير متطابقتين.");
  if(!data.password.trim())return error("اختاري كلمة مرور لا تتكون من مسافات فقط.");
  const {customer,token}=await signIn({name:data.name,phone:data.phone,password_hash:await passwordHash(data.password)});
  return sessionResponse(json({customer},201),token);
 }
 const row=await db.customerLogin(data.phone);
 if(!await matches(data.password,row?.password_hash)||!row)return error("رقم الموبايل أو كلمة المرور غير صحيحة.",401);
 const {customer,token}=await signIn({id:row.id});
 return sessionResponse(json({customer}),token);
});
