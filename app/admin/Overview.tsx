"use client";
import {useEffect,useMemo,useState} from "react";
import {BadgeCheck,Boxes,ChevronLeft,ClipboardList,Clock3,Wallet} from "lucide-react";
import {request,type Store} from "@/lib/catalog";
import {dateOf,lowStockLimit,metrics,type Inventory} from "@/lib/order-tools";
import type {Order} from "@/lib/catalog";
import {variantSum} from "@/lib/products";
import {Modal} from "../ui";

type StockProps={
 store:Store;
 inventory:Inventory;
 onSave:(inventory:Inventory,revision:number)=>void;
};
function StockEditor({store,inventory,onSave,close}:StockProps&{close:()=>void}){
 const [pending,setPending]=useState(false),[error,setError]=useState("");
 const [values,setValues]=useState(()=>new Map(store.products.map(p=>[p.id,String(inventory[p.id]??"")])));
 const changes=store.products.flatMap(p=>{
  const raw=values.get(p.id),quantity=raw?Number(raw):null;
  return quantity===(inventory[p.id]??null)?[]:[{id:p.id,quantity}];
 });
 async function submit(event:React.FormEvent){
  event.preventDefault();
  if(pending||!changes.length)return;
  if(changes.length>150)return setError("يمكن حفظ التغييرات على دفعات، بحد أقصى ١٥٠ منتجًا في الدفعة.");
  setPending(true);setError("");
  try{
   const result=await request("admin",{type:"inventory",revision:store.revision,changes});
   onSave(result.inventory,result.revision);
   close();
  }catch(e){setError((e as Error).message)}finally{setPending(false)}
 }
 return <Modal title="جرد المخزون" close={()=>{if(!pending)close()}}>
  <form className="stock-form" onSubmit={submit}>
   <p className="muted">تُسجّل الكمية المتاحة يدويًا ولا تتغيّر تلقائيًا مع الطلبات. حد التنبيه الافتراضي {lowStockLimit} قطع ويمكن تعديله لكل منتج. يمكن ترك الحقل فارغًا إذا كانت الكمية غير معروفة.</p>
   <fieldset disabled={pending}>
    {store.products.map(p=>{
     const variants=variantSum(p.details?.variants??[])!==undefined;
     const raw=values.get(p.id);
     return <label key={p.id} className="stock-line">
      <img src={p.photo} alt=""/>
      <span><bdi>{p.name}</bdi>{variants&&<small>الكمية من المتغيرات</small>}{!p.shown&&<small>مخفي</small>}{raw&&Number(raw)<=(p.details?.threshold??lowStockLimit)&&<small className="stock-warning">مخزون منخفض</small>}</span>
      <input disabled={variants} title={variants?"تعديل كميات المتغيرات متاح في نموذج المنتج":undefined} type="number" inputMode="numeric" dir="ltr" min="0" step="1" max="9999999" placeholder="—" value={raw}
       aria-label={"كمية "+p.name} onChange={event=>setValues(new Map(values).set(p.id,event.target.value))}/>
     </label>
    })}
   </fieldset>
   <div className="stock-save">
    {error&&<p role="alert" className="error">{error}</p>}
    <button className="primary wide" disabled={pending||!changes.length}><BadgeCheck size={18}/>{pending?"جارٍ الحفظ…":"حفظ الكميات"}</button>
   </div>
  </form>
 </Modal>
}

export function Overview({orders,store,inventory,onSave,busy}:StockProps&{orders:Order[];busy:boolean}){
 const [editing,edit]=useState(false);
 const [today,day]=useState(()=>dateOf(Date.now()));
 useEffect(()=>{
  const timer=setInterval(()=>day(dateOf(Date.now())),30000);
  return ()=>clearInterval(timer);
 },[]);
 const {fresh,sales,waiting}=useMemo(()=>metrics(orders,today),[orders,today]);
 const tracked=store.products.filter(p=>typeof inventory[p.id]==="number");
 const low=tracked.filter(p=>inventory[p.id]<=(p.details?.threshold??lowStockLimit)).length;
 return <section className="order-stats" aria-label="إحصائيات المتجر">
  <div className="metric"><span className="metric-symbol"><ClipboardList/></span>
   <div><h3>الطلبات الجديدة اليوم</h3><strong>{fresh}</strong><small>بتوقيت القاهرة</small></div>
  </div>
  <div className="metric"><span className="metric-symbol"><Wallet/></span>
   <div><h3>إجمالي المبيعات</h3><strong><bdi dir="ltr">{sales.toLocaleString("en-US")}</bdi> <em>ج.م</em></strong><small>المدفوع شامل الشحن</small></div>
  </div>
  <div className="metric"><span className="metric-symbol"><Clock3/></span>
   <div><h3>بانتظار الدفع أو الشحن</h3><strong>{waiting}</strong><small>دون تكرار الطلبات</small></div>
  </div>
  <button className="metric stock-metric" onClick={()=>edit(true)} disabled={busy} aria-label="جرد المخزون" aria-haspopup="dialog">
   <span className="metric-symbol"><Boxes/></span>
   <span><span className="metric-name">منتجات منخفضة المخزون</span>
    <strong>{tracked.length?low:"—"}</strong>
    <small>{tracked.length?"تم جرد "+tracked.length+" من "+store.products.length:"تسجيل الكميات"} <ChevronLeft size={14}/></small>
   </span>
  </button>
  {editing&&<StockEditor store={store} inventory={inventory} onSave={onSave} close={()=>edit(false)}/>}
 </section>
}
