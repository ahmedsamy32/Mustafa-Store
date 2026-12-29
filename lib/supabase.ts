import {z} from "zod";
import {heroImageAllowed,heroLinkAllowed} from "./hero.ts";
import {sellable,type Details} from "./products.ts";
import {storeIdentity,categoryImageAllowed,visibleCategories,validRegion,regionKey,regionLimit,networkKeys,validSocial} from "./catalog.ts";
import type {Category,CustomerOrder,CustomerProfile,Order,Product,Settings} from "./catalog";

type Config={SUPABASE_URL?:string;SUPABASE_SECRET_KEY?:string};
type Table="mustafa_wishlist"|"mustafa_customers"|"rpc/mustafa_write_catalog"|"mustafa_settings"|"mustafa_products"|"mustafa_orders";
type Query=Record<string,string>;
const productFields="id,name,category,price,old,photo,description,recent,shown,details";
const statusFields="id,order_number,method,status,payment,total";
const orderFields=statusFields+",created,customer,items,shipping,cod_fee,reference";
const heroSlide=z.object({
 image:z.string().trim().max(2048).refine(value=>!value||heroImageAllowed(value)),
 title:z.string().trim().min(1).max(100),
 subtitle:z.string().trim().max(200),
 cta:z.string().trim().max(60),
 href:z.string().trim().max(2048).refine(value=>!value||heroLinkAllowed(value))
}).strict().refine(value=>Boolean(value.cta)===Boolean(value.href));
export const heroSlidesSchema=z.array(heroSlide).max(12);
export const regionName=z.string().refine(validRegion);
const regionList=z.array(regionName).max(regionLimit)
 .refine(names=>new Set(names.map(regionKey)).size===names.length);
export const storePreferences={
 logo:z.string().regex(/^(?:\/api\/image\/[a-f0-9-]{36})?$/).optional(),
 social:z.record(z.enum(networkKeys),z.string().trim().max(500))
  .refine(links=>networkKeys.every(key=>validSocial(key,links[key]??""))).optional(),
 ordersOpen:z.boolean().optional(),
 freeShippingFrom:z.number().int().min(1).max(1000000).nullable().optional(),
 shippingRegions:regionList.optional(),
 disabledRegions:regionList.optional()
};
const settingsSchema=z.object({
 ...storePreferences,
 name:z.string(),shipping:z.number().int().nonnegative(),cash:z.string(),whatsapp:z.string(),
 instapay:z.string(),cards:z.boolean(),shippingRates:z.record(z.number().int().nonnegative()).optional(),
 codFee:z.number().int().nonnegative().optional()
});
const categoryId=z.number().int().nonnegative().max(2147483647);
const categoryList=z.array(z.object({id:categoryId,name:z.string().trim().min(1).max(48),
 slug:z.string().optional(),sort:z.number().int().optional(),parent:categoryId.optional(),active:z.boolean().optional(),
 image:z.string().optional(),description:z.string().optional(),featured:z.boolean().optional()}))
 .refine(items=>new Set(items.map(c=>c.id)).size===items.length);
const categoryRows=z.array(z.object({id:z.string(),legacy_id:categoryId,name:z.string(),slug:z.string(),
 parent_id:z.string().nullable(),sort_order:z.number().int(),is_active:z.boolean(),
 image_url:z.string().nullable(),description:z.string().nullable(),is_featured:z.boolean()}));
function linkedCategories(value:unknown){
 const rows=categoryRows.parse(value);
 const ids=new Map(rows.map(c=>[c.id,c.legacy_id]));
 return rows.map(c=>{
  const parent=c.parent_id===null?undefined:ids.get(c.parent_id);
  if(c.parent_id!==null&&parent===undefined)throw new DatabaseError(502,"INVALID_CATEGORY_PARENT");
  return {id:c.legacy_id,name:c.name,slug:c.slug,sort:c.sort_order,active:c.is_active,parent,
   image:c.image_url&&categoryImageAllowed(c.image_url)?c.image_url:undefined,
   description:c.description||undefined,featured:c.is_featured||undefined};
 });
}
const inventorySchema=z.record(z.number().int().nonnegative().max(9999999));
const settingsRow=z.object({
 hero_slides:heroSlidesSchema.catch([]),
 revision:z.number().int().positive(),
 data:settingsSchema.extend({whatsappTemplate:z.string().optional(),checkoutRevision:z.number().int().positive().optional(),inventory:inventorySchema.optional(),categories:categoryList.optional(),nextCategoryId:categoryId.optional()}).passthrough()
});
function unpack(record:unknown,entries:Category[]){
 const {data,revision,hero_slides:heroSlides}=settingsRow.parse(record);
 const categories=categoryList.parse(entries).sort((a,b)=>(a.sort??a.id)-(b.sort??b.id)||a.id-b.id);
 const nextCategoryId=categories.reduce((next,c)=>Math.max(next,c.id+1),data.nextCategoryId??0);
 const settings={...settingsSchema.parse(data),...storeIdentity(data),heroSlides,whatsappTemplate:data.whatsappTemplate};
 return {data,revision,nextCategoryId,publicData:{settings,categories,revision}};
}
const productRow=z.object({
 details:z.custom<Details>(v=>!!v&&typeof v==="object"&&!Array.isArray(v)).optional(),
 id:z.string(),name:z.string(),category:categoryId,price:z.number().int().positive(),
 old:z.number().int().nonnegative(),photo:z.string(),description:z.string(),recent:z.boolean(),shown:z.boolean()
});
type Status=Pick<Order,"id"|"method"|"status"|"payment"|"total">;
type CardRow=Pick<Order,"id"|"total"|"payment">&{gateway_txn:string|null};

export class DatabaseError extends Error {
 readonly code:string;
 constructor(status:number,code:string){
  super("Supabase request failed ("+status+" / "+code+")");
  this.code=code;
 }
}
function one<T>(rows:T[]):T|null{
 if(rows.length>1)throw new DatabaseError(502,"MULTIPLE_ROWS");
 return rows[0]??null;
}

// Server-side PostgREST access. Paths, projections and filters are chosen here only.
export function database(config:Config){
 async function rows<T>(table:Table,query:Query,method:"GET"|"POST"|"PATCH"|"DELETE"="GET",body?:unknown):Promise<T[]>{
  const key=config.SUPABASE_SECRET_KEY?.trim();
  const base=config.SUPABASE_URL?.trim();
  if(!key||!base)throw new DatabaseError(503,"MISSING_CONFIGURATION");
  if(key.startsWith("sb_publishable_"))throw new DatabaseError(503,"SERVER_KEY_REQUIRED");
  const url=new URL(base);
  if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash)
   throw new DatabaseError(503,"INVALID_URL");
  url.pathname="/rest/v1/"+table;
  url.search=new URLSearchParams(query).toString();
  const headers:Record<string,string>={apikey:key,Accept:"application/json"};
  if(key.startsWith("eyJ"))headers.Authorization="Bearer "+key;
  if(method!=="GET"){
   if(method!=="DELETE")headers["Content-Type"]="application/json";
   headers.Prefer="return=representation";
  }
  const response=await fetch(url.href,{method,headers,body:JSON.stringify(body),
   redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(12000)});
  // Workers supports manual redirects. Never forward credentials to a redirect target.
  if(response.status>=300&&response.status<400)throw new DatabaseError(response.status,"UNEXPECTED_REDIRECT");
  const data=await response.json().catch(()=>null);
  if(!response.ok){
   const code=z.object({code:z.string()}).safeParse(data);
   throw new DatabaseError(response.status,code.success?code.data.code:"HTTP");
  }
  if(!Array.isArray(data))throw new DatabaseError(502,"INVALID_RESPONSE");
  return data as T[];
 }

 async function allProducts(){
  const all:Product[]=[];
  // Continue until empty even if the project sets a lower response row cap.
  for(;;){
   const batch=await rows<Product>("mustafa_products",{select:productFields,order:"position.desc,id.desc",limit:"500",offset:String(all.length)});
   if(!batch.length)return all;
   all.push(...batch.map(p=>productRow.parse(p)));
  }
 }
 async function readSettings(){
  // Join on settings_id so the revision and the category tree share a snapshot.
  const row=one(await rows<{mustafa_categories:unknown}>("mustafa_settings",{id:"eq.1",
   select:"revision,data,hero_slides,mustafa_categories(id,legacy_id,name,slug,parent_id,sort_order,is_active,image_url,description,is_featured)"}));
  if(!row)throw new DatabaseError(502,"MISSING_SETTINGS");
  return unpack(row,linkedCategories(row.mustafa_categories));
 }
 async function store(currentSettings=readSettings(),admin=false){
  const [current,all]=await Promise.all([currentSettings,allProducts()]);
  const categories=admin?current.publicData.categories:visibleCategories(current.publicData.categories);
  const allowed=new Set(categories.map(c=>c.id));
  const items=all.filter(p=>!p.details?.archived&&(admin||allowed.has(p.category)));
  // Older orders have no snapshot. Keep archived photos available to the owner only.
  const photos=admin?{orderPhotos:Object.fromEntries(all.map(p=>[p.id,p.photo]))}:{};
  const settings=admin?current.publicData.settings:{...settingsSchema.parse(current.data),...storeIdentity(current.publicData.settings),heroSlides:current.publicData.settings.heroSlides};
  return {categories,settings,...photos,revision:current.data.checkoutRevision??current.revision,products:admin?items:items.map(p=>sellable(p,current.data.inventory?.[p.id],settings.name))};
 }
 async function saveSettings(current:ReturnType<typeof unpack>,changes:Settings|{categories:Category[];nextCategoryId:number}|{inventory:Record<string,number>}){
  const {revision,data}=current;
  // Keep presentation data in its own column. Other writers must leave it intact.
  const {heroSlides,...fields}={heroSlides:undefined,...changes};
  const next={...data,...fields};
  // A private stock count must not invalidate a customer's open checkout.
  if("inventory" in changes)next.checkoutRevision=data.checkoutRevision??revision;
  else delete next.checkoutRevision;
  const row=one(await rows("mustafa_settings",{id:"eq.1",revision:"eq."+revision,select:"revision,data,hero_slides"},
   "PATCH",{data:next,revision:revision+1,...(heroSlides===undefined?{}:{hero_slides:heroSlides})}));
  if(!row)return null;
  if("categories" in changes){
   // Read back the joined table after its AFTER UPDATE trigger completes.
   const confirmed=await readSettings();
   if(confirmed.revision!==revision+1)return null;
   const actual=new Map(confirmed.publicData.categories.map(c=>[c.id,c]));
   if(actual.size!==changes.categories.length||changes.categories.some(c=>{
    const saved=actual.get(c.id);
    return !saved||saved.name!==c.name||saved.slug!==c.slug||saved.sort!==c.sort||
     saved.parent!==c.parent||saved.active!==c.active||!!saved.featured!==!!c.featured||
     (saved.image??"")!==(c.image??"")||(saved.description??"")!==(c.description??"");
   }))throw new DatabaseError(502,"UNCONFIRMED_CATEGORY");
   return confirmed.publicData;
  }
  const saved=unpack(row,current.publicData.categories).publicData;
  if("shippingRegions" in changes&&changes.shippingRegions){
   const regions=saved.settings.shippingRegions;
   if(!regions||regions.length!==changes.shippingRegions.length||changes.shippingRegions.some((name,i)=>
    regions[i]!==name||saved.settings.shippingRates?.[name]!==next.shippingRates?.[name]||
    !!saved.settings.disabledRegions?.includes(name)!==!!next.disabledRegions?.includes(name)))
    throw new DatabaseError(502,"UNCONFIRMED_SHIPPING_REGIONS");
  }
  if(heroSlides!==undefined&&JSON.stringify(saved.settings.heroSlides)!==JSON.stringify(heroSlides))
   throw new DatabaseError(502,"UNCONFIRMED_SLIDES");
  return saved;
 }
 async function categoryInUse(id:number){
  // Include hidden products as well.
  return (await allProducts()).some(p=>!p.details?.archived&&p.category===id);
 }
 async function product(value:Product,create:boolean){
  const query:Query={select:productFields};
  if(!create)query.id="eq."+value.id;
  const row=one(await rows("mustafa_products",query,create?"POST":"PATCH",create?{...value,position:Date.now()}:value));
  return row?productRow.parse(row):null;
 }
 async function insert(order:Order&{gateway_order?:string;customer_id:string}){
  try{
   const saved=one(await rows<{id:string;order_number:string}>("mustafa_orders",{select:"id,order_number"},"POST",order));
   if(saved?.id!==order.id)throw new DatabaseError(502,"UNCONFIRMED_INSERT");
   return saved;
  }catch(err){
   if(!(err instanceof DatabaseError)||err.code!=="23505"||order.method==="card")throw err;
   // A retry is only successful for the very same checkout, never just the same total.
   const old=one(await rows<Order&{customer_id?:string|null}>("mustafa_orders",{id:"eq."+order.id,select:orderFields+",customer_id"}));
   if(!old||old.customer_id!==order.customer_id||old.total!==order.total||old.shipping!==order.shipping||old.method!==order.method||
    (old.cod_fee??0)!==(order.cod_fee??0)||old.reference!==order.reference||old.items.length!==order.items.length||
    !Object.entries(order.customer).every(([k,v])=>old.customer[k as keyof Order["customer"]]===v)||
    !order.items.every((p,i)=>p.id===old.items[i].id&&p.count===old.items[i].count&&p.price===old.items[i].price))
    throw err;
   return {id:old.id,order_number:old.order_number};
  }
 }
 async function update(id:string,status:Order["status"],previous:Order["payment"],markPaid:boolean){
  const query:Query={id:"eq."+id,payment:"eq."+previous,select:orderFields};
  if(markPaid)query.method="neq.card";
  return one(await rows<Order>("mustafa_orders",query,"PATCH",markPaid?{status,payment:"paid"}:{status}));
 }
 async function setPayment(gateway:string,transaction:string,payment:"paid"|"failed"|"reversed"){
  const query:Query={method:"eq.card",gateway_order:"eq."+gateway,select:"id"};
  if(payment==="reversed")query.gateway_txn="eq."+transaction;
  else query.payment=payment==="paid"?"in.(pending,failed)":"eq.pending";
  return one(await rows("mustafa_orders",query,"PATCH",payment==="paid"?{payment,gateway_txn:transaction}:{payment}));
 }
 async function writeCatalog(expected:number,operation:"create"|"edit"|"show"|"hide"|"archive",payload:object){
  const saved=one(await rows<{saved_revision:number}>("rpc/mustafa_write_catalog",{},"POST",{expected,operation,payload}));
  if(!saved)return false;
  if(saved.saved_revision!==expected+1)throw new DatabaseError(502,"UNCONFIRMED_PRODUCT");
  return true;
 }
 // Legacy password hashes are read only for the one-time migration at login.
 async function customerLogin(phone:string){
  return one(await rows<CustomerProfile&{password_hash:string|null}>("mustafa_customers",{
   phone:"eq."+phone,select:"id,name,phone,password_hash"
  }));
 }
 async function linkCustomer(profile:CustomerProfile,legacy:boolean){
  const select="id,name,phone,auth_user_id";
  const row=one(await rows<CustomerProfile&{auth_user_id:string}>("mustafa_customers",
   legacy?{select,id:"eq."+profile.id,phone:"eq."+profile.phone}:{select},
   legacy?"PATCH":"POST",legacy?{password_hash:null}:{...profile,password_hash:null}));
  if(row?.id!==profile.id||row.auth_user_id!==profile.id||row.phone!==profile.phone)
   throw new DatabaseError(502,"CUSTOMER_LINK_UNCONFIRMED");
 }
 async function wishlist(userId:string){
  const ids:string[]=[];
  for(;;){
   const batch=await rows<{product_id:string}>("mustafa_wishlist",{
    user_id:"eq."+userId,select:"product_id",order:"created_at.desc,id.desc",limit:"500",offset:String(ids.length)
   });
   if(!batch.length)return ids;
   ids.push(...batch.map(row=>row.product_id));
   if(batch.length<500)return ids;
  }
 }
 async function setFavorite(userId:string,productId:string,saved:boolean){
  const target={user_id:"eq."+userId,product_id:"eq."+productId,select:"product_id"};
  if(!saved){
   await rows("mustafa_wishlist",target,"DELETE");
   return;
  }
  type Favorite={product_id:string};
  let row:Favorite|null;
  try{
   row=one(await rows<Favorite>("mustafa_wishlist",{select:"product_id"},"POST",{user_id:userId,product_id:productId}));
  }catch(err){
   if(!(err instanceof DatabaseError)||err.code!=="23505")throw err;
   row=one(await rows<Favorite>("mustafa_wishlist",target));
  }
  if(row?.product_id!==productId)throw new DatabaseError(502,"UNCONFIRMED_WISHLIST");
 }
 async function customerStatus(userId:string,id:string){
  return one(await rows<Status&Pick<Order,"items">>("mustafa_orders",{
   customer_id:"eq."+userId,id:"eq."+id,select:statusFields+",items"
  }));
 }
 return {store,allProducts,readSettings,saveSettings,categoryInUse,product,insert,update,setPayment,writeCatalog,
  customerStatus,wishlist,setFavorite,customerLogin,linkCustomer,
  customerOrders:(id:string)=>rows<CustomerOrder>("mustafa_orders",{customer_id:"eq."+id,select:"id,order_number,created,total,status,payment,method,items,shipping,cod_fee",order:"created.desc,id.desc",limit:"20"}),
  orders:(offset:number)=>rows<Order>("mustafa_orders",{select:orderFields,order:"created.desc,id.desc",limit:"50",offset:String(offset)}),
  status:async(id:string)=>one(await rows<Status>("mustafa_orders",{id:"eq."+id,select:statusFields})),
  payment:async(gateway:string)=>one(await rows<CardRow>("mustafa_orders",{gateway_order:"eq."+gateway,method:"eq.card",select:"id,total,payment,gateway_txn"})),
  check:async()=>{
   // Validate links for hidden products and categories too, then report storefront counts.
   const data=await store(undefined,true);
   const categories=new Set(data.categories.map(c=>c.id));
   if(data.products.some(p=>!categories.has(p.category)))throw new DatabaseError(502,"UNKNOWN_PRODUCT_CATEGORY");
   const visible=new Set(visibleCategories(data.categories).map(c=>c.id));
   await Promise.all([
    rows("mustafa_orders",{select:orderFields+",gateway_order,gateway_txn,customer_id",limit:"0"}),
    rows("mustafa_customers",{select:"id,name,phone,auth_user_id,password_hash",limit:"0"}),
    rows("mustafa_wishlist",{select:"id,user_id,product_id,created_at",limit:"0"})
   ]);
   return {products:data.products.filter(p=>visible.has(p.category)).length,categories:visible.size,revision:data.revision};
  }
 };
}
