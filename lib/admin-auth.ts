import {env} from "cloudflare:workers";
import {z} from "zod";

type WithHeaders={headers:Pick<Headers,"get">};
const uid=env.STORE_ADMIN_USER_ID?.trim();
const cookieName=process.env.NODE_ENV==="production"?"__Host-mustafa-admin":"mustafa-admin-dev";
const gatewayEmail=env.STORE_TRUSTED_GATEWAY==="true"?env.STORE_OWNER_EMAIL?.trim().toLowerCase():"";
export const loginMode=uid?"supabase":gatewayEmail?"gateway":"unconfigured";

function tokenFrom(req:WithHeaders){
 const item=req.headers.get("cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith(cookieName+"="));
 const token=item?.slice(cookieName.length+1);
 return token && token.length<=3800 && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)?token:null;
}

function sessionCookie(token:string,seconds:number){
 return cookieName+"="+token+"; Path=/; Max-Age="+seconds+"; HttpOnly; SameSite=Strict"+
  (process.env.NODE_ENV==="production"?"; Secure":"");
}

async function auth(path:string,method:"GET"|"POST"|"PUT",token?:string,credentials?:Record<string,string>){
 const key=env.SUPABASE_SECRET_KEY?.trim();
 const base=env.SUPABASE_URL?.trim();
 if(!key||!base||!/^https:\/\/[a-z0-9.-]+\/?$/i.test(base))throw Error("Auth unavailable");
 const headers:Record<string,string>={apikey:key};
 if(token)headers.Authorization="Bearer "+token;
 if(credentials)headers["Content-Type"]="application/json";
 return fetch(new URL("/auth/v1/"+path,base),{
  method,headers,body:credentials?JSON.stringify(credentials):undefined,
  cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(12000)
 });
}

const identity=z.object({id:z.string().uuid(),email_confirmed_at:z.string().min(1)});
const session=z.object({
 access_token:z.string().max(3800).regex(/^[\w-]+\.[\w-]+\.[\w-]+$/),
 expires_in:z.number().int().positive(),user:identity
});

export async function owner(req:WithHeaders){
 if(!uid){
  // A gateway must strip browser-supplied identity headers before forwarding.
  if(!gatewayEmail)return false;
  const email=req.headers.get("oai-authenticated-user-email");
  return Boolean(req.headers.get("oai-authenticated-user-id") && email && gatewayEmail===email.trim().toLowerCase());
 }
 const token=tokenFrom(req);
 if(!token)return false;
 try{
  const result=await auth("user","GET",token);
  if(!result.ok)return false;
  const user=identity.safeParse(await result.json());
  return user.success && user.data.id===uid;
 }catch{return false}
}

export async function signIn(credentials:{email:string;password:string}){
 if(!uid)return {status:503};
 const r=await auth("token?grant_type=password","POST",undefined,credentials);
 if(!r.ok)return {status:r.status===429?429:r.status===400||r.status===422?401:503};
 const data=session.safeParse(await r.json());
 if(!data.success||data.data.user.id!==uid)return {status:401};
 return {status:200,cookie:sessionCookie(data.data.access_token,Math.min(data.data.expires_in,3600))};
}

export async function signOut(req:WithHeaders){
 const token=tokenFrom(req);
 if(token && uid){
  try{await auth("logout?scope=local","POST",token)}catch{/* Always clear the browser cookie. */}
 }
 return sessionCookie("",0);
}

const profile=identity.extend({email:z.string().email(),new_email:z.string().optional().nullable()});
export async function ownerProfile(req:WithHeaders){
 const token=tokenFrom(req);
 if(!uid||!token)return null;
 const response=await auth("user","GET",token);
 if(response.status===401||response.status===403)return null;
 if(!response.ok)throw Error("Auth unavailable");
 const current=profile.safeParse(await response.json());
 if(!current.success||current.data.id!==uid)return null;
 return {email:current.data.email,pendingEmail:current.data.new_email||undefined};
}

type CredentialsUpdate={currentPassword:string}&({action:"email";email:string}|{action:"password";password:string});
type Changed={ok:true;email:string;pendingEmail?:string;cookie:string}|{ok:false;status:number;error:string};
export async function updateAccount(req:WithHeaders,change:CredentialsUpdate):Promise<Changed>{
 const current=await ownerProfile(req);
 if(!current)return {ok:false,status:403,error:"يلزم تسجيل الدخول بحساب المالك أولًا."};
 if(change.action==="email"&&current.email.toLowerCase()===change.email.toLowerCase())
  return {ok:false,status:400,error:"يجب أن يختلف البريد الإلكتروني الجديد عن الحالي."};
 // The account to reauthenticate comes only from the verified owner session.
 const login=await auth("token?grant_type=password","POST",undefined,{email:current.email,password:change.currentPassword});
 const limited={ok:false as const,status:429,error:"محاولات كثيرة. يرجى الانتظار قليلًا قبل إعادة المحاولة."};
 if(login.status===429)return limited;
 if(!login.ok){
  if([400,401,422].includes(login.status))return {ok:false,status:401,error:"تعذّر التحقق من كلمة المرور الحالية."};
  throw Error("Auth unavailable");
 }
 const verified=session.parse(await login.json());
 const token=verified.access_token;
 let keep=false;
 try{
  if(verified.user.id!==uid)return {ok:false,status:403,error:"تعذّر التحقق من هوية المالك."};
  const body:Record<string,string>=change.action==="email"?{email:change.email}:{password:change.password,current_password:change.currentPassword};
  // Use Supabase's authenticated user endpoint so email confirmation rules still apply.
  const updated=await auth("user","PUT",token,body);
  if(updated.status===429)return limited;
  if(!updated.ok){
   if(updated.status>=500)throw Error("Auth unavailable");
   return {ok:false,status:400,error:change.action==="email"?
    "تعذّر تغيير البريد. يرجى مراجعة العنوان أو التحقق من رسائل التأكيد السابقة.":
    "لم تُقبل كلمة المرور. يرجى اختيار كلمة مرور أقوى ومختلفة عن السابقة."};
  }
  const user=profile.parse(await updated.json());
  if(user.id!==uid)throw Error("Invalid account response");
  if(change.action==="email"&&user.email.toLowerCase()!==change.email.toLowerCase()&&
     user.new_email?.toLowerCase()!==change.email.toLowerCase())
   return {ok:false,status:409,error:"لم تؤكد الخدمة طلب تغيير البريد. يرجى مراجعة العنوان وإعادة المحاولة."};
  keep=true;
  if(token!==tokenFrom(req))await signOut(req);
  return {ok:true,email:user.email,pendingEmail:user.new_email||undefined,
   cookie:sessionCookie(token,Math.min(verified.expires_in,3600))};
 }finally{
  if(!keep&&token!==tokenFrom(req))await auth("logout?scope=local","POST",token).catch(()=>undefined);
 }
}
