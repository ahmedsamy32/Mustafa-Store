"use client";
import {useState,useEffect} from "react";
import {Package,ShoppingBag,Settings2,LayoutGrid,RefreshCw,LockKeyhole,Eye,EyeOff} from "lucide-react";
import {Brand} from "../ui";
import {governorates,storeName,request,numberOf,type Order,type Store} from "@/lib/catalog";
import {Overview} from "./Overview";
import {Orders} from "./Orders";
import type {Inventory} from "@/lib/order-tools";
import "./style.css";
import "./orders.css";

import Products from "./Products";

import Categories from "./Categories";

type LoginMode="supabase"|"gateway"|"unconfigured";
function Login({mode,onLogin}:{mode:LoginMode;onLogin:()=>Promise<void>}){
 const [pending,setPending]=useState(false),[issue,setIssue]=useState(""),[visible,show]=useState(false);
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(pending)return;
  const form=new FormData(e.currentTarget);
  setIssue("");setPending(true);
  try{
   await request("admin/session",{email:form.get("email"),password:form.get("password")});
   await onLogin();
  }catch(err){setIssue((err as Error).message)}
  finally{setPending(false)}
 }
 return <main className="owner-access">
  <div className="owner-card">
   <a href="/" aria-label="الصفحة الرئيسية"><Brand name={storeName}/></a>
   <div className="owner-title"><LockKeyhole size={22}/><h1>لوحة إدارة المتجر</h1></div>
   {mode==="supabase"?<>
    <p className="muted">سجّل الدخول بحساب المالك لإدارة المنتجات والطلبات.</p>
    <form onSubmit={submit}>
     <label>البريد الإلكتروني<input name="email" type="email" autoComplete="username" dir="ltr" placeholder="name@example.com" maxLength={254} required/></label>
     <label htmlFor="owner-password">كلمة المرور</label>
     <div className="owner-password">
      <input id="owner-password" name="password" type={visible?"text":"password"} autoComplete="current-password" dir="ltr" required maxLength={1024}/>
      <button type="button" className="icon" onClick={()=>show(!visible)} aria-label={visible?"إخفاء كلمة المرور":"إظهار كلمة المرور"}>{visible?<EyeOff size={19}/>:<Eye size={19}/>}</button>
     </div>
     {issue&&<p className="error" role="alert">{issue}</p>}
     <button className="primary wide" disabled={pending}>{pending?"جارٍ تسجيل الدخول…":"تسجيل الدخول"}</button>
    </form>
   </>:mode==="gateway"?<a href="/signin-with-chatgpt?return_to=%2Fadmin" target="_top" className="primary">الدخول بحساب المالك</a>:<p className="muted">لم يكتمل إعداد حساب المالك بعد.</p>}
   <a className="text-button owner-back" href="/">العودة إلى المتجر</a>
  </div>
 </main>;
}

export default function Admin(){
 const [mode,setMode]=useState<LoginMode|null>(null);
 const [store,load]=useState<Store|null>(null),[orders,list]=useState<Order[]>([]),[error,fail]=useState(""),[busy,wait]=useState(false);
 const [tab,choose]=useState(0),[saved,notify]=useState("");
 const [inventory,setInventory]=useState<Inventory>({});
 async function reload(){
  fail("");wait(true);notify("");
  try{
   const r=await request("admin?offset=0");
   // Use a complete snapshot for instant search, totals and export, even past the first 50.
   const snapshot=new Map<string,Order>();
   let batch:Order[]=r.orders,offset=0;
   while(batch.length){
    for(const order of batch)snapshot.set(order.id,order);
    offset+=batch.length;
    if(batch.length<50)break;
    batch=(await request("admin?ordersOnly=1&offset="+offset)).orders;
   }
   load(r.store);setMode(r.loginMode);list(Array.from(snapshot.values()));setInventory(r.inventory);
  }catch(e){
   const err=e as Error & {status?:number;loginMode?:LoginMode};
   if(err.status===403){load(null);list([]);setInventory({});setMode(err.loginMode??"unconfigured")}
   else fail(err.message);
  }finally{wait(false)}
 }
 async function logout(){
  wait(true);fail("");
  try{
   await request("admin/session",{action:"logout"});
   load(null);list([]);choose(0);notify("");setInventory({});
  }catch(e){fail((e as Error).message)}finally{wait(false)}
 }
 useEffect(()=>{reload()},[]);
 useEffect(()=>{document.title="لوحة إدارة المتجر | "+(store?.settings.name??storeName)},[store?.settings.name]);
 if(!store){
  if(mode&&!error)return <Login mode={mode} onLogin={()=>reload()}/>;
  return <div className="empty"><LockKeyhole className="stamp"/><h2>لوحة إدارة المتجر</h2>
   <p role="status">{error||"جارٍ التحقق من الحساب…"}</p>
   {error&&<button className="text-button" onClick={()=>reload()}>إعادة المحاولة</button>}
   <p><a href="/">فتح المتجر</a></p></div>;
 }
 const {settings:s,revision}=store;
 async function save(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(!store)return;
  const data=new FormData(e.currentTarget);
  const shippingRates=Object.fromEntries(governorates.flatMap((region,i)=>{
   const rate=data.get("rate-"+i);
   return rate===""||rate===null?[]:[[region,Number(rate)]];
  }));
  const value={shippingRates,codFee:Number(data.get("codFee")),whatsappTemplate:data.get("whatsappTemplate"),name:data.get("name"),whatsapp:data.get("whatsapp"),shipping:Number(data.get("shipping")),instapay:data.get("instapay"),cash:data.get("cash"),cards:data.has("cards")};
  wait(true);fail("");notify("");
  try{const updated=await request("admin",{type:"settings",value,revision});load({...store,...updated});notify("تم حفظ إعدادات المتجر.")}catch(e){fail((e as Error).message)}finally{wait(false)}
 }
 return <div className="admin">
 <div className="admin-head pair"><a href="/"><Brand name={s.name}/></a><div className="owner-actions"><a className="text-button" href="/">عرض المتجر</a>{mode==="supabase"&&<button className="text-button" disabled={busy} onClick={logout}>تسجيل الخروج</button>}</div></div>
 <div className="pair admin-title"><h2>لوحة الإدارة</h2><button className="icon" aria-label="تحديث البيانات" onClick={()=>reload()} disabled={busy}><RefreshCw size={20}/></button></div>
 <Overview store={store} inventory={inventory} busy={busy} orders={orders} onSave={(next,revision)=>{
  setInventory(next);load({...store,revision});fail("");notify("تم حفظ كميات المخزون.");
 }}/>
 <div className="tabs">{["الطلبات","المنتجات","الأقسام","الإعدادات"].map((title,i)=><button key={i} disabled={busy} className={i===tab?"on":""} onClick={()=>{choose(i);notify("");fail("")}}>{[<Package key="o"/>,<ShoppingBag key="p"/>,<LayoutGrid key="c"/>,<Settings2 key="s"/>][i]}{title}</button>)}</div>
 {saved&&<p className="saved" role="status">{saved}</p>}{error&&<p className="error" role="alert">{error}</p>}
 {tab===0&&<Orders orders={orders} photos={store.orderPhotos} template={s.whatsappTemplate} store={s.name} change={order=>{
  list(current=>current.map(o=>o.id===order.id?order:o));notify("تم تحديث الطلب رقم "+numberOf(order.id,order.order_number));
 }}/>}
 {tab===1&&<Products store={store} inventory={inventory} busy={busy} updated={(result,message)=>{
  load(result.store);setInventory(result.inventory);fail("");notify(message);
 }}/>}
 {tab===2&&<Categories store={store} disabled={busy} pending={wait} done={result=>{load({...store,...result});fail("");notify("")}}/>}
 {tab===3&&<form className="settings" onSubmit={save} key={revision}>
 <h3>بيانات المتجر</h3>
 <label>الاسم الظاهر في المتجر<input name="name" dir="auto" defaultValue={s.name} maxLength={36} required/></label>
 <div className="split"><label>واتساب للتواصل<input type="tel" dir="ltr" name="whatsapp" defaultValue={s.whatsapp} placeholder="01XXXXXXXXX"/></label>
 <label>شحن الطلب بالجنيه<input name="shipping" type="number" required min={0} max={5000} defaultValue={s.shipping}/></label></div>
 <details className="shipping-rates"><summary>أسعار الشحن حسب المحافظة</summary>
  <p className="muted">اترك السعر فارغًا لتطبيق الشحن الأساسي. اكتب صفرًا للشحن المجاني.</p>
  <div className="rate-fields">{governorates.map((region,i)=><label key={region}>{region}<input type="number" name={"rate-"+i} defaultValue={s.shippingRates?.[region]} min={0} max={5000} placeholder="السعر الأساسي"/></label>)}</div>
 </details>
 <div className="split">
  <label>رسوم الدفع عند الاستلام بالجنيه<input name="codFee" type="number" min={0} max={5000} defaultValue={s.codFee??0}/></label>
  <label>قالب رسالة واتساب<textarea name="whatsappTemplate" rows={3} maxLength={600} defaultValue={s.whatsappTemplate} placeholder="اتركه فارغًا للرسالة الافتراضية"/></label>
 </div>
 <p className="muted">يمكنك استخدام <bdi dir="ltr">{"{name}"}</bdi> للاسم و<bdi dir="ltr">{"{order}"}</bdi> لرقم الطلب و<bdi dir="ltr">{"{status}"}</bdi> للحالة.</p>
 <h3>الدفع والتحويلات</h3><p className="muted">الدفع عند الاستلام متاح دائمًا. اترك أي حقل فارغًا لإخفاء وسيلة التحويل. بيانات الاستلام هتظهر للعملاء، واحتساب المبلغ كمدفوع بيتم بعد مراجعتك.</p>
 <div className="split"><label>إنستا باي<input dir="ltr" name="instapay" placeholder="name@instapay" defaultValue={s.instapay}/></label><label>فودافون كاش<input type="tel" dir="ltr" name="cash" placeholder="01XXXXXXXXX" defaultValue={s.cash}/></label></div>
 <label className="checklabel"><input type="checkbox" name="cards" defaultChecked={s.cards&&store.cardReady} disabled={!store.cardReady}/>قبول البطاقات من خلال Paymob</label>
 {!store.cardReady&&<p className="muted">الدفع بالبطاقة متوقف لحين ربط حساب التاجر وإعداد رابط عام لاستقبال إشعارات الدفع. مفاتيح الدفع تُحفظ على الخادم فقط.</p>}
 <button className="primary" disabled={busy}>{busy?"جارٍ الحفظ…":"حفظ الإعدادات"}</button>
 </form>}

 </div>
}
