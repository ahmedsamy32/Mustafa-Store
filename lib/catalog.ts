export type Category = {id:number;name:string;slug?:string;sort?:number;parent?:number;active?:boolean;image?:string;description?:string;featured?:boolean};
// Uploads have immutable, unique image keys. Change the version only when the logo changes.
export function storeIcon(logo?:string){
 return logo&&/^\/api\/image\/[a-f0-9-]{36}$/.test(logo)?logo+"?v="+logo.slice(-12):"/favicon.svg";
}
export function categoryImageAllowed(src:string){
 if(/^\/(?:api\/image\/[a-f0-9-]{36}|images\/[\w.-]+\.(?:png|jpe?g|webp|avif))$/i.test(src))return true;
 if(!/^https:\/\//i.test(src)||src.length>2048)return false;
 try{
  const url=new URL(src);
  return url.protocol==="https:"&&!url.username&&!url.password&&!url.port&&
   url.hostname.includes(".")&&!/^(?:[0-9.]+)$|\.(?:localhost|local|internal)\.?$/i.test(url.hostname);
 }catch{return false}
}
export const categoryPath=(id:number,slug?:string)=>"/category/"+encodeURIComponent(slug||String(id));
export const inCategory=(categories:Category[],id:number,target:number)=>id===target||categories.some(c=>c.id===id&&c.parent===target);
export const visibleCategories=(categories:Category[])=>categories.filter(c=>c.active!==false&&(c.parent==null||categories.some(p=>p.id===c.parent&&p.active!==false)));
// Keep the uploaded cover first, then try other visible products, including child categories.
export function categoryCovers(categories:Category[],products:Product[]){
 const visible=visibleCategories(categories);
 const parents=new Map(visible.map(c=>[c.id,c.parent]));
 const sources=new Map<number,string[]>();
 for(const c of visible)sources.set(c.id,c.image&&categoryImageAllowed(c.image)?[c.image]:[]);
 for(const p of products){
  if(!p.shown||!parents.has(p.category)||!p.photo||!categoryImageAllowed(p.photo))continue;
  const add=(id:number)=>{
   const images=sources.get(id);
   if(images&&images.length<3&&!images.includes(p.photo))images.push(p.photo);
  };
  add(p.category);
  const parent=parents.get(p.category);
  if(parent!=null)add(parent);
 }
 return sources;
}
export const regionLimit=150;
export const cleanRegion=(value:string)=>value.normalize("NFC").trim().replace(/\s+/g," ");
export function validRegion(name:string){
 return name.length>=2&&name.length<=60&&name===cleanRegion(name)&&
  /\p{L}/u.test(name)&&!/[\p{Cc}\p{Cf}<>{}]/u.test(name)&&!Object.hasOwn(Object.prototype,name);
}
export const regionKey=(value:string)=>normalize(cleanRegion(value));
export const activeRegions=(s:Settings)=>(s.shippingRegions??[]).filter(name=>!s.disabledRegions?.includes(name));
export const networks={facebook:"فيسبوك",instagram:"إنستجرام",tiktok:"تيك توك",youtube:"يوتيوب"} as const;
export type Network=keyof typeof networks;
export const networkKeys=["facebook","instagram","tiktok","youtube"] as const satisfies readonly Network[];
export function validSocial(key:Network,value:string){
 if(!value)return true;
 const sites={facebook:["facebook.com","fb.me"],instagram:["instagram.com"],tiktok:["tiktok.com"],youtube:["youtube.com","youtu.be"]};
 try{
  const url=new URL(value);
  return url.protocol==="https:"&&!url.username&&!url.password&&!url.port&&value.length<=500&&
   sites[key].some(host=>url.hostname===host||url.hostname.endsWith("."+host));
 }catch{return false}
}
export const hasRegions=(s:Settings)=>!!s.shippingRegions?.length;
export const shippingFree=(s:Settings,subtotal:number)=>s.freeShippingFrom!=null&&subtotal>=s.freeShippingFrom;
export function delivery(settings:Settings,method:Method,region:string,subtotal:number){
 const rates=settings.shippingRates??{};
 const shipping=shippingFree(settings,subtotal)?0:Object.hasOwn(rates,region)?rates[region]:settings.shipping;
 const fee=method==="cod"?settings.codFee??0:0;
 return {shipping,fee};
}
export const methods = { cod:"الدفع عند الاستلام",instapay:"إنستا باي",cash:"فودافون كاش",card:"بطاقة بنكية عبر Paymob" };
export type Method = keyof typeof methods;
export const states = { new:"جديد",confirmed:"مؤكد",sent:"خرج للشحن",delivered:"تم التسليم",cancelled:"ملغي" };
export const payments = {pending:"بانتظار الدفع", review:"بانتظار مراجعة التحويل",paid:"مدفوع",failed:"لم يكتمل الدفع",reversed:"استرداد أو إلغاء بنكي"};
export type Product = {details?:import("./products").Details;id:string; name:string; description:string; price:number; old:number; category:number; photo:string; recent:boolean; shown:boolean}
export type Settings = {heroSlides?:import("./hero").HeroSlide[];logo?:string;social?:Partial<Record<Network,string>>;shippingRegions?:string[];disabledRegions?:string[];
 ordersOpen?:boolean;freeShippingFrom?:number|null;shippingRates?:Record<string,number>;codFee?:number;whatsappTemplate?:string;name:string; whatsapp:string; shipping:number; instapay:string; cash:string; cards:boolean};
export type Store = {orderPhotos?:Record<string,string>; categories:Category[]; settings:Settings; products:Product[]; revision:number; cardReady:boolean; owner:boolean};
export type CustomerProfile={id:string;name:string;phone:string};
export type CustomerOrder=Pick<Order,"id"|"order_number"|"created"|"total"|"status"|"payment"|"method"|"items"|"shipping"|"cod_fee">;
export type Line = {id:string; name:string; photo?:string; price:number; count:number}
export type Order = {id:string;order_number?:string;cod_fee?:number; created:number; items:Line[]; customer:{name:string;phone:string; region?:string; city:string;address:string;note:string; email:string}; total:number;shipping:number;method:Method;reference:string;status:keyof typeof states;payment:keyof typeof payments};
export const storeName="Mustafa-Store";
export type StoreIdentity=Pick<Settings,"name"|"logo">;
export function storeIdentity(settings?:StoreIdentity):StoreIdentity{
 return {name:settings?.name.trim()||storeName,logo:settings?.logo||""};
}
export const initial:Store={categories:[],settings:{name:storeName,shipping:60,whatsapp:"",instapay:"",cash:"",cards:false},products:[],revision:0,cardReady:false,owner:false};
export const money=(a:number)=>a.toLocaleString("en-US")+" ج.م";
export const digits=(s:string)=>s.replace(/[٠-٩۰-۹]/g,x=>String(x.charCodeAt(0)&15));
export const numberOf=(id:string,number?:string)=>number||id.slice(0,8).toUpperCase();
export const normalize=(s:string)=>s.trim().toLowerCase().replace(/[ً-ْـ]/g,"").replace(/[أإآ]/g,"ا").replace(/ة/g,"ه").replace(/ى/g,"ي");
export const mobile=/^01[0125][0-9]{8}$/;
export function cleanMobile(s:string){return phone(digits(s).replace(/\D/g,""))}
export function phone(s:string){return digits(s).replace(/[\s()-]/g,"").replace(/^(?:\+?20|0020)1/,"01")}
export async function request(path:string,body?:unknown,signal?:AbortSignal){
 const r=await fetch("/api/"+path,body===undefined?{cache:"no-store",signal}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal});
 const result:any=await r.json().catch(()=>null);
 if(!r.ok || !result) throw Object.assign(new Error(result?.error||"تعذّر الاتصال بالمتجر. يرجى إعادة المحاولة."),{status:r.status,loginMode:result?.loginMode});
 return result;
}
