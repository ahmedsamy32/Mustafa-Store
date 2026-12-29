"use client";
import {useEffect,useState} from "react";
import {Eye,EyeOff,KeyRound,Mail,ShieldCheck} from "lucide-react";
import {digits,request} from "@/lib/catalog";

type Account={email:string;pendingEmail?:string};
function PasswordField({name,label,value,change}:{name:string;label:string;value:string;change:(s:string)=>void}){
 const [shown,show]=useState(false);
 const current=name==="currentPassword";
 return <div className="password-control">
  <label htmlFor={name}>{label}</label>
  <div>
   <input id={name} name={name} type={shown?"text":"password"} value={value} dir="ltr" maxLength={current?1024:128}
    autoComplete={current?"current-password":"new-password"} required={current}
    onChange={e=>change(current?e.target.value:digits(e.target.value))}/>
   <button type="button" aria-label={(shown?"إخفاء ":"إظهار ")+label} aria-pressed={shown} onClick={()=>show(!shown)}>
    {shown?<EyeOff size={17}/>:<Eye size={17}/>}
   </button>
  </div>
 </div>;
}
function Strength({password}:{password:string}){
 const groups=[/\p{Ll}/u,/\p{Lu}/u,/\p{N}/u,/[^\p{L}\p{N}]/u,/\p{Lo}/u].filter(test=>test.test(password)).length;
 const level=!password?0:password.length<8||new Set(password).size<5?1:
  password.length>=14&&groups>=3?4:password.length>=11&&groups>=2?3:2;
 return <div className={"password-meter level-"+level}>
  <div aria-hidden="true">{[1,2,3,4].map(n=><i key={n} className={level>=n?"filled":""}/>)}</div>
  <small aria-live="polite">{["8 أحرف على الأقل","ضعيفة","متوسطة","جيدة","قوية"][level]}</small>
 </div>;
}

export function AdminAccount({busy,pending,success}:{busy:boolean;pending:(v:boolean)=>void;success:(text:string)=>void}){
 const [profile,setProfile]=useState<Account|null>(null);
 const [email,setEmail]=useState(""),[current,setCurrent]=useState(""),[password,setPassword]=useState(""),[confirmation,confirm]=useState("");
 const [issue,fail]=useState(""),[retry,reload]=useState(0);
 useEffect(()=>{
  let mounted=true;
  request("admin/account").then(data=>{if(mounted)setProfile(data)}).catch(e=>{if(mounted)fail(e.message)});
  return ()=>{mounted=false};
 },[retry]);
 async function update(action:"email"|"password"){
  if(busy||!profile)return;
  if(!current)return fail("كلمة المرور الحالية مطلوبة لتأكيد الهوية.");
  if(action==="email"){
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))return fail("يرجى إدخال بريد إلكتروني صحيح.");
  }else{
   if(password.length<8||!password.trim())return fail("الحد الأدنى لكلمة المرور 8 أحرف.");
   if(password!==confirmation)return fail("تأكيد كلمة المرور غير مطابق.");
   if(password===current)return fail("يجب أن تختلف كلمة المرور الجديدة عن الحالية.");
  }
  pending(true);fail("");
  try{
   const change=action==="email"?{action,email:email.trim()}:{action,password,confirmation};
   const account:Account=await request("admin/account",{...change,currentPassword:current});
   setProfile(account);
   if(action==="email")setEmail("");
   setPassword("");confirm("");
   success(action==="password"?"تم تحديث كلمة المرور.":account.pendingEmail?"أُرسل طلب التأكيد. يرجى مراجعة البريد الإلكتروني.":"تم تحديث بريد المالك.");
  }catch(e){fail((e as Error).message)}
  finally{setCurrent("");pending(false)}
 }
 if(!profile)return issue?<div><p role="alert" className="error">{issue}</p><button className="text-button" onClick={()=>{fail("");reload(retry+1)}}>إعادة المحاولة</button></div>:<p role="status">جارٍ تحميل حساب المالك…</p>;
 return <form className="account-form" autoComplete="off" onSubmit={e=>e.preventDefault()}>
  <fieldset disabled={busy}>
   <div className="account-id"><ShieldCheck size={22}/><div><small>حساب المالك الحالي</small><strong dir="ltr">{profile.email}</strong></div></div>
   {profile.pendingEmail&&<p role="status" className="prefs-notice">تغيير البريد إلى <bdi dir="ltr">{profile.pendingEmail}</bdi> بانتظار التأكيد. يرجى مراجعة صندوقي البريد الحالي والجديد.</p>}
   <input type="hidden" autoComplete="username" value={profile.email}/>
   <PasswordField label="كلمة المرور الحالية" name="currentPassword" value={current} change={setCurrent}/>
   <p className="prefs-help">مطلوبة قبل تغيير البريد أو كلمة المرور. تتم المصادقة عبر Supabase Auth.</p>
   <div className="account-mail">
    <label>البريد الإلكتروني الجديد<input name="email" type="email" dir="ltr" value={email} maxLength={254} placeholder="name@example.com" autoComplete="off" onChange={e=>setEmail(e.target.value)}/></label>
    <button type="button" className="secondary" onClick={()=>update("email")}><Mail size={16}/>حفظ البريد الإلكتروني</button>
   </div>
   <div className="prefs-pair">
    <div><PasswordField label="كلمة المرور الجديدة" name="password" value={password} change={setPassword}/><Strength password={password}/></div>
    <div><PasswordField label="تأكيد كلمة المرور الجديدة" name="confirmation" value={confirmation} change={confirm}/>
     {confirmation&&password!==confirmation&&<small className="pwd-warning">كلمتا المرور غير متطابقتين</small>}
    </div>
   </div>
   {issue&&<p role="alert" className="error">{issue}</p>}
   <button type="button" className="primary" onClick={()=>update("password")}><KeyRound size={17}/>{busy?"جارٍ التحقق…":"تحديث بيانات الدخول"}</button>
  </fieldset>
 </form>;
}
