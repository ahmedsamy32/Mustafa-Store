"use client";
import {useState,useEffect,useRef} from "react";
import {Package,ShoppingBag,Settings2,LayoutGrid,RefreshCw,LockKeyhole,Eye,EyeOff} from "lucide-react";
import {Brand} from "../ui";
import {useStoreAppearance} from "../StoreAppearance";
import {request,numberOf,type Order,type Store} from "@/lib/catalog";
import {Overview} from "./Overview";
import {Orders} from "./Orders";
import type {Inventory} from "@/lib/order-tools";
import "./style.css";
import "./orders.css";

import Products from "./Products";

import Categories from "./Categories";
import StoreSettings from "./StoreSettings";

type LoginMode="supabase"|"gateway"|"unconfigured";
const orderRefreshMs=60_000;

// Publish only a complete snapshot, even when more than one page is needed.
async function readOrders(first?:Order[],signal?:AbortSignal){
 const snapshot=new Map<string,Order>();
 let offset=0;
 for(;;){
  const batch:Order[]=offset===0&&first?first:
   (await request("admin?ordersOnly=1&offset="+offset,undefined,signal)).orders;
  for(const order of batch)snapshot.set(order.id,order);
  if(batch.length<50)return Array.from(snapshot.values());
  offset+=batch.length;
 }
}

function Login({mode,onLogin}:{mode:LoginMode;onLogin:()=>Promise<void>}){
 const {name,logo}=useStoreAppearance();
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
   <a href="/" aria-label="الصفحة الرئيسية"><Brand name={name} logo={logo}/></a>
   <div className="owner-title"><LockKeyhole size={22}/><h1>لوحة إدارة المتجر</h1></div>
   {mode==="supabase"?<>
    <p className="muted">إدارة المنتجات والطلبات تتطلب تسجيل الدخول بحساب المالك.</p>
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
 const {name,logo,apply}=useStoreAppearance();
 const [mode,setMode]=useState<LoginMode|null>(null);
 const [store,load]=useState<Store|null>(null),[orders,list]=useState<Order[]>([]),[error,fail]=useState(""),[working,wait]=useState(false);
 const [refreshing,setRefreshing]=useState(false);
 const busy=working||refreshing;
 const [tab,choose]=useState(0),[saved,notify]=useState("");
 const [edited,setEdited]=useState(false);
 function discardSettings(){
  return tab!==3||!edited||window.confirm("توجد تغييرات غير محفوظة في إعدادات المتجر. هل يتم تجاهلها؟");
 }
 const [inventory,setInventory]=useState<Inventory>({});
 const [refreshFailed,setRefreshFailed]=useState(false);
 const lastRefresh=useRef(0);
 const polling=useRef<AbortController|null>(null);
 function expired(e:unknown){
  const err=e as {status?:number;loginMode?:LoginMode};
  if(err.status!==403)return false;
  load(null);list([]);setInventory({});setMode(err.loginMode??"unconfigured");
  choose(0);notify("");fail("");setRefreshFailed(false);
  return true;
 }
 async function reload(){
  polling.current?.abort();
  fail("");setRefreshing(true);notify("");
  try{
   const r=await request("admin?offset=0");
   const snapshot=await readOrders(r.orders);
   apply(r.store.settings);load(r.store);setMode(r.loginMode);list(snapshot);setInventory(r.inventory);
   lastRefresh.current=Date.now();setRefreshFailed(false);
  }catch(e){
   if(!expired(e))fail((e as Error).message);
  }finally{setRefreshing(false)}
 }
 const watchOrders=!!store&&tab===0&&!busy;
 useEffect(()=>{
  if(!watchOrders)return;
  let timer:number;
  function schedule(){
   window.clearTimeout(timer);
   if(document.hidden||polling.current)return;
   const delay=Math.max(0,lastRefresh.current+orderRefreshMs-Date.now());
   timer=window.setTimeout(refresh,delay);
  }
  async function refresh(){
   if(document.hidden||polling.current)return;
   const controller=new AbortController();
   polling.current=controller;
   lastRefresh.current=Date.now();
   try{
    const next=await readOrders(undefined,controller.signal);
    if(!controller.signal.aborted){list(next);setRefreshFailed(false)}
   }catch(e){
    if(!controller.signal.aborted&&!expired(e))setRefreshFailed(true);
   }finally{
    if(polling.current===controller){
     polling.current=null;
     schedule();
    }
   }
  }
  schedule();
  document.addEventListener("visibilitychange",schedule);
  return ()=>{
   document.removeEventListener("visibilitychange",schedule);
   window.clearTimeout(timer);
   polling.current?.abort();polling.current=null;
  };
 },[watchOrders]);
 async function logout(){
  polling.current?.abort();
  wait(true);fail("");setRefreshFailed(false);
  try{
   await request("admin/session",{action:"logout"});
   load(null);list([]);choose(0);notify("");setInventory({});
  }catch(e){fail((e as Error).message)}finally{wait(false)}
 }
 useEffect(()=>{reload()},[]);
 useEffect(()=>{document.title="لوحة إدارة المتجر | "+name},[name]);
 if(!store){
  if(mode&&!error)return <Login mode={mode} onLogin={()=>reload()}/>;
  return <div className="empty"><LockKeyhole className="stamp"/><h2>لوحة إدارة المتجر</h2>
   <p role="status">{error||"جارٍ التحقق من الحساب…"}</p>
   {error&&<button className="text-button" onClick={()=>reload()}>إعادة المحاولة</button>}
   <p><a href="/">فتح المتجر</a></p></div>;
 }
 const {settings:s}=store;
 return <div className="admin">
 <div className="admin-head pair"><a href="/"><Brand name={name} logo={logo}/></a><div className="owner-actions"><a className="text-button" href="/">عرض المتجر</a>{mode==="supabase"&&<button className="text-button" disabled={busy} onClick={logout}>تسجيل الخروج</button>}</div></div>
 <div className="pair admin-title"><h2>لوحة الإدارة</h2><button className="icon" aria-label="تحديث البيانات" aria-busy={refreshing} onClick={()=>{if(discardSettings())reload()}} disabled={busy}><RefreshCw size={20}/></button></div>
 <Overview store={store} inventory={inventory} busy={busy} orders={orders} onSave={(next,revision)=>{
  setInventory(next);load({...store,revision});fail("");notify("تم حفظ كميات المخزون.");
 }}/>
 <div className="tabs">{["الطلبات","المنتجات","الأقسام","الإعدادات"].map((title,i)=><button key={i} disabled={busy} className={i===tab?"on":""} onClick={()=>{if(i!==tab&&!discardSettings())return;choose(i);notify("");fail("")}}>{[<Package key="o"/>,<ShoppingBag key="p"/>,<LayoutGrid key="c"/>,<Settings2 key="s"/>][i]}{title}</button>)}</div>
 {saved&&<p className="saved" role="status">{saved}</p>}{error&&<p className="error" role="alert">{error}</p>}
 {tab===0&&refreshFailed&&<p className="error" role="status">تعذّر تحديث الطلبات. تظهر آخر بيانات متاحة وستتم إعادة المحاولة تلقائيًا.</p>}
 {tab===0&&<Orders orders={orders} logo={logo} photos={store.orderPhotos} template={s.whatsappTemplate} store={name} change={order=>{
  // A refresh started before this save must never overwrite the saved order.
  polling.current?.abort();
  list(current=>current.map(o=>o.id===order.id?order:o));notify("تم تحديث الطلب رقم "+numberOf(order.id,order.order_number));
 }}/>}
 {tab===1&&<Products store={store} inventory={inventory} busy={busy} updated={(result,message)=>{
  load(result.store);setInventory(result.inventory);fail("");notify(message);
 }}/>}
 {tab===2&&<Categories store={store} disabled={busy} pending={wait} done={result=>{load({...store,...result});fail("");notify("")}}/>}
 {tab===3&&<StoreSettings store={store} onEdit={setEdited} auth={mode==="supabase"} busy={busy} pending={wait} updated={result=>{
  load({...store,...result});fail("");notify("");
 }}/>}
 </div>
}
