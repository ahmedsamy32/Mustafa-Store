import {z} from "zod";
import {combinations,slugOf,skuOf,variantSum} from "./products.ts";
import type {Product} from "./catalog";

const text=(n:number)=>z.string().trim().max(n);
const id=z.string().regex(/^[\w-]{2,50}$/);
const image=z.string().regex(/^\/(?:images\/(?:chic|gold)-[0-8]\.webp|api\/image\/[\da-f-]{36})$/);
const price=z.number().int().min(1).max(500000);
const quantity=z.number().int().min(0).max(9999999);
const measure=z.number().nonnegative().max(1000000);
const option=z.object({name:text(32).min(1),values:z.array(text(48).min(1)).min(1).max(100)});
const variant=z.object({id:z.string().uuid(),values:z.array(text(48)).min(1).max(3),
 price:price.optional(),sku:text(64).optional(),quantity:quantity.optional()});
const details=z.object({
 slug:text(120).regex(/^[\p{L}\p{N}_-]*$/u).optional(),short:text(280).optional(),
 subcategory:text(80).optional(),brand:text(80).optional(),tags:z.array(text(50)).max(40).optional(),
 gallery:z.array(image).max(12).optional(),video:text(900).refine(v=>!v||(/^https?:\/\//i.test(v)&&URL.canParse(v))).optional(),
 cost:z.number().min(0).max(9999999).optional(),taxIncluded:z.boolean().optional(),sku:text(64).optional(),
 barcode:text(64).optional(),threshold:quantity.optional(),backorder:z.boolean().optional(),
 options:z.array(option).max(3).optional(),variants:z.array(variant).max(100).optional(),
 weight:measure.optional(),unit:z.enum(["g","kg"]).optional(),length:measure.optional(),width:measure.optional(),height:measure.optional(),
 draft:z.boolean().optional(),featured:z.boolean().optional(),metaTitle:text(100).optional(),metaDescription:text(320).optional()
});
const product=z.object({id,name:text(80).min(2),description:text(5000),category:z.number().int().nonnegative().max(2147483647),
 price,old:z.number().int().min(0).max(999999),photo:image,shown:z.boolean(),recent:z.boolean(),details});
export const saveProduct=z.object({type:z.literal("saveProduct"),create:z.boolean(),revision:z.number().int().positive(),value:product,quantity:quantity.nullable()});
export const productAction=z.object({type:z.literal("productAction"),operation:z.enum(["show","hide","archive"]),
 ids:z.array(id).min(1).max(500),revision:z.number().int().positive()});

export function productProblem(value:Product,others:Product[]){
 const d=value.details??{},opts=d.options??[],variants=d.variants??[];
 if(value.old&&value.old<=value.price)return "السعر قبل الخصم يجب أن يكون أكبر من سعر البيع.";
 if(value.shown&&d.draft)return "لا يمكن عرض مسودة.";
 const combos=combinations(opts);
 if(!combos||combos.length!==variants.length||variants.some((v,i)=>JSON.stringify(v.values)!==JSON.stringify(combos[i]))||
  new Set(variants.map(v=>v.id)).size!==variants.length||new Set(opts.map(o=>o.name)).size!==opts.length||
  opts.some(o=>new Set(o.values).size!==o.values.length))return "يرجى مراجعة الخيارات والتركيبات والتأكد من عدم تكرارها.";
 if((variantSum(variants)??0)>9999999)return "مجموع الكميات أكبر من الحد المسموح.";
 const rest=others.filter(p=>p.id!==value.id);
 if(rest.some(p=>slugOf(p).toLowerCase()===slugOf(value).toLowerCase()))return "رابط المنتج مستخدم بالفعل.";
 const codes=(p:Product)=>[skuOf(p),...(p.details?.variants??[]).map(v=>v.sku||"")].filter(Boolean).map(s=>s.toLowerCase());
 const current=codes(value),existing=new Set(rest.flatMap(codes));
 if(new Set(current).size!==current.length||current.some(s=>existing.has(s)))return "رمز SKU مكرر في منتج أو متغير آخر.";
 return "";
}
