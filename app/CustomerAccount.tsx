"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {Modal,OrderProduct} from "./ui";
import {consumeReceipt,OrderTracking} from "./customer-store";
import {ChevronDown,Clock3,Eye,EyeOff,Heart,KeyRound,LogOut,Package,RefreshCw,ShoppingBag,UserRound} from "lucide-react";
import {cleanMobile,digits,methods,mobile,money,numberOf,payments,request,states,type CustomerOrder,type CustomerProfile} from "@/lib/catalog";
import "./customer.css";

type Profile=CustomerProfile|null;

export function useCustomer(){
 const [customer,setCustomer]=useState<Profile>(null);
 const [restoring,loading]=useState(true),[unavailable,fail]=useState(false);
 const [logoutFailed,setLogoutFailed]=useState(false);
 const [expires,setExpires]=useState(0);
 const channel=useRef<BroadcastChannel|null>(null);
 const version=useRef(0);
 const blocked=useRef(false);

 const apply=useCallback((next:Profile,remaining?:number)=>{
  const valid=next?.id&&(remaining===undefined||remaining>0)?next:null;
  setCustomer(valid);loading(false);fail(false);setLogoutFailed(false);
  setExpires(valid&&remaining&&remaining>0?Date.now()+remaining:0);
 },[]);
 const change=useCallback((next:Profile,remaining?:number)=>{
  version.current++;
  apply(next,remaining);
  if(next){
   blocked.current=false;
   // Never send customer details or access tokens between tabs.
   channel.current?.postMessage("session");
  }
 },[apply]);
 const restore=useCallback(async()=>{
  if(document.hidden||blocked.current)return;
  const current=++version.current;
  try{
   const result=await request("customer");
   if(current===version.current)apply(result.customer,result.remaining);
  }catch{
   if(current===version.current){apply(null);fail(true)}
  }
 },[apply]);
 const logout=useCallback(async()=>{
  // Hide private state before the network request. Ignore stale session reads in every tab.
  const current=++version.current;
  blocked.current=true;
  apply(null);loading(true);
  channel.current?.postMessage("logout");
  try{
   await request("customer",{action:"logout"});
   if(current!==version.current)return;
   blocked.current=false;loading(false);
   channel.current?.postMessage("session");
  }catch{
   if(current===version.current){loading(false);setLogoutFailed(true)}
  }
 },[apply]);
 useEffect(()=>{
  if(!expires)return;
  // The server supplies the cookie lifetime. It also checks the active Supabase session.
  const timer=window.setTimeout(()=>{
   apply(null);loading(true);
   void restore();
  },Math.min(2147483647,Math.max(0,expires-Date.now())));
  return ()=>window.clearTimeout(timer);
 },[expires,restore,apply]);
 useEffect(()=>{
  function invalidate(){
   version.current++;
   apply(null);loading(true);
  }
  if(typeof BroadcastChannel!=="undefined"){
   channel.current=new BroadcastChannel("mustafa-session");
   channel.current.onmessage=({data})=>{
    if(data!=="logout"&&data!=="session")return;
    invalidate();
    blocked.current=data==="logout";
    if(blocked.current)loading(false);
    else void restore();
   };
  }
  void restore();
  const onShow=(e:PageTransitionEvent)=>{
   if(e.persisted){blocked.current=false;void restore()}
  };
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
 },[apply,restore]);
 return {customer,change,restoring,unavailable,logout,logoutFailed,reload:()=>{loading(true);void restore()}};
}

type TrackingProps={expire:()=>void;paid:(items:{id:string;count:number}[])=>void};
function MyOrders({profile,expire,paid}:TrackingProps&{profile:CustomerProfile}){
 const [tracking,track]=useState<string|null>(null);
 useEffect(()=>{
  const id=consumeReceipt();
  if(id)track(id);
 },[]);
 const [orders,setOrders]=useState<CustomerOrder[]|null>(null);
 const [failed,fail]=useState(false);
 const [attempt,retry]=useState(0);
 useEffect(()=>{
  let current=true;
  fail(false);
  request("customer?orders=1").then(result=>{
   if(!current)return;
   if(result.customer?.id!==profile.id)return expire();
   setOrders(result.orders);
  }).catch(err=>{
   if(!current)return;
   if(err.status===401)expire();
   else fail(true);
  });
  return ()=>{current=false};
 },[profile.id,attempt,expire]);
 return <section className="customer-orders" aria-label="طلباتي">
  <div className="orders-heading">
   <h2><Package size={22}/>طلباتي</h2>
   <div className="order-shortcuts">
    {!!orders?.length&&<button onClick={()=>track(orders[0].id)}><Clock3 size={16}/>متابعة آخر طلب</button>}
    <button onClick={()=>{setOrders(null);retry(n=>n+1)}} disabled={!orders&&!failed}><RefreshCw size={16}/>تحديث</button>
   </div>
  </div>
  {failed?<p className="error" role="alert">تعذّر تحميل الطلبات. يمكن إعادة المحاولة من زر «تحديث».</p>:
   !orders?<p role="status">جارٍ تحميل الطلبات…</p>:
   !orders.length?<div className="no-purchases">
    <ShoppingBag size={34}/><h3>لا توجد طلبات على هذا الحساب حتى الآن</h3>
    <p>ستظهر هنا تفاصيل كل طلب جديد وحالة الشحن والدفع.</p>
    <a href="/products" className="primary">التسوّق الآن</a>
   </div>:
   <>{orders.length===20&&<small>آخر 20 طلبًا</small>}{orders.map(order=>
    <details className="customer-order" key={order.id}>
     <summary>
      <span><strong dir="ltr">{numberOf(order.id,order.order_number)}</strong><time>{new Date(order.created).toLocaleDateString("ar-EG-u-nu-latn",{timeZone:"Africa/Cairo"})}</time></span>
      <span><b className={"order-status "+order.status}>{states[order.status]}</b><small>{payments[order.payment]}</small></span>
      <bdi>{money(order.total)}</bdi><ChevronDown size={18}/>
     </summary>
     <div className="purchase-lines">
      {order.items.map(item=><div key={item.id}><OrderProduct item={item} quantity/><bdi>{money(item.price*item.count)}</bdi></div>)}
      <div>الشحن<span>{order.shipping?money(order.shipping):"مجاني"}</span></div>
      {!!order.cod_fee&&<div>رسوم الدفع عند الاستلام<span>{money(order.cod_fee)}</span></div>}
      <div>{methods[order.method]}<strong>{money(order.total)}</strong></div>
      <button className="secondary wide track-order" onClick={()=>track(order.id)}><Clock3 size={18}/>متابعة الطلب</button>
     </div>
    </details>)}</>}
  {tracking&&<Modal title="متابعة الطلب" size="center" close={()=>{track(null);retry(n=>n+1)}}>
   <OrderTracking key={tracking} id={tracking} expire={expire} paid={paid}/>
  </Modal>}
 </section>;
}

function Password({name="password",label="كلمة المرور",register=false}:{
 name?:"password"|"confirmation"|"currentPassword"|"newPassword";label?:string;register?:boolean
}){
 const [visible,show]=useState(false);
 return <div className="customer-field">
  <label htmlFor={"customer-"+name}>{label}</label>
  <div>
   <input type={visible?"text":"password"} name={name} id={"customer-"+name} dir="ltr" autoComplete={register?"new-password":"current-password"}
    minLength={8} maxLength={128} required placeholder={register&&name!=="confirmation"?"8 أحرف على الأقل":undefined}/>
   <button type="button" aria-label={(visible?"إخفاء ":"إظهار ")+label} onClick={()=>show(!visible)}>
    {visible?<EyeOff size={19}/>:<Eye size={19}/>}
   </button>
  </div>
 </div>;
}

function ChangePassword({customer,onChange,expire,busy,wait}:Pick<AccountProps,"onChange"|"expire">&{
 customer:CustomerProfile;busy:boolean;wait:(pending:boolean)=>void;
}){
 const [open,expand]=useState(false);
 const [error,fail]=useState(""),[saved,confirm]=useState(false),[warning,warn]=useState("");
 const button=useRef<HTMLButtonElement>(null);
 function toggle(next:boolean){
  expand(next);fail("");confirm(false);warn("");
  if(!next)button.current?.focus();
 }
 async function update(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(busy)return;
  const form=e.currentTarget;
  const data=new FormData(form);
  const currentPassword=String(data.get("currentPassword")??"");
  const newPassword=String(data.get("newPassword")??"");
  const confirmation=String(data.get("confirmation")??"");
  if([currentPassword,newPassword].some(value=>!value.trim()||value.length<8||value.length>128))
   return fail("يجب أن تتكوّن كل من كلمة المرور الحالية والجديدة من 8 إلى 128 حرفًا.");
  if(currentPassword===newPassword)return fail("يجب أن تختلف كلمة المرور الجديدة عن الحالية.");
  if(newPassword!==confirmation)return fail("كلمتا المرور غير متطابقتين.");
  wait(true);fail("");
  try{
   const result=await request("customer",{action:"password",accountId:customer.id,currentPassword,newPassword,confirmation});
   if(!form.isConnected)return;
   if(result.updated!==true||result.customer?.id!==customer.id||!Number.isFinite(result.remaining)||result.remaining<=0)
    return fail("تعذّر تأكيد تغيير كلمة المرور. يرجى تحديث الصفحة للتحقق من الحساب.");
   form.reset();expand(false);confirm(true);warn(typeof result.warning==="string"?result.warning:"");
   onChange(result.customer,result.remaining);
  }catch(err){
   if(!form.isConnected)return;
   const status=(err as {status?:number}).status;
   if(status===401)return expire();
   fail(err instanceof TypeError?"تعذّر الاتصال بالمتجر. يرجى إعادة المحاولة.":(err as Error).message);
  }finally{wait(false)}
 }
 useEffect(()=>{if(saved)button.current?.focus()},[saved]);
 return <>
  <button type="button" ref={button} className="password-toggle" aria-expanded={open} aria-controls={open?"change-password":undefined}
   disabled={busy} onClick={()=>toggle(!open)}>
   <KeyRound size={19}/>تغيير كلمة المرور<ChevronDown size={17}/>
  </button>
  {open&&<form id="change-password" className="customer-password" method="post" noValidate onSubmit={update}>
   <fieldset disabled={busy}>
    <p className="customer-note">بعد الحفظ، يلزم تسجيل الدخول من جديد على الأجهزة الأخرى.</p>
    <Password name="currentPassword" label="كلمة المرور الحالية"/>
    <Password name="newPassword" label="كلمة المرور الجديدة" register/>
    <Password name="confirmation" label="تأكيد كلمة المرور الجديدة" register/>
    {error&&<p className="error" role="alert">{error}</p>}
    <div className="password-actions">
     <button type="submit" className="primary">{busy?"جارٍ الحفظ…":"حفظ كلمة المرور"}</button>
     <button type="button" className="text-button" onClick={()=>toggle(false)}>إلغاء</button>
    </div>
   </fieldset>
  </form>}
  {saved&&<p className="password-success" role="status">تم تغيير كلمة المرور بنجاح.</p>}
  {warning&&<p className="password-warning" role="alert">{warning}</p>}
 </>;
}

type AccountProps=TrackingProps&{
 customer:Profile;onChange:(next:Profile,remaining?:number)=>void;restoring:boolean;unavailable:boolean;reload:()=>void;
 logout:()=>void;logoutFailed:boolean;
 checkout:boolean;cartCount:number;savedCount:number;showBag:()=>void;showSaved:()=>void;
};

export function CustomerAccount({customer,onChange,restoring,unavailable,reload,checkout,cartCount,savedCount,showBag,showSaved,logout,logoutFailed,paid,expire}:AccountProps){
 const [register,setRegister]=useState(false);
 const [busy,wait]=useState(false),[error,fail]=useState("");
 const [number,setNumber]=useState("");
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(busy)return;
  const data=new FormData(e.currentTarget);
  const password=String(data.get("password")??"");
  const confirmation=String(data.get("confirmation")??"");
  const normalized=cleanMobile(number);
  if(!mobile.test(normalized))return fail("يرجى إدخال رقم موبايل مصري صحيح من 11 رقمًا.");
  if(register&&password!==confirmation)return fail("كلمتا المرور غير متطابقتين.");
  await send(register?{action:"register",name:String(data.get("name")??"").trim(),phone:normalized,password,confirmation}:
   {action:"login",phone:normalized,password});
 }
 async function send(payload:Record<string,string>){
  wait(true);fail("");
  try{
   const result=await request("customer",payload);
   if(!result.customer?.id)throw new Error("تعذّر تأكيد تسجيل الدخول.");
   onChange(result.customer,result.remaining);
   setNumber("");setRegister(false);
  }catch(err){fail(err instanceof TypeError?"تعذّر الاتصال بالمتجر. يرجى إعادة المحاولة.":(err as Error).message)}
  finally{wait(false)}
 }
 const alert=error&&<p className="error" role="alert">{error}</p>;
 return <section className="wrap account-page">
  <div className="crumbs"><a href="/">الرئيسية</a> / حسابي</div>
  {restoring?<p role="status" className="account-loading">جارٍ تحميل الحساب…</p>:
   logoutFailed?<div className="error" role="alert">تعذّر تأكيد تسجيل الخروج. <button className="text-button" onClick={logout}>إعادة المحاولة</button></div>:
   unavailable?<div className="error" role="alert">تعذّر التحقق من الحساب. <button className="text-button" onClick={reload}>إعادة المحاولة</button></div>:
   customer?<div className="account-dashboard">
    <section className="customer-profile">
     <div className="customer-summary">
      <span><UserRound size={25}/></span>
      <div><h1 dir="auto">{customer.name||"حسابي"}</h1><bdi dir="ltr">{customer.phone}</bdi></div>
     </div>
     <button onClick={showBag}><ShoppingBag size={19}/>سلة التسوق<bdi>{cartCount}</bdi></button>
     <button onClick={showSaved}><Heart size={19}/>المفضلة<bdi>{savedCount}</bdi></button>
     <ChangePassword key={customer.id} customer={customer} onChange={onChange} expire={expire} busy={busy} wait={wait}/>
     <button disabled={busy} onClick={logout}><LogOut size={19}/>تسجيل الخروج</button>
     {alert}
    </section>
    <MyOrders key={customer.id} profile={customer} expire={expire} paid={paid}/>
   </div>:
   <div className="account-access">
    <div className="customer-panel">
     <h1>{checkout?"إتمام الطلب":"حسابي"}</h1>
     <p className="customer-note">{checkout?"محتويات السلة محفوظة. للمتابعة إلى بيانات التوصيل، يرجى تسجيل الدخول أو إنشاء حساب.":"تسجيل الدخول يتيح متابعة الطلبات وحالة الشحن والدفع."}</p>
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
       {register&&<Password register name="confirmation" label="تأكيد كلمة المرور"/>}
       {register&&<p className="customer-note">الرقم لتسجيل الدخول فقط. لا نرسل رمز تحقق ولا نربط طلبات سابقة بالحساب.</p>}
       {alert}
       <button className="primary wide" type="submit">{busy?"جارٍ التحقق…":register?"إنشاء حسابي":"دخول"}</button>
      </fieldset>
     </form>
     {checkout&&<button className="text-button wide" disabled={busy} onClick={showBag}>مراجعة السلة</button>}
    </div>
    <img src="/images/feature-0.webp" alt=""/>
   </div>}
 </section>;
}
