"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {OrderProduct} from "./ui";
import {ChevronDown,Eye,EyeOff,Heart,LogOut,Package,RefreshCw,ShoppingBag,UserRound} from "lucide-react";
import {digits,methods,mobile,money,payments,phone,request,states,type CustomerOrder,type CustomerProfile} from "@/lib/catalog";
import "./customer.css";

type Profile=CustomerProfile|null;

export function useCustomer(){
 const [customer,setCustomer]=useState<Profile>(null);
 const [restoring,loading]=useState(true),[unavailable,fail]=useState(false);
 const [attempt,retry]=useState(0);
 const version=useRef(0);
 const [expires,setExpires]=useState(0);
 useEffect(()=>{
  if(!expires)return;
  const timer=window.setTimeout(()=>{
   version.current++;
   setCustomer(null);setExpires(0);
  },Math.max(0,expires-Date.now()));
  return ()=>window.clearTimeout(timer);
 },[expires]);
 const channel=useRef<BroadcastChannel|null>(null);
 const change=useCallback((next:Profile)=>{
  version.current++;
  setCustomer(next);loading(false);fail(false);
  setExpires(next?Date.now()+7*24*60*60*1000:0);
  // Only signal a session change. Never send customer details between tabs.
  channel.current?.postMessage("session");
 },[]);
 useEffect(()=>{
  async function restore(){
   if(document.hidden)return;
   const current=++version.current;
   try{
    const result=await request("customer");
    if(current===version.current){
     setCustomer(result.customer);
     setExpires(result.customer&&Number.isFinite(result.remaining)?Date.now()+result.remaining:0);
     fail(false);
    }
   }catch{
    if(current===version.current){setCustomer(null);setExpires(0);fail(true)}
   }finally{
    if(current===version.current)loading(false);
   }
  }
  function invalidate(){
   version.current++;
   setCustomer(null);setExpires(0);loading(true);
  }
  if(typeof BroadcastChannel!=="undefined"){
   channel.current=new BroadcastChannel("mustafa-session");
   channel.current.onmessage=()=>{invalidate();restore()};
  }
  restore();
  const onShow=(e:PageTransitionEvent)=>{if(e.persisted)restore()};
  window.addEventListener("pagehide",invalidate);
  window.addEventListener("pageshow",onShow);
  document.addEventListener("visibilitychange",restore);
  return ()=>{
   version.current++;
   channel.current?.close();channel.current=null;
   window.removeEventListener("pagehide",invalidate);
   window.removeEventListener("pageshow",onShow);
   document.removeEventListener("visibilitychange",restore);
  };
 },[attempt]);
 return {customer,change,restoring,unavailable,reload:()=>{loading(true);retry(n=>n+1)}};
}

function MyOrders({profile,onChange}:{profile:CustomerProfile;onChange:(value:Profile)=>void}){
 const [orders,setOrders]=useState<CustomerOrder[]|null>(null);
 const [failed,fail]=useState(false);
 const [attempt,retry]=useState(0);
 const change=useRef(onChange);
 change.current=onChange;
 useEffect(()=>{
  let current=true;
  fail(false);
  request("customer?orders=1").then(result=>{
   if(!current)return;
   if(result.customer?.phone!==profile.phone)return change.current(result.customer);
   setOrders(result.orders);
  }).catch(()=>{if(current)fail(true)});
  return ()=>{current=false};
 },[profile.phone,attempt]);
 return <section className="customer-orders" aria-label="طلباتي">
  <div className="orders-heading">
   <h2><Package size={22}/>طلباتي</h2>
   <button onClick={()=>{setOrders(null);retry(n=>n+1)}} disabled={!orders&&!failed}><RefreshCw size={16}/>تحديث</button>
  </div>
  {failed?<p className="error" role="alert">تعذّر تحميل الطلبات. اضغطي على «تحديث» للمحاولة مرة أخرى.</p>:
   !orders?<p role="status">جارٍ تحميل الطلبات…</p>:
   !orders.length?<div className="no-purchases">
    <ShoppingBag size={34}/><h3>ما عندكيش طلبات على الحساب لسه</h3>
    <p>هنا هتلاقي تفاصيل كل طلب جديد وحالة الشحن والدفع.</p>
    <a href="/products" className="primary">تسوّقي الآن</a>
   </div>:
   <>{orders.length===20&&<small>آخر 20 طلبًا</small>}{orders.map((order,i)=>
    <details className="customer-order" key={order.order_number||i}>
     <summary>
      <span><strong dir="ltr">{order.order_number||"—"}</strong><time>{new Date(order.created).toLocaleDateString("ar-EG-u-nu-latn",{timeZone:"Africa/Cairo"})}</time></span>
      <span><b className={"order-status "+order.status}>{states[order.status]}</b><small>{payments[order.payment]}</small></span>
      <bdi>{money(order.total)}</bdi><ChevronDown size={18}/>
     </summary>
     <div className="purchase-lines">
      {order.items.map(item=><div key={item.id}><OrderProduct item={item} quantity/><bdi>{money(item.price*item.count)}</bdi></div>)}
      <div>الشحن<span>{order.shipping?money(order.shipping):"مجاني"}</span></div>
      {!!order.cod_fee&&<div>رسوم الدفع عند الاستلام<span>{money(order.cod_fee)}</span></div>}
      <div>{methods[order.method]}<strong>{money(order.total)}</strong></div>
     </div>
    </details>)}</>}
 </section>;
}

function Password({confirm=false,register}:{confirm?:boolean;register:boolean}){
 const [visible,show]=useState(false);
 const name=confirm?"confirmation":"password";
 return <div className="customer-field">
  <label htmlFor={"customer-"+name}>{confirm?"تأكيد كلمة المرور":"كلمة المرور"}</label>
  <div>
   <input type={visible?"text":"password"} name={name} id={"customer-"+name} dir="ltr" autoComplete={register?"new-password":"current-password"}
    minLength={8} maxLength={128} required placeholder={register&&!confirm?"8 أحرف على الأقل":undefined}/>
   <button type="button" aria-label={(visible?"إخفاء ":"إظهار ")+(confirm?"تأكيد كلمة المرور":"كلمة المرور")} onClick={()=>show(!visible)}>
    {visible?<EyeOff size={19}/>:<Eye size={19}/>}
   </button>
  </div>
 </div>;
}

type AccountProps={
 customer:Profile;onChange:(next:Profile)=>void;restoring:boolean;unavailable:boolean;reload:()=>void;
 checkout:boolean;cartCount:number;savedCount:number;showBag:()=>void;showSaved:()=>void;
};

export function CustomerAccount({customer,onChange,restoring,unavailable,reload,checkout,cartCount,savedCount,showBag,showSaved}:AccountProps){
 const [register,setRegister]=useState(false);
 const [busy,wait]=useState(false),[error,fail]=useState("");
 const [number,setNumber]=useState("");
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(busy)return;
  const data=new FormData(e.currentTarget);
  const password=String(data.get("password")??"");
  const confirmation=String(data.get("confirmation")??"");
  const normalized=phone(number);
  if(!mobile.test(normalized))return fail("أدخلي رقم موبايل مصري صحيح من 11 رقمًا.");
  if(register&&password!==confirmation)return fail("كلمتا المرور غير متطابقتين.");
  await send(register?{action:"register",name:String(data.get("name")??"").trim(),phone:normalized,password,confirmation}:
   {action:"login",phone:normalized,password});
 }
 async function send(payload:Record<string,string>){
  wait(true);fail("");
  try{
   const result=await request("customer",payload);
   if(payload.action!=="logout"&&!result.customer)throw new Error("تعذّر تأكيد تسجيل الدخول.");
   onChange(result.customer);
   setNumber("");setRegister(false);
  }catch(err){fail(err instanceof TypeError?"تعذّر الاتصال بالمتجر. حاولي مرة أخرى.":(err as Error).message)}
  finally{wait(false)}
 }
 const alert=error&&<p className="error" role="alert">{error}</p>;
 return <section className="wrap account-page">
  <div className="crumbs"><a href="/">الرئيسية</a> / حسابي</div>
  {restoring?<p role="status" className="account-loading">جارٍ تحميل حسابكِ…</p>:
   unavailable?<div className="error" role="alert">تعذّر التحقق من الحساب. <button className="text-button" onClick={reload}>إعادة المحاولة</button></div>:
   customer?<div className="account-dashboard">
    <section className="customer-profile">
     <div className="customer-summary">
      <span><UserRound size={25}/></span>
      <div><h1 dir="auto">{customer.name||"حسابي"}</h1><bdi dir="ltr">{customer.phone}</bdi></div>
     </div>
     <button onClick={showBag}><ShoppingBag size={19}/>سلة التسوق<bdi>{cartCount}</bdi></button>
     <button onClick={showSaved}><Heart size={19}/>المفضلة<bdi>{savedCount}</bdi></button>
     <button disabled={busy} onClick={()=>send({action:"logout"})}><LogOut size={19}/>{busy?"جارٍ الخروج…":"تسجيل الخروج"}</button>
     {alert}
    </section>
    <MyOrders key={customer.phone} profile={customer} onChange={onChange}/>
   </div>:
   <div className="account-access">
    <div className="customer-panel">
     <h1>{checkout?"إتمام الطلب":"حسابي"}</h1>
     <p className="customer-note">{checkout?"سلتكِ محفوظة. سجّلي الدخول أو أنشئي حسابًا للمتابعة إلى بيانات التوصيل.":"سجّلي الدخول لمتابعة طلباتكِ وحالة الشحن والدفع."}</p>
     <div className="customer-tabs">
      {[false,true].map(mode=><button key={String(mode)} aria-pressed={register===mode} disabled={busy}
       onClick={()=>{setRegister(mode);fail("")}}>{mode?"إنشاء حساب":"تسجيل الدخول"}</button>)}
     </div>
     <form key={String(register)} method="post" onSubmit={submit}>
      <fieldset disabled={busy}>
       {register&&<label>الاسم (اختياري)<input name="name" autoComplete="name" maxLength={90}/></label>}
       <label>رقم الموبايل<input type="tel" dir="ltr" name="phone" required autoComplete="username"
        placeholder="01XXXXXXXXX" maxLength={24} value={number} onChange={e=>setNumber(digits(e.target.value))}/></label>
       <Password register={register}/>
       {register&&<Password register confirm/>}
       {register&&<p className="customer-note">الرقم للدخول فقط. مش هنبعت كود تحقق، ومش هنربط طلبات سابقة بالحساب.</p>}
       {alert}
       <button className="primary wide" type="submit">{busy?"لحظة من فضلك…":register?"إنشاء حسابي":"دخول"}</button>
      </fieldset>
     </form>
     {checkout&&<button className="text-button wide" disabled={busy} onClick={showBag}>مراجعة السلة</button>}
    </div>
    <img src="/images/feature-0.webp" alt=""/>
   </div>}
 </section>;
}
