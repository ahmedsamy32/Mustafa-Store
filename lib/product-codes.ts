import type {Category,Product} from "./catalog";
import type {Variant} from "./products";

type Code={sku?:string;barcode?:string};
export type CodeIndex={skus:Set<string>;barcodes:Set<string>};

export function checkDigit(body:string){
 let sum=0;
 for(let i=body.length-1;i>=0;i--)sum+=Number(body[i])*((body.length-i)%2?3:1);
 return String((10-sum%10)%10);
}
export const validGTIN=(s:string)=>/^(?:\d{8}|\d{12,14})$/.test(s)&&checkDigit(s.slice(0,-1))===s.at(-1);
const key=(s:string)=>s.trim().toUpperCase();
// UPC and zero-padded GTINs may represent the same item.
const gtinKey=(s:string)=>s.trim().padStart(14,"0");

export function codeIndex(products:Product[],exclude?:string):CodeIndex{
 const index:CodeIndex={skus:new Set(),barcodes:new Set()};
 for(const p of products){
  if(p.id===exclude)continue;
  for(const item of [{sku:p.details?.sku||p.id,barcode:p.details?.barcode},...p.details?.variants??[]]){
   if(item.sku)index.skus.add(key(item.sku));
   if(item.barcode)index.barcodes.add(gtinKey(item.barcode));
  }
 }
 return index;
}
export function codeProblem(items:Code[],reserved:CodeIndex){
 const skus=new Set<string>(),barcodes=new Set<string>();
 for(const item of items){
  if(item.sku){
   const sku=key(item.sku);
   if(skus.has(sku)||reserved.skus.has(sku))return "رمز SKU مكرر في منتج أو متغير آخر.";
   skus.add(sku);
  }
  if(item.barcode){
   if(!validGTIN(item.barcode))return "الباركود غير صالح. يلزم 8 أو 12 أو 13 أو 14 رقمًا مع رقم تحقق صحيح.";
   const gtin=gtinKey(item.barcode);
   if(barcodes.has(gtin)||reserved.barcodes.has(gtin))return "الباركود مستخدم في منتج أو متغير آخر.";
   barcodes.add(gtin);
  }
 }
 return "";
}

export function categoryCode(category?:Category){
 const name=(category?.name??"").replace(/[ً-ْـ]/g,"");
 const rules:[RegExp,string][]=[[/شنط|حقائب|bags?/i,"BAG"],[/حلي|مجوهرات|خواتم|jewel/i,"JWL"],
  [/ساعات|watch/i,"WCH"],[/نظارات|glass/i,"GLS"],[/شعر|hair/i,"HAR"],[/موبايل|هاتف|phone/i,"MOB"]];
 return rules.find(([pattern])=>pattern.test(name))?.[1]??category?.slug?.match(/^[a-z]{3}/i)?.[0].toUpperCase()??"CAT";
}
export function generateSku(category:Category|undefined,index:CodeIndex,avoid=""){
 const prefix="MS-"+categoryCode(category)+"-",start=Math.floor(Math.random()*10000);
 for(let i=0;i<10000;i++){
  const sku=prefix+String((start+i)%10000).padStart(4,"0");
  if(sku!==key(avoid)&&!index.skus.has(sku))return sku;
 }
 throw Error("لا توجد رموز متاحة لهذا القسم. يمكن إدخال رمز يدويًا.");
}
export function generateBarcode(index:CodeIndex,avoid=""){
 const start=Math.floor(Math.random()*1e9);
 for(let i=0;i<=index.barcodes.size+1;i++){
  const body="200"+String((start+i)%1e9).padStart(9,"0");
  const barcode=body+checkDigit(body);
  if(gtinKey(barcode)!==gtinKey(avoid)&&!index.barcodes.has(gtinKey(barcode)))return barcode;
 }
 throw Error("تعذّر توليد باركود جديد.");
}

// Keep codes stable when combinations move, including manually supplied identifiers.
export function fillVariants(parent:Required<Code>,rows:Variant[],reserved:CodeIndex){
 const used:CodeIndex={skus:new Set(reserved.skus),barcodes:new Set(reserved.barcodes)};
 for(const item of [parent,...rows]){
  if(item.sku)used.skus.add(key(item.sku));
  if(item.barcode)used.barcodes.add(gtinKey(item.barcode));
 }
 let seq=1;
 return rows.map(row=>{
  let sku=row.sku;
  if(!sku){
   do{sku=parent.sku.trim().slice(0,58)+"-"+String(seq++).padStart(2,"0")}while(used.skus.has(key(sku)));
   used.skus.add(key(sku));
  }
  const barcode=row.barcode||generateBarcode(used);
  used.barcodes.add(gtinKey(barcode));
  return {...row,sku,barcode};
 });
}
export function fillCodes(p:Product,categories:Category[],reserved:CodeIndex){
 const details=p.details??{};
 const parent={
  sku:details.sku||generateSku(categories.find(c=>c.id===p.category),reserved),
  barcode:details.barcode||generateBarcode(reserved)
 };
 return {...parent,variants:fillVariants(parent,details.variants??[],reserved)};
}
