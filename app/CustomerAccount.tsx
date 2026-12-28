"use client";
import {useEffect,useRef,useState} from "react";
import {Eye,EyeOff,LogOut,Package,UserRound} from "lucide-react";
import {digits,methods,mobile,money,payments,phone,request,states,type CustomerOrder,type CustomerProfile} from "@/lib/catalog";
import "./customer.css";

type Profile=CustomerProfile|null;

export function useCustomer(){
 const [customer,setCustomer]=useState<Profile>(null);
 const version=useRef(0);
 function change(next:Profile){
  version.current++;
  setCustomer(next);
 }
 useEffect(()=>{
  async function restore(){
   if(document.hidden)return;
   const current=++version.current;
   try{
    const result=await request("customer");
    if(current===version.current)setCustomer(result.customer);
   }catch{
    // Keep the current form intact. Checkout will validate the session again.
   }
  }
  restore();
  const onShow=(e:PageTransitionEvent)=>{if(e.persisted)restore()};
  window.addEventListener("pageshow",onShow);
  document.addEventListener("visibilitychange",restore);
  return ()=>{
   version.current++;
   window.removeEventListener("pageshow",onShow);
   document.removeEventListener("visibilitychange",restore);
  };
 },[]);
 return {customer,change};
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
 return <section className="customer-orders">
  <h3><Package size={19}/>طلباتي</h3>
  {failed?<p role="alert">تعذّر تحميل الطلبات. <button className="text-button" onClick={()=>retry(n=>n+1)}>إعادة المحاولة</button></p>:
   !orders?<p role="status">جارٍ تحميل الطلبات…</p>:
   !orders.length?<p>هنا هتلاقي الطلبات اللي بتعمليها وأنتِ مسجّلة الدخول.</p>:
   <>{orders.length===20&&<small>آخر 20 طلبًا</small>}{orders.map((order,i)=>
    <div className="customer-order" key={order.order_number||i}>
     <div><strong dir="ltr">{order.order_number||"—"}</strong><time>{new Date(order.created).toLocaleDateString("ar-EG-u-nu-latn")}</time></div>
     <div><b>{states[order.status]}</b><bdi>{money(order.total)}</bdi></div>
     <small>{methods[order.method]} · {payments[order.payment]}</small>
    </div>)}</>}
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

export function CustomerAccount({customer,onChange,back}:{customer:Profile;onChange:(next:Profile)=>void;back?:()=>void}){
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
   if(result.customer)back?.();
  }catch(err){fail(err instanceof TypeError?"تعذّر الاتصال بالمتجر. حاولي مرة أخرى.":(err as Error).message)}
  finally{wait(false)}
 }
 const alert=error&&<p className="error" role="alert">{error}</p>;
 return <div className="customer-panel pad">
  {customer?<><div className="customer-summary">
    <span><UserRound size={23}/></span><div><strong dir="auto">{customer.name||"حسابي"}</strong><div dir="ltr">{customer.phone}</div></div>
    <button disabled={busy} onClick={()=>send({action:"logout"})}><LogOut size={17}/>تسجيل الخروج</button>
   </div>{alert}
   {back&&<button className="primary wide" onClick={back} disabled={busy}>العودة للسلة</button>}
   <MyOrders key={customer.phone} profile={customer} onChange={onChange}/>
  </>:<>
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
   {back&&<button className="text-button wide" disabled={busy} onClick={back}>العودة للسلة والشراء كضيفة</button>}
  </>}
 </div>;
}
