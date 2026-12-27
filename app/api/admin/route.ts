import {readJson} from "@/lib/request-body";
import {withDatabase} from "@/lib/backend";
import {z} from "zod";
import {getStore,json,owner,loginMode,error,safe,invalid,db,configured} from "@/lib/backend";
import {mobile,phone,states} from "@/lib/catalog";
export const dynamic="force-dynamic";
const denied=()=>json({error:"لوحة الإدارة متاحة لصاحب المتجر فقط.",loginMode},403);
const mobileOrBlank=z.string().transform(phone).refine(v=>v===""||mobile.test(v));
const settings=z.object({
 name:z.string().trim().min(1).max(36),whatsapp:mobileOrBlank,cash:mobileOrBlank,
 instapay:z.string().trim().max(85).refine(v=>v===""||/^[a-z0-9._-]+@instapay$/i.test(v)||mobile.test(v)),shipping:z.number().int().min(0).max(5000),cards:z.boolean()
});
const product=z.object({
 id:z.string().regex(/^[\w-]{2,50}$/), name:z.string().trim().min(2).max(80),description:z.string().trim().max(800),
 category:z.number().int().min(0).max(5),price:z.number().int().min(1).max(500000), old:z.number().int().min(0).max(999999),
 photo:z.string().regex(/^\/(?:images\/(?:chic|gold)-[0-8]\.webp|api\/image\/[\da-f-]{36})$/),shown:z.boolean(),recent:z.boolean()
}).refine(v=>!v.old||v.old>v.price);
const action=z.discriminatedUnion("type",[
 z.object({type:z.literal("settings"),value:settings,revision:z.number().int().positive()}),
 z.object({type:z.literal("product"),value:product,create:z.boolean()}),
 z.object({type:z.literal("order"),id:z.string().uuid(),status:z.nativeEnum({new:"new",confirmed:"confirmed",sent:"sent",delivered:"delivered",cancelled:"cancelled"} as const),paid:z.boolean()})
]);
async function handleGET(req:Request){
 if(!await owner(req))return denied();
 const offset=Number(new URL(req.url).searchParams.get("offset"))||0;
 if(!Number.isSafeInteger(offset)||offset<0)return invalid();
 const [store,orders]=await Promise.all([getStore(),db.orders(offset)]);
 return json({store,orders,loginMode});
}
async function handlePOST(req:Request){
 if(!safe(req)||!await owner(req))return denied();
 const body=await readJson(req,16384);
 if(body instanceof Response)return body;
 const parsed=action.safeParse(body.data);
 if(!parsed.success)return error("راجعي الحقول والأسعار وأرقام الموبايل وعنوان إنستا باي.");
 const a=parsed.data;
 if(a.type==="settings"){
  if(a.value.cards&&!configured())return error("يجب إعداد مفاتيح Paymob وعنوان المتجر العام أولًا.");
  const row=await db.settings(a.value,a.revision);
  if(!row)return error("تم تعديل الإعدادات من نافذة أخرى. أعيدي تحميل الصفحة.",409);
  return json(row);
 }
 if(a.type==="product"){
  const row=await db.product(a.value,a.create);
  return row?json(row):invalid();
 }
 const order=await db.status(a.id);
 if(!order||!(a.status in states))return invalid();
 const payment=a.paid && order.method!=="card"?"paid":order.payment;
 if(order.method!=="cod" && payment!=="paid" && !["new","cancelled"].includes(a.status))return error("راجعي وصول المبلغ أولًا قبل تأكيد الطلب.");
 const row=await db.update(a.id,a.status,order.payment,a.paid && order.method!=="card");
 return row?json(row):error("تغيّرت حالة الدفع. حدّثي القائمة.",409);
}

export const GET=withDatabase(handleGET);

export const POST=withDatabase(handlePOST);
