import {z} from "zod";
import {db,json,error,invalid} from "@/lib/backend";
import {withCustomer} from "@/lib/customer-session";
import {readJson} from "@/lib/request-guards";

export const dynamic="force-dynamic";
const input=z.object({
 productId:z.string().regex(/^[\w-]{2,50}$/),
 saved:z.boolean(),
 accountId:z.string().uuid()
}).strict();
const login=()=>error("يرجى تسجيل الدخول لحفظ المنتجات المفضلة والوصول إليها في أي وقت",401);

export const GET=withCustomer("wishlist",async(_req,session)=>{
 if(!session)return login();
 const {id}=session.customer;
 return json({ids:await db.wishlist(id),accountId:id});
});

export const POST=withCustomer("wishlist",async(req,session)=>{
 if(!session)return login();
 const {customer}=session;
 const body=await readJson(req,1024);
 if(body instanceof Response)return body;
 const result=input.safeParse(body.data);
 if(!result.success)return invalid();
 const {productId,saved,accountId}=result.data;
 if(accountId!==customer.id)return error("تغيّر الحساب. يرجى تحديث الصفحة ثم إعادة المحاولة.",409);
 if(saved){
  const {products}=await db.store();
  if(!products.some(p=>p.id===productId&&p.shown))return error("المنتج غير متاح حاليًا.",404);
 }
 await db.setFavorite(customer.id,productId,saved);
 return json({productId,saved});
});
