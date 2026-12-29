import {readJson} from "@/lib/request-body";
import {z} from "zod";
import {db,json,invalid,error,getStore} from "@/lib/backend";
import {delivery,governorates,hasRegions,visibleCategories,mobile,phone,digits,type Order,type Line} from "@/lib/catalog";
import {variantItem} from "@/lib/products";
import {withCustomer,pendingPayment,paymentResponse} from "@/lib/customer-session";
import {startPayment} from "@/lib/paymob";
export const dynamic="force-dynamic";
const input=z.object({
 accountId:z.string().uuid().optional(),
 id:z.string().uuid(),revision:z.number().int().nonnegative(),
 customer:z.object({
  name:z.string().trim().min(2).max(90),phone:z.string().transform(phone).refine(n=>mobile.test(n)),
  address:z.string().trim().min(6).max(300),city:z.string().trim().min(2).max(60),region:z.enum(governorates).optional(),
  note:z.string().trim().max(300),email:z.string().trim().max(150)
 }),
 method:z.enum(["cod","instapay","cash","card"]),reference:z.string().trim().transform(digits).pipe(z.string().max(75)),
 total:z.number().int().positive().max(1000000),
 items:z.array(z.object({id:z.string().regex(/^[\w-]{2,50}(?:~[a-f0-9-]{36})?$/),count:z.number().int().min(1).max(20),price:z.number().int().positive()})).min(1).max(60)
});
export const GET=withCustomer("tracking",async(req,session)=>{
 if(!session)return error("يرجى تسجيل الدخول لمتابعة طلباتك ومشاهدة الطلبات السابقة",401);
 const id=new URL(req.url).searchParams.get("id");
 if(!id||!z.string().uuid().safeParse(id).success)return invalid();
 const order=await db.customerStatus(session.customer.id,id);
 if(!order)return error("الطلب غير موجود.",404);
 const {items,...summary}=order;
 if(order.method==="card"&&order.payment==="paid"&&pendingPayment(req,session.sid,order.id)){
  return paymentResponse(json({...summary,paidCart:items.map(({id,count})=>({id,count}))}));
 }
 return json(summary);
});

export const POST=withCustomer("checkout",async(req,session)=>{
 if(!session)return error("سجّلي الدخول لإتمام الطلب. سلتكِ محفوظة.",401);
 const account=session.customer;
 const body=await readJson(req,35000);
 if(body instanceof Response)return body;
 const result=input.safeParse(body.data);
 if(!result.success)return error("راجعي الاسم ورقم الموبايل المصري والعنوان والكميات.");
 // The client ID only detects tab/account switches. Ownership always comes from Auth.
 if(account.id!==result.data.accountId)
  return error("تغيّر الحساب. حدّثي الصفحة وراجعي بيانات التوصيل قبل إتمام الطلب.",409);
 const {id,customer,method,items,total,reference,revision}=result.data;
 const snapshot=db.readSettings();
 const [store,current]=await Promise.all([getStore(snapshot,true),snapshot]);
 const {settings}=store;
 if(settings.ordersOpen===false)return error("استقبال الطلبات الجديدة متوقف مؤقتًا. حاولي لاحقًا.",409);
 const changed=()=>error("تغيّر السعر أو التوافر. حدّثي الصفحة وراجعي السلة.",409);
 if(revision!==store.revision||new Set(items.map(p=>p.id)).size!==items.length)return changed();
 if(hasRegions(settings)&&!customer.region)return error("اختاري محافظة التوصيل.");
 if(customer.region&&settings.disabledRegions?.includes(customer.region))return error("التوصيل غير متاح لهذه المحافظة حاليًا.",409);
 const categories=new Set(visibleCategories(store.categories).map(c=>c.id));
 const lines:Line[]=[];
 const totals=new Map<string,number>();
 for(const l of items){
  const [base,option]=l.id.split("~");
  const p=store.products.find(x=>x.id===base&&x.shown);
  if(!p||!categories.has(p.category))return changed();
  const variants=p.details?.variants??[];
  const v=variants.find(v=>v.id===option);
  if((variants.length||option)&&!v)return changed();
  const item=v?variantItem(p,v):p;
  if(item.price!==l.price)return changed();
  const count=(totals.get(base)??0)+l.count;
  totals.set(base,count);
  const limit=current.data.inventory?.[base];
  if(!p.details?.backorder&&((limit!=null&&count>limit)||(v?.quantity!=null&&l.count>v.quantity)))return changed();
  lines.push({id:item.id,count:l.count,price:item.price,name:item.name,photo:p.photo});
 }
 const subtotal=lines.reduce((s,p)=>s+p.price*p.count,0);
 const {shipping,fee}=delivery(settings,method,customer.region??"",subtotal);
 if(total!==subtotal+shipping+fee)return changed();
 const manual=method==="instapay"||method==="cash";
 if(manual && (!settings[method]||!/^[-a-zA-Z0-9_/.]{4,75}$/.test(reference)))return error("أدخلي رقم العملية الموجود في إيصال التحويل.");
 if(method==="card"&&(!store.cardReady||!settings.cards||!z.string().email().safeParse(customer.email).success))return error("راجعي البريد الإلكتروني وتوافر خدمة الدفع بالبطاقة.");
 const order:Order&{customer_id:string}={customer_id:account.id,id,created:Date.now(),customer,items:lines,shipping,cod_fee:fee,total,method,reference:manual?reference:"",payment:manual?"review":"pending",status:"new"};
 if(method==="card"){
  if(await db.status(id))return error("سُجّل طلب بهذا الرقم من قبل. راجعي حالة الطلب.",409);
  try{
   const {gateway,url}=await startPayment(order);
   const saved=await db.insert({...order,gateway_order:gateway});
   return paymentResponse(json({...saved,url}),session.sid,saved.id);
  }catch{return error("تعذّر بدء الدفع بالبطاقة. حاولي لاحقًا أو اختاري الدفع عند الاستلام.",502)}
 }
 return json(await db.insert(order));
});
