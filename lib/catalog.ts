export type Category = {id:number;name:string;slug?:string;sort?:number;parent?:number;active?:boolean;image?:string;description?:string;featured?:boolean};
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
export const governorates=["القاهرة","الجيزة","الإسكندرية","الدقهلية","البحر الأحمر","البحيرة","الفيوم","الغربية","الإسماعيلية","المنوفية","المنيا","القليوبية","الوادي الجديد","السويس","أسوان","أسيوط","بني سويف","بورسعيد","دمياط","الشرقية","جنوب سيناء","كفر الشيخ","مطروح","الأقصر","قنا","شمال سيناء","سوهاج"] as const;
export function delivery(settings:Settings,method:Method,region:string){
 const rates=settings.shippingRates??{};
 const shipping=Object.hasOwn(rates,region)?rates[region]:settings.shipping;
 const fee=method==="cod"?settings.codFee??0:0;
 return {shipping,fee};
}
export const methods = { cod:"الدفع عند الاستلام",instapay:"إنستا باي",cash:"فودافون كاش",card:"بطاقة بنكية عبر Paymob" };
export type Method = keyof typeof methods;
export const states = { new:"جديد",confirmed:"مؤكد",sent:"خرج للشحن",delivered:"تم التسليم",cancelled:"ملغي" };
export const payments = {pending:"بانتظار الدفع", review:"بانتظار مراجعة التحويل",paid:"مدفوع",failed:"لم يكتمل الدفع",reversed:"استرداد أو إلغاء بنكي"};
export type Product = {details?:import("./products").Details;id:string; name:string; description:string; price:number; old:number; category:number; photo:string; recent:boolean; shown:boolean}
export type Settings = {shippingRates?:Record<string,number>;codFee?:number;whatsappTemplate?:string;name:string; whatsapp:string; shipping:number; instapay:string; cash:string; cards:boolean};
export type Store = {orderPhotos?:Record<string,string>; categories:Category[]; settings:Settings; products:Product[]; revision:number; cardReady:boolean; owner:boolean};
export type Line = {id:string; name:string; photo?:string; price:number; count:number}
export type Order = {id:string;order_number?:string;cod_fee?:number; created:number; items:Line[]; customer:{name:string;phone:string; region?:string; city:string;address:string;note:string; email:string}; total:number;shipping:number;method:Method;reference:string;status:keyof typeof states;payment:keyof typeof payments};
export const storeName="Mustafa-Store";
export const initial:Store={categories:[],settings:{name:storeName,shipping:60,whatsapp:"",instapay:"",cash:"",cards:false},products:[],revision:0,cardReady:false,owner:false};
export const money=(a:number)=>a.toLocaleString("en-US")+" ج.م";
export const digits=(s:string)=>s.replace(/[٠-٩۰-۹]/g,x=>String(x.charCodeAt(0)&15));
export const numberOf=(id:string,number?:string)=>number||id.slice(0,8).toUpperCase();
export const normalize=(s:string)=>s.trim().toLowerCase().replace(/[ً-ْـ]/g,"").replace(/[أإآ]/g,"ا").replace(/ة/g,"ه").replace(/ى/g,"ي");
export const mobile=/^01[0125][0-9]{8}$/;
export function phone(s:string){return digits(s).replace(/[\s()-]/g,"").replace(/^(?:\+?20|0020)1/,"01")}
export async function request(path:string,body?:unknown){
 const r=await fetch("/api/"+path,body===undefined?{cache:"no-store"}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 const result:any=await r.json().catch(()=>null);
 if(!r.ok || !result) throw Object.assign(new Error(result?.error||"تعذّر الاتصال بالمتجر. حاولي مرة أخرى."),{status:r.status,loginMode:result?.loginMode});
 return result;
}
