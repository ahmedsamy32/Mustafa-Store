import {saveProduct,productAction,productProblem} from "@/lib/product-validation";
import {heroSlidesSchema,regionName,storePreferences} from "@/lib/supabase";
import {productMetadata,slugify,variantSum} from "@/lib/products";
import {readJson} from "@/lib/request-guards";
import {withDatabase} from "@/lib/backend";
import {z} from "zod";
import {getStore,json,owner,loginMode,error,safe,invalid,db,configured} from "@/lib/backend";
import {categoryImageAllowed,mobile,phone,states,normalize} from "@/lib/catalog";
export const dynamic="force-dynamic";
const denied=()=>json({error:"لوحة الإدارة متاحة لحساب المالك فقط.",loginMode},403);
const mobileOrBlank=z.string().transform(phone).refine(v=>v===""||mobile.test(v));
const settings=z.object({
 ...storePreferences,
 heroSlides:heroSlidesSchema.optional(),
 name:z.string().trim().min(1).max(36),whatsapp:mobileOrBlank,cash:mobileOrBlank,
 instapay:z.string().trim().max(85).refine(v=>v===""||/^[a-z0-9._-]+@instapay$/i.test(v)||mobile.test(v)),shipping:z.number().int().min(0).max(5000),cards:z.boolean(),
 shippingRates:z.record(regionName,z.number().int().min(0).max(5000)).optional(),
 codFee:z.number().int().min(0).max(5000).optional(),whatsappTemplate:z.string().trim().max(600).optional()
});
const categoryId=z.number().int().nonnegative().max(2147483647);
const categoryName=z.string().trim().min(1).max(48).transform(v=>v.normalize("NFC").replace(/\s+/g," "))
 .refine(v=>/[\p{L}\p{N}]/u.test(v)&&!/[\p{Cc}\p{Cf}]/u.test(v));
const product=z.object({
 id:z.string().regex(/^[\w-]{2,50}$/), name:z.string().trim().min(2).max(80),description:z.string().trim().max(800),
 category:categoryId,price:z.number().int().min(1).max(500000), old:z.number().int().min(0).max(999999),
 photo:z.string().regex(/^\/(?:images\/(?:chic|gold)-[0-8]\.webp|api\/image\/[\da-f-]{36})$/),shown:z.boolean(),recent:z.boolean()
}).refine(v=>!v.old||v.old>v.price);
const action=z.discriminatedUnion("type",[
 saveProduct,productAction,
 z.object({type:z.literal("settings"),value:settings,revision:z.number().int().positive()}),
 z.object({type:z.literal("category"),id:categoryId.optional(),name:categoryName,
  slug:z.string().trim().max(96).optional(),parent:categoryId.nullable().optional(),
  image:z.string().trim().max(2048).refine(value=>!value||categoryImageAllowed(value)).optional(),
  description:z.string().trim().max(350).optional(),featured:z.boolean().optional(),
  active:z.boolean().optional(),sort:z.number().int().min(0).max(999999).optional(),revision:z.number().int().positive()}),
 z.object({type:z.literal("moveCategory"),id:categoryId,target:categoryId,revision:z.number().int().positive()}),
 z.object({type:z.literal("deleteCategory"),id:categoryId,revision:z.number().int().positive()}),
 z.object({type:z.literal("product"),value:product,create:z.boolean()}),
 z.object({type:z.literal("inventory"),revision:z.number().int().positive(),
  changes:z.array(z.object({id:z.string().min(1).max(50),quantity:z.number().int().min(0).max(9999999).nullable()})).min(1).max(150)}),
 z.object({type:z.literal("order"),id:z.string().uuid(),status:z.nativeEnum({new:"new",confirmed:"confirmed",sent:"sent",delivered:"delivered",cancelled:"cancelled"} as const),paid:z.boolean()})
]);
async function handleGET(req:Request){
 if(!await owner(req))return denied();
 const offset=Number(new URL(req.url).searchParams.get("offset"))||0;
 if(!Number.isSafeInteger(offset)||offset<0)return invalid();
 if(new URL(req.url).searchParams.get("ordersOnly")==="1")return json({orders:await db.orders(offset)});
 const settingsRead=db.readSettings();
 const [store,orders,current]=await Promise.all([getStore(settingsRead,true),db.orders(offset),settingsRead]);
 return json({store:{...store,revision:current.revision},orders,inventory:current.data.inventory??{},loginMode});
}
async function handlePOST(req:Request){
 if(!safe(req)||!await owner(req))return denied();
 const body=await readJson(req,98304);
 if(body instanceof Response)return body;
 const parsed=action.safeParse(body.data);
 if(!parsed.success&&body.data&&typeof body.data==="object"&&"type" in body.data&&body.data.type==="settings")
  return error("يرجى مراجعة الإعدادات وأرقام التواصل وروابط الصور والأزرار وأسعار الشحن.");
 if(!parsed.success&&parsed.error.issues.some(issue=>issue.path[0]==="value"))return error("يرجى مراجعة بيانات المنتج والأسعار والرابط والصور والخيارات.");
 if(!parsed.success&&parsed.error.issues.some(issue=>issue.path[0]==="name"))return error("يلزم اسم قسم واضح من ١ إلى ٤٨ حرفًا.");
 if(!parsed.success)return error("يرجى مراجعة الحقول والأسعار وأرقام الموبايل وعنوان إنستا باي.");
 const a=parsed.data;
 if(a.type==="saveProduct"||a.type==="productAction"){
  const current=await db.readSettings();
  const conflict=()=>error("تغيّرت بيانات المتجر. يرجى تحديث الصفحة ثم إعادة المحاولة.",409);
  if(current.revision!==a.revision)return conflict();
  // The catalog RPC locks this same revision before writing. Reserve archived codes too.
  const products=await db.allProducts(),categories=current.publicData.categories;
  const ids=new Set(products.filter(p=>!p.details?.archived).map(p=>p.id));
  if(a.type==="saveProduct"){
   const p=a.value;
   if(!categories.some(c=>c.id===p.category))return error("يرجى اختيار قسم موجود.");
   if(a.create?products.some(item=>item.id===p.id):!ids.has(p.id))return conflict();
   const issue=productProblem(p,products);
   if(issue)return error(issue);
   const quantity=variantSum(p.details.variants??[])??a.quantity;
   const product={...p,details:{...p.details,...productMetadata(p,current.publicData.settings.name)}};
   if(!await db.writeCatalog(a.revision,a.create?"create":"edit",{product,quantity}))return conflict();
  }else{
   if(!a.ids.every(id=>ids.has(id))||new Set(a.ids).size!==a.ids.length)return conflict();
   if(!await db.writeCatalog(a.revision,a.operation,{ids:a.ids}))return conflict();
  }
  const read=db.readSettings();
  const [saved,store]=await Promise.all([read,getStore(read,true)]);
  return json({store:{...store,revision:saved.revision},inventory:saved.data.inventory??{}});
 }
 if(a.type==="settings"||a.type==="category"||a.type==="moveCategory"||a.type==="deleteCategory"||a.type==="inventory"){
  const current=await db.readSettings();
  const conflict=()=>error("تغيّرت الأقسام أو الإعدادات من نافذة أخرى. يرجى تحديث الصفحة وإعادة المحاولة.",409);
  if(a.revision!==current.revision)return conflict();
  if(a.type==="inventory"){
   const {products}=await db.store(Promise.resolve(current),true);
   const ids=new Set(products.map(p=>p.id));
   const inventory=new Map(Object.entries(current.data.inventory??{}));
   for(const {id,quantity} of a.changes){
    if(!ids.has(id))return error("أحد المنتجات غير موجود. يرجى تحديث البيانات وإعادة المحاولة.",409);
    if(variantSum(products.find(p=>p.id===id)?.details?.variants??[])!==undefined)return error("تعديل كمية المتغيرات متاح في نموذج المنتج.");
    if(quantity===null)inventory.delete(id);
    else inventory.set(id,quantity);
   }
   const value=Object.fromEntries(inventory);
   const saved=await db.saveSettings(current,{inventory:value});
   return saved?json({inventory:value,revision:saved.revision}):conflict();
  }
  if(a.type==="settings"){
   if(a.value.cards&&!configured())return error("يجب إعداد مفاتيح Paymob وعنوان المتجر العام أولًا.");
   const merged={...current.publicData.settings,...a.value};
   const regions=new Set(merged.shippingRegions??[]);
   if([...(merged.disabledRegions??[]),...Object.keys(merged.shippingRates??{})].some(name=>!regions.has(name)))
    return error("يرجى مراجعة قائمة المحافظات وأسعار التوصيل ثم إعادة المحاولة.");
   const saved=await db.saveSettings(current,a.value);
   return saved?json(saved):conflict();
  }
  let {categories}=current.publicData;
  let {nextCategoryId}=current;
  if(a.id!==undefined&&!categories.some(c=>c.id===a.id))return error("القسم غير موجود.",404);
  if(a.type==="moveCategory"){
   const from=categories.findIndex(c=>c.id===a.id),to=categories.findIndex(c=>c.id===a.target);
   if(to<0||from===to)return error("يرجى اختيار قسم آخر لتغيير الترتيب.");
   // Swap the two visible slots in one revision, even under a search filter.
   const slots=categories.map(c=>c.sort??c.id);
   const ordered=categories.slice();
   [ordered[from],ordered[to]]=[ordered[to],ordered[from]];
   const tied=new Set(slots).size!==slots.length;
   categories=ordered.map((c,i)=>({...c,sort:tied?i:slots[i]}));
  }else if(a.type==="deleteCategory"){
   if(categories.some(c=>c.parent===a.id))return error("يلزم نقل الأقسام الفرعية قبل حذف القسم الرئيسي.",409);
   if(await db.categoryInUse(a.id))return error("يلزم نقل كل منتجات القسم، بما فيها المخفية، إلى قسم آخر قبل الحذف.",409);
   categories=categories.filter(c=>c.id!==a.id);
  }else{
   if(categories.some(c=>c.id!==a.id&&normalize(c.name)===normalize(a.name)))return error("اسم القسم مستخدم بالفعل.",409);
   const old=categories.find(c=>c.id===a.id);
   if(!old&&nextCategoryId>=2147483647)return error("تعذّرت إضافة قسم جديد.");
   const id=old?.id??nextCategoryId++;
   const parent=a.parent===undefined?old?.parent:a.parent??undefined;
   const active=a.active??old?.active??true;
   const slug=a.slug===undefined?old?.slug??String(id):slugify(a.slug)||String(id);
   if((/^\d+$/.test(slug)&&slug!==String(id))||categories.some(c=>c.id!==id&&c.slug===slug))
    return error("رابط القسم محجوز. يرجى اختيار رابط آخر.",409);
   if(parent!=null){
    const root=categories.find(c=>c.id===parent);
    if(!root||root.parent!=null||parent===id||categories.some(c=>c.parent===id))return error("يرجى اختيار قسم رئيسي صالح.");
    if(active&&root.active===false)return error("يلزم إظهار القسم الرئيسي أولًا.");
   }
   const entry={id,name:a.name,parent,slug,active,sort:a.sort??old?.sort??id,
    image:a.image??old?.image,description:a.description??old?.description,featured:a.featured??old?.featured};
   categories=[...categories.filter(c=>c.id!==id),entry].map(c=>!active&&c.parent===id?{...c,active:false}:c);
  }
  const saved=await db.saveSettings(current,{categories,nextCategoryId});
  return saved?json(saved):conflict();
 }
 if(a.type==="product"){
  const {publicData}=await db.readSettings();
  if(!publicData.categories.some(c=>c.id===a.value.category))return error("القسم غير متاح. يرجى تحديث الصفحة واختيار قسم آخر.",409);
  const row=await db.product(a.value,a.create);
  return row?json(row):invalid();
 }
 const order=await db.status(a.id);
 if(!order||!(a.status in states))return invalid();
 const payment=a.paid && order.method!=="card"?"paid":order.payment;
 if(order.method!=="cod" && payment!=="paid" && !["new","cancelled"].includes(a.status))return error("يرجى التأكد من وصول المبلغ قبل تأكيد الطلب.");
 const row=await db.update(a.id,a.status,order.payment,a.paid && order.method!=="card");
 return row?json(row):error("تغيّرت حالة الدفع. يرجى تحديث القائمة.",409);
}

export const GET=withDatabase(handleGET);

export const POST=withDatabase(handlePOST);
