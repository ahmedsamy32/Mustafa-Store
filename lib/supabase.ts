import {z} from "zod";
import {sellable,type Details} from "./products.ts";
import type {Category,Order,Product,Settings} from "./catalog";

type Config={SUPABASE_URL?:string;SUPABASE_SECRET_KEY?:string};
type Table="rpc/mustafa_write_catalog"|"luna_settings"|"luna_products"|"luna_orders";
type Query=Record<string,string>;
const productFields="id,name,category,price,old,photo,description,recent,shown,details";
const statusFields="id,method,status,payment,total";
const orderFields=statusFields+",created,customer,items,shipping,reference";
const settingsSchema=z.object({
 name:z.string(),shipping:z.number().int().nonnegative(),cash:z.string(),whatsapp:z.string(),
 instapay:z.string(),cards:z.boolean()
});
// Only used for stores created before categories were persisted.
const originalCategories=["حُلي","شنط","ساعات","نظارات","إكسسوارات الشعر","إكسسوارات الموبايل"].map((name,id)=>({id,name}));
const categoryId=z.number().int().nonnegative().max(2147483647);
const categoryList=z.array(z.object({id:categoryId,name:z.string().trim().min(1).max(48)}))
 .refine(items=>new Set(items.map(c=>c.id)).size===items.length);
const inventorySchema=z.record(z.number().int().nonnegative().max(9999999));
const settingsRow=z.object({
 revision:z.number().int().positive(),
 data:settingsSchema.extend({checkoutRevision:z.number().int().positive().optional(),inventory:inventorySchema.optional(),categories:categoryList.optional(),nextCategoryId:categoryId.optional()}).passthrough()
});
function unpack(record:unknown){
 const {data,revision}=settingsRow.parse(record);
 const categories=data.categories??originalCategories;
 const nextCategoryId=categories.reduce((next,c)=>Math.max(next,c.id+1),data.nextCategoryId??originalCategories.length);
 // Preserve other JSON fields on writes, but only expose the public projection.
 return {data,revision,nextCategoryId,publicData:{settings:settingsSchema.parse(data),categories,revision}};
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
 async function rows<T>(table:Table,query:Query,method:"GET"|"POST"|"PATCH"="GET",body?:unknown):Promise<T[]>{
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
   headers["Content-Type"]="application/json";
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
   const batch=await rows<Product>("luna_products",{select:productFields,order:"position.desc,id.desc",limit:"500",offset:String(all.length)});
   if(!batch.length)return all;
   all.push(...batch.map(p=>productRow.parse(p)));
  }
 }
 async function readSettings(){
  return unpack(one(await rows("luna_settings",{id:"eq.1",select:"revision,data"})));
 }
 async function store(currentSettings=readSettings(),admin=false){
  const [current,all]=await Promise.all([currentSettings,allProducts()]);
  const items=all.filter(p=>!p.details?.archived);
  // Older orders have no snapshot. Keep archived photos available to the owner only.
  const photos=admin?{orderPhotos:Object.fromEntries(all.map(p=>[p.id,p.photo]))}:{};
  return {...current.publicData,...photos,revision:current.data.checkoutRevision??current.revision,products:admin?items:items.map(p=>sellable(p,current.data.inventory?.[p.id]))};
 }
 async function saveSettings(current:ReturnType<typeof unpack>,changes:Settings|{categories:Category[];nextCategoryId:number}|{inventory:Record<string,number>}){
  const {revision,data}=current;
  const next={...data,...changes};
  // A private stock count must not invalidate a customer's open checkout.
  if("inventory" in changes)next.checkoutRevision=data.checkoutRevision??revision;
  else delete next.checkoutRevision;
  const row=one(await rows("luna_settings",{id:"eq.1",revision:"eq."+revision,select:"revision,data"},
   "PATCH",{data:next,revision:revision+1}));
  return row?unpack(row).publicData:null;
 }
 async function categoryInUse(id:number){
  // Include hidden products as well.
  return (await allProducts()).some(p=>!p.details?.archived&&p.category===id);
 }
 async function product(value:Product,create:boolean){
  const query:Query={select:productFields};
  if(!create)query.id="eq."+value.id;
  const row=one(await rows("luna_products",query,create?"POST":"PATCH",create?{...value,position:Date.now()}:value));
  return row?productRow.parse(row):null;
 }
 async function insert(order:Order&{gateway_order?:string}){
  try{
   const saved=one(await rows<{id:string}>("luna_orders",{select:"id"},"POST",order));
   if(saved?.id!==order.id)throw new DatabaseError(502,"UNCONFIRMED_INSERT");
   return saved;
  }catch(err){
   if(!(err instanceof DatabaseError)||err.code!=="23505"||order.method==="card")throw err;
   // A retry is only successful for the very same checkout, never just the same total.
   const old=one(await rows<Order>("luna_orders",{id:"eq."+order.id,select:orderFields}));
   if(!old||old.total!==order.total||old.shipping!==order.shipping||old.method!==order.method||
    old.reference!==order.reference||old.items.length!==order.items.length||
    !Object.entries(order.customer).every(([k,v])=>old.customer[k as keyof Order["customer"]]===v)||
    !order.items.every((p,i)=>p.id===old.items[i].id&&p.count===old.items[i].count&&p.price===old.items[i].price))
    throw err;
   return {id:old.id};
  }
 }
 async function update(id:string,status:Order["status"],previous:Order["payment"],markPaid:boolean){
  const query:Query={id:"eq."+id,payment:"eq."+previous,select:orderFields};
  if(markPaid)query.method="neq.card";
  return one(await rows<Order>("luna_orders",query,"PATCH",markPaid?{status,payment:"paid"}:{status}));
 }
 async function setPayment(gateway:string,transaction:string,payment:"paid"|"failed"|"reversed"){
  const query:Query={method:"eq.card",gateway_order:"eq."+gateway,select:"id"};
  if(payment==="reversed")query.gateway_txn="eq."+transaction;
  else query.payment=payment==="paid"?"in.(pending,failed)":"eq.pending";
  return one(await rows("luna_orders",query,"PATCH",payment==="paid"?{payment,gateway_txn:transaction}:{payment}));
 }
 async function writeCatalog(expected:number,operation:"create"|"edit"|"show"|"hide"|"archive",payload:object){
  const saved=one(await rows<{saved_revision:number}>("rpc/mustafa_write_catalog",{},"POST",{expected,operation,payload}));
  if(!saved)return false;
  if(saved.saved_revision!==expected+1)throw new DatabaseError(502,"UNCONFIRMED_PRODUCT");
  return true;
 }
 return {store,readSettings,saveSettings,categoryInUse,product,insert,update,setPayment,writeCatalog,
  orders:(offset:number)=>rows<Order>("luna_orders",{select:orderFields,order:"created.desc,id.desc",limit:"50",offset:String(offset)}),
  status:async(id:string)=>one(await rows<Status>("luna_orders",{id:"eq."+id,select:statusFields})),
  payment:async(gateway:string)=>one(await rows<CardRow>("luna_orders",{gateway_order:"eq."+gateway,method:"eq.card",select:"id,total,payment,gateway_txn"})),
  check:async()=>{
   const data=await store();
   await rows("luna_orders",{select:orderFields+",gateway_order,gateway_txn",limit:"0"});
   return {products:data.products.length,revision:data.revision};
  }
 };
}
