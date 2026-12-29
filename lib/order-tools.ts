import {digits,methods,normalize,numberOf,payments,phone,type Order} from "./catalog.ts";

export const orderLabels:Record<Order["status"],string>={
 new:"جديد",confirmed:"قيد التجهيز",sent:"تم الشحن",delivered:"مكتمل",cancelled:"ملغي"
};
export const payLabels={...payments,pending:"بانتظار الدفع",review:"قيد المراجعة",paid:"تم الدفع",failed:"فشل الدفع",reversed:"مسترد"};
export type Filter="all"|Order["status"];
export type Inventory=Record<string,number>;
export const lowStockLimit=5;
const day=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Cairo",dateStyle:"short"});
const clock=new Intl.DateTimeFormat("ar-EG-u-nu-latn",{timeZone:"Africa/Cairo",timeStyle:"short"});
export const dateOf=(time:number)=>day.format(time);
export const timeOf=(time:number)=>clock.format(time);

export function metrics(orders:Order[],today:string){
 let fresh=0,sales=0,waiting=0;
 for(const order of orders){
  if(order.status==="cancelled")continue;
  if(order.status==="new"&&dateOf(order.created)===today)fresh++;
  if(order.payment==="paid")sales+=order.total;
  if(order.status==="new"||order.status==="confirmed"||order.payment==="review"||order.payment==="pending")waiting++;
 }
 return {fresh,sales,waiting};
}

export function searchOrders(orders:Order[],query:string){
 const text=normalize(digits(query)).replace(/^#\s*/,"").replace(/\s+/g," ");
 if(!text)return orders;
 const tel=/^[+\d\s()-]+$/.test(text)?phone(text):"";
 return orders.filter(o=>o.id.toLowerCase().includes(text)||o.order_number?.toLowerCase().includes(text)||
  normalize(digits(o.customer.name)).replace(/\s+/g," ").includes(text)||
  (tel&&phone(o.customer.phone).includes(tel)));
}

export const destination=(o:Order)=>[o.customer.region,o.customer.city].filter(Boolean).join("، ");
export const defaultMessage="أهلًا {name}، حالة الطلب رقم #{order} حاليًا «{status}».";
export function orderMessage(template:string|undefined,fields:Record<"name"|"order"|"status",string>){
 return (template?.trim()||defaultMessage).replace(/\{(name|order|status)\}/g,(_,field:keyof typeof fields)=>fields[field]);
}
export function whatsapp(order:Order,template?:string){
 const target=phone(order.customer.phone);
 if(!/^01[0125]\d{8}$/.test(target))return null;
 const message=orderMessage(template,{name:order.customer.name,order:numberOf(order.id,order.order_number),status:orderLabels[order.status]});
 return "https://wa.me/2"+target+"?text="+encodeURIComponent(message);
}

export const contactText=(o:Order)=>[o.customer.name,o.customer.phone,destination(o)+"، "+o.customer.address].join("\n");

function csvCell(value:string|number){
 const raw=String(value??"");
 // Keep user-entered text inert when opened in spreadsheet software.
 const text=/^[\s\p{Cf}]*[=+\-@＝＋－＠]/u.test(raw)||/^[\t\r\n]/.test(raw)?"'"+raw:raw;
 return '"'+text.replaceAll('"','""')+'"';
}
export function ordersCsv(orders:Order[]){
 const rows:(string|number)[][]=[["رقم الطلب","التاريخ","الوقت بتوقيت القاهرة","الاسم","الهاتف","المحافظة والمدينة","العنوان","البريد الإلكتروني","ملاحظات","المنتجات والكميات","الشحن","رسوم الدفع عند الاستلام","الإجمالي بالجنيه","حالة الطلب","طريقة الدفع","حالة الدفع","مرجع الدفع","معرّف الطلب"]];
 for(const o of orders){
  const c=o.customer;
  rows.push([numberOf(o.id,o.order_number),dateOf(o.created),timeOf(o.created),c.name,c.phone,destination(o),c.address,c.email,c.note,
   o.items.map(i=>i.name+" × "+i.count+" ("+i.price+")").join(" | "),o.shipping,o.cod_fee??0,o.total,orderLabels[o.status],methods[o.method],payments[o.payment],o.reference,o.id]);
 }
 return "\uFEFF"+rows.map(row=>row.map(csvCell).join(",")).join("\r\n")+"\r\n";
}
