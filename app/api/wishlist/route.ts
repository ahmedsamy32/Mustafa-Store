import {z} from "zod";
import {db,error,invalid,json,safe,withDatabase} from "@/lib/backend";
import {mobile} from "@/lib/catalog";
import {customerFor} from "@/lib/customer-session";
import {readJson} from "@/lib/request-body";
import {throttle} from "@/lib/request-limits";

export const dynamic="force-dynamic";
const input=z.object({
 productId:z.string().regex(/^[\w-]{2,50}$/),
 saved:z.boolean(),
 accountPhone:z.string().regex(mobile)
}).strict();
const login=()=>error("سجّل الدخول لحفظ منتجاتك المفضلة والوصول إليها في أي وقت",401);

export const GET=withDatabase(async req=>{
 const limited=throttle(req,"wishlist");
 if(limited)return limited;
 const customer=await customerFor(req);
 if(!customer?.id)return login();
 return json({ids:await db.wishlist(customer.id),accountPhone:customer.phone});
});

export const POST=withDatabase(async req=>{
 if(!safe(req))return error("طلب غير مسموح.",403);
 const limited=throttle(req,"wishlist");
 if(limited)return limited;
 const customer=await customerFor(req);
 if(!customer?.id)return login();
 const body=await readJson(req,1024);
 if(body instanceof Response)return body;
 const result=input.safeParse(body.data);
 if(!result.success)return invalid();
 const {productId,saved,accountPhone}=result.data;
 if(accountPhone!==customer.phone)return error("تغيّر الحساب. حدّثي الصفحة ثم حاولي مرة أخرى.",409);
 if(saved){
  const {products}=await db.store();
  if(!products.some(p=>p.id===productId&&p.shown))return error("المنتج غير متاح حاليًا.",404);
 }
 await db.setFavorite(customer.id,productId,saved);
 return json({productId,saved});
});
