"use client";
import {useMemo,useRef,useState} from "react";
import {PrintButton} from "./printing";
import {Check,ChevronDown,Copy,Download,MapPin,MessageCircle,Package,Phone,Printer,Save,Search,X} from "lucide-react";
import {methods,numberOf,payments,request,type Order} from "@/lib/catalog";
import {contactText,destination,dateOf,orderLabels,ordersCsv,payLabels,searchOrders,timeOf,whatsapp,type Filter} from "@/lib/order-tools";
import {Brand,Modal,OrderProduct,Select} from "../ui";

const filters=["all","new","confirmed","sent","delivered","cancelled"] as const;
const size=50;

function Price({amount}:{amount:number}){
 return <span className="order-price"><span dir="ltr">{amount.toLocaleString("en-US")}</span> ج.م</span>;
}
function OrderTable({order:o,visible=true}:{order:Order;visible?:boolean}){
 return <table className="order-table" aria-label="منتجات الطلب">
  <thead><tr><th scope="col">المنتج</th><th scope="col">الكمية</th><th scope="col">سعر القطعة</th><th scope="col">الإجمالي</th></tr></thead>
  <tbody>{o.items.map(item=><tr key={item.id}>
   <th scope="row"><OrderProduct key={item.photo} item={item} visible={visible}/></th>
   <td dir="ltr">{item.count}</td>
   <td><Price amount={item.price}/></td>
   <td><Price amount={item.count*item.price}/></td>
  </tr>)}</tbody>
  <tfoot>
   <tr><th colSpan={3} scope="row">الشحن</th><td><Price amount={o.shipping}/></td></tr>
   {!!o.cod_fee&&<tr><th colSpan={3} scope="row">رسوم الدفع عند الاستلام</th><td><Price amount={o.cod_fee}/></td></tr>}
   <tr><th colSpan={3} scope="row">الإجمالي</th><td><Price amount={o.total}/></td></tr>
  </tfoot>
 </table>
}

function Invoice({order:o,store,logo,close}:{order:Order;store:string;logo?:string;close:()=>void}){
 const c=o.customer;
 const source=useRef<HTMLElement>(null);
 const [paper,choose]=useState<"a4"|"receipt">("a4");
 return <Modal title="طباعة الفاتورة" size="center print-dialog invoice-dialog" close={close}>
  <div className="print-options">
   <label>مقاس الفاتورة<Select value={paper} onChange={e=>choose(e.target.value==="receipt"?"receipt":"a4")}>
    <option value="a4">A4 طولي</option><option value="receipt">حراري 80 مم</option>
   </Select></label>
   <div className="invoice-preview">
    <article ref={source} className={"invoice "+paper} dir="rtl">
     <Brand name={store} logo={logo}/>
     <h1>فاتورة طلب <bdi dir="ltr">#{numberOf(o.id,o.order_number)}</bdi></h1>
     <p className="invoice-date">تاريخ الطلب <bdi dir="ltr">{dateOf(o.created)}</bdi> · {timeOf(o.created)} بتوقيت القاهرة</p>
     <h2>بيانات التوصيل</h2>
     <p><bdi>{c.name}</bdi> · <bdi dir="ltr">{c.phone}</bdi></p>
     <p><bdi>{destination(o)}، {c.address}</bdi></p>
     <h2>تفاصيل الطلب</h2>
     <p>{orderLabels[o.status]} · {methods[o.method]} · {payments[o.payment]}</p>
     <OrderTable order={o}/>
    </article>
   </div>
   <PrintButton source={source} paper={paper}/>
  </div>
 </Modal>;
}

function Contact({order:o,template}:{order:Order;template?:string}){
 const [copied,setCopied]=useState<"idle"|"success"|"error">("idle");
 const url=whatsapp(o,template),c=o.customer;
 async function copy(){
  try{
   await navigator.clipboard.writeText(contactText(o));
   setCopied("success");setTimeout(()=>setCopied("idle"),2200);
  }catch{setCopied("error")}
 }
 return <div className="customer-info">
  <div className="contact-line">
   <Phone size={16}/><span dir="ltr">{c.phone}</span>
   {url&&<a href={url} rel="noopener noreferrer" target="_blank" className="whatsapp"><MessageCircle size={16}/>واتساب</a>}
   <button className="copy-contact" type="button" onClick={copy} title="نسخ الاسم والهاتف والعنوان">
    {copied==="success"?<Check size={15}/>:<Copy size={15}/>}<span aria-live="polite">{copied==="success"?"تم النسخ":"نسخ"}</span>
   </button>
  </div>
  {copied==="error"&&<label>تعذّر النسخ التلقائي. يمكن نسخ البيانات من هنا<textarea value={contactText(o)} rows={3} readOnly onFocus={e=>e.target.select()}/></label>}
  <div className="order-address"><MapPin size={16}/><span><bdi>{destination(o)}</bdi>، <bdi>{c.address}</bdi></span></div>
  {c.email&&<p><span dir="ltr">{c.email}</span></p>}
  {c.note&&<p className="customer-note"><b>ملاحظات العميل </b><bdi>{c.note}</bdi></p>}
  <p className="order-method">{methods[o.method]} · {payments[o.payment]}</p>
  {o.reference&&<p className="transfer">رقم عملية التحويل <bdi dir="ltr">{o.reference}</bdi>. يرجى التأكد من وصول المبلغ إلى الحساب قبل اعتماد الدفع.</p>}
 </div>
}

type OrderProps={order:Order;template?:string;change:(next:Order)=>void;print:(order:Order)=>void};
function OrderRow({order:o,template,change,print}:OrderProps){
 const [opened,open]=useState(false),[busy,wait]=useState(false),[err,fail]=useState("");
 const [draftStatus,setDraftStatus]=useState<string>();
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(busy)return;
  const data=new FormData(e.currentTarget);
  wait(true);fail("");
  try{
   change(await request("admin",{type:"order",id:o.id,status:data.get("status"),paid:data.has("paid")}));
   setDraftStatus(undefined);
  }
  catch(e){fail((e as Error).message)}finally{wait(false)}
 }
 const details="details-"+o.id;
 return <article className={"order-row"+(opened?" is-open":"")}>
  <button className="order-summary order-columns" type="button" aria-expanded={opened} aria-controls={details} onClick={()=>open(!opened)}>
   <span className="order-id" dir="ltr">#{numberOf(o.id,o.order_number)}</span>
   <span className="order-name" dir={/^[a-z]/i.test(o.customer.name.trim())?"ltr":"auto"}>{o.customer.name}</span>
   <span className="order-total"><Price amount={o.total}/></span>
   <span className="order-badges"><span className="order-state"><span className={"order-badge state-"+o.status}>{orderLabels[o.status]}</span></span>
   <span className="order-pay"><span className={"order-badge payment-"+o.payment} title={payments[o.payment]}>{payLabels[o.payment]}</span></span></span>
   <span className="order-date"><time dateTime={new Date(o.created).toISOString()}><span dir="ltr">{dateOf(o.created)}</span><span>{timeOf(o.created)}</span></time></span>
   <span className="order-arrow"><ChevronDown size={18}/></span>
  </button>
  <div id={details} className="order-reveal" inert={!opened}>
   <div><div className="order-inner">
    <div className="order-body"><Contact order={o} template={template}/><OrderTable order={o} visible={opened}/></div>
    <form onSubmit={submit} className="order-form">
     {err&&<p role="alert" className="error">{err}</p>}
     <fieldset disabled={busy} className="order-actions">
      {o.method!=="card"&&o.payment!=="paid"&&<label className="checklabel"><input type="checkbox" name="paid"/>تأكدت من استلام المبلغ بالكامل</label>}
      <label className="status-field">حالة الطلب<Select name="status" value={draftStatus??o.status} onChange={e=>setDraftStatus(e.target.value===o.status?undefined:e.target.value)}>{Object.entries(orderLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</Select></label>
      <button className="primary"><Save size={16}/>{busy?"جارٍ الحفظ…":"حفظ حالة الطلب"}</button>
      <button className="secondary" type="button" onClick={()=>print(o)}><Printer size={16}/>طباعة الفاتورة</button>
     </fieldset>
    </form>
   </div></div>
  </div>
 </article>
}

function exportOrders(orders:Order[],store:string){
 const file=new Blob([ordersCsv(orders)],{type:"text/csv;charset=utf-8"});
 const link=document.createElement("a");
 link.href=URL.createObjectURL(file);
 const prefix=store.replace(/[\u0000-\u001f<>:"/\\|?*\s]+/g,"-").replace(/^[.-]+|[.-]+$/g,"");
 link.download=(prefix?prefix+"-":"")+"orders-"+dateOf(Date.now()).replaceAll("/","-")+".csv";
 document.body.appendChild(link);
 link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}

export function Orders({orders,photos,store,logo,template,change}:{orders:Order[];logo?:string;template?:string;photos?:Record<string,string>;store:string;change:(next:Order)=>void}){
 const [query,search]=useState(""),[filter,choose]=useState<Filter>("all"),[limit,show]=useState(size);
 const [invoice,setInvoice]=useState<Order|null>(null);
 const results=useMemo(()=>searchOrders(orders,query),[query,orders]);
 const filtered=filter==="all"?results:results.filter(o=>o.status===filter);
 return <section className="order-list" aria-label="إدارة الطلبات">
  <div className="order-tools">
   <div className="order-search">
    <Search size={19}/>
    <input type="search" value={query} autoComplete="off" maxLength={100} onChange={e=>{search(e.target.value);show(size)}} aria-label="البحث في الطلبات" placeholder="الاسم، رقم الطلب أو الهاتف"/>
    {query&&<button aria-label="مسح البحث" onClick={()=>{search("");show(size)}}><X size={17}/></button>}
   </div>
   <button className="secondary csv" disabled={!filtered.length} onClick={()=>exportOrders(filtered,store)}><Download size={17}/>تصدير CSV</button>
  </div>
  <div className="order-filters" role="group" aria-label="فلترة حسب حالة الطلب">
   {filters.map(key=><button key={key} aria-pressed={filter===key} onClick={()=>{choose(key);show(size)}}>
    {key==="all"?"الكل":orderLabels[key]}<span>{key==="all"?results.length:results.filter(o=>o.status===key).length}</span>
   </button>)}
  </div>
  {filtered.length?<div className="order-sheet">
   <div className="order-head order-columns" aria-hidden="true">
    <span className="order-id">رقم الطلب</span><span className="order-name">العميل</span><span className="order-total">الإجمالي</span>
    <span className="order-state">حالة الطلب</span><span className="order-pay">حالة الدفع</span><span className="order-date">التاريخ</span><span className="order-arrow"/>
   </div>
   {filtered.slice(0,limit).map(o=>{
    const items=o.items.map(item=>item.photo?item:{...item,photo:photos?.[item.id.split("~")[0]]});
    return <OrderRow template={template} key={o.id} order={{...o,items}} change={change} print={setInvoice}/>;
   })}
  </div>:<div className="empty" role="status"><Package className="stamp"/>
   {orders.length?<><h3>لا توجد طلبات مطابقة</h3><button className="text-button" onClick={()=>{choose("all");search("");show(size)}}>مسح البحث والفلاتر</button></>:<><h3>لا توجد طلبات حتى الآن</h3><p>أول طلب هيوصل هنا بمجرد تسجيله في المتجر.</p></>}
  </div>}
  {filtered.length>limit&&<button className="secondary older" onClick={()=>show(limit+size)}>طلبات أقدم</button>}
  {invoice&&<Invoice order={invoice} store={store} logo={logo} close={()=>setInvoice(null)}/>}
 </section>
}
