import {storeName,type Product} from "./catalog.ts";
export type Option={name:string;values:string[]};
export type Variant={id:string;values:string[];price?:number;quantity?:number;sku?:string;barcode?:string;soldOut?:boolean};
export type Details={
 slug?:string;short?:string;subcategory?:string;brand?:string;tags?:string[];
 gallery?:string[];video?:string;cost?:number;taxIncluded?:boolean;
 sku?:string;barcode?:string;threshold?:number;backorder?:boolean;
 options?:Option[];variants?:Variant[];weight?:number;unit?:"g"|"kg";
 length?:number;width?:number;height?:number;draft?:boolean;featured?:boolean;
 metaTitle?:string;metaDescription?:string;archived?:boolean;soldOut?:boolean;
};
export const statuses={shown:"معروض",draft:"مسودة",hidden:"مخفي"};
export const stocks={available:"متوفر",low:"منخفض",empty:"نفد",unknown:"غير مسجّل"};
export const statusOf=(p:Product)=>p.shown?"shown":p.details?.draft?"draft":"hidden";
export const skuOf=(p:Product)=>p.details?.sku||(/^[\da-f-]{36}$/i.test(p.id)?"—":p.id.toUpperCase());
const cleanText=(text:string)=>text.replace(/\s+/gu," ").trim();
// Count Unicode characters without splitting a surrogate pair at the cutoff.
const excerpt=(text:string,limit:number)=>Array.from(text).slice(0,limit).join("").trimEnd();

export function productMetadata(product:Pick<Product,"name"|"description"|"details">,brandName=storeName){
 const suffix=" - "+(cleanText(brandName)||storeName);
 const description=cleanText(product.details?.short??"")||cleanText(product.description);
 return {
  metaTitle:excerpt(cleanText(product.name),Math.max(1,60-Array.from(suffix).length))+suffix,
  metaDescription:excerpt(description,155)
 };
}
export const slugOf=(p:Product)=>p.details?.slug||p.id;
export const slugify=(s:string)=>s.trim().normalize("NFC").toLowerCase().replace(/[ً-ْـ]/g,"").replace(/[^\p{L}\p{N}_]+/gu,"-").replace(/^-+|-+$/g,"");
export const tokens=(s:string)=>Array.from(new Set(s.split(/[,،\n]/).map(v=>v.trim()).filter(Boolean)));
export function combinations(options:Option[]){
 let rows:string[][]=[[]];
 for(const option of options){
  if(!option.name.trim()||!option.values.length)continue;
  if(rows.length*option.values.length>100)return null;
  rows=rows.flatMap(values=>option.values.map(value=>[...values,value]));
 }
 return rows[0]?.length?rows:[];
}
export function variantSum(variants:Variant[]){
 if(!variants.length||variants.some(v=>v.quantity==null))return undefined;
 return variants.reduce((sum,v)=>sum+(v.quantity??0),0);
}
export function stockOf(p:Product,n?:number){
 if(n==null)return "unknown";
 return n===0?"empty":n<=(p.details?.threshold??5)?"low":"available";
}
export function variantItem(p:Product,v:Variant):Product{
 const price=v.price??p.price;
 return {...p,id:p.id+"~"+v.id,name:p.name+" · "+v.values.join(" / "),price,old:p.old>price?p.old:0,
  details:{soldOut:v.soldOut||p.details?.soldOut}};
}
export function sellable(p:Product,quantity?:number,brandName=storeName){
 const d=p.details??{};
 const soldOut=!d.backorder&&quantity===0;
 const variants=d.variants?.map(v=>({id:v.id,values:v.values,price:v.price,soldOut:soldOut||(!d.backorder&&v.quantity===0)}));
 // Never send purchasing costs, stock counts, barcodes or private SKUs to the browser.
 const details:Details={slug:d.slug,short:d.short,subcategory:d.subcategory,brand:d.brand,tags:d.tags,
  gallery:d.gallery,video:d.video,featured:d.featured,...productMetadata(p,brandName),
  taxIncluded:d.taxIncluded,options:d.options,variants,soldOut:soldOut||Boolean(variants?.length&&variants.every(v=>v.soldOut))};
 return {...p,details};
}
