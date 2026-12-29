import {Buffer} from "node:buffer";
import {createHash,hkdfSync,scrypt,timingSafeEqual} from "node:crypto";
import {createClient,type AuthError,type Session,type User} from "@supabase/supabase-js";
import {decodeJwt,EncryptJWT,jwtDecrypt} from "jose";
import {env} from "cloudflare:workers";
import {z} from "zod";
import {db,error,json,safe,withDatabase} from "@/lib/backend";
import {cleanMobile,mobile,type CustomerProfile} from "@/lib/catalog";
import {throttle} from "@/lib/request-guards";

const production=process.env.NODE_ENV==="production";
const cookieName=production?"__Host-mustafa-customer":"mustafa-customer-dev";
const paymentCookie=production?"__Host-mustafa-payment":"mustafa-payment-dev";
const lifetime=7*24*3600;
const now=()=>Math.floor(Date.now()/1000);
const unauthorized=()=>error("رقم الموبايل أو كلمة المرور غير صحيحة.",401);
const duplicate=()=>error("الرقم مسجّل بالفعل. يرجى تسجيل الدخول بكلمة المرور.",409);

export function phoneToEmail(value:string){
 const phone=cleanMobile(value);
 if(!mobile.test(phone))throw Error("Invalid mobile");
 return phone+"@mustafa-store.com";
}

// Never share a client between requests. Only the server communicates with Auth.
function client(){
 const url=env.SUPABASE_URL?.trim(),key=env.SUPABASE_SECRET_KEY?.trim();
 if(!url||!key||!/^https:\/\/[a-z0-9.-]+\/?$/i.test(url))throw Error("Auth configuration");
 return createClient(url,key,{
  auth:{persistSession:false,detectSessionInUrl:false,autoRefreshToken:false},
  global:{fetch:(input,options)=>fetch(input,{...options,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)})}
 });
}

function checkError(err:AuthError|null){
 if(err&&(!err.status||err.status>=500||err.status===429))throw Error("Auth unavailable");
}

function ownsIdentity(user:User|null,phone:string){
 return !!user&&user.id!==env.STORE_ADMIN_USER_ID?.trim()&&!!user.email_confirmed_at&&
  user.email===phoneToEmail(phone)&&z.string().uuid().safeParse(user.id).success;
}

// One-time upgrade only. All new passwords are handled by Supabase Auth.
async function legacyMatches(password:string,hash:string){
 const parts=/^scrypt-v1:([0-9a-f]{32}):([0-9a-f]{64})$/.exec(hash);
 if(!parts)return false;
 const key=await new Promise<Buffer>((resolve,reject)=>{
  scrypt(password,Buffer.from(parts[1],"hex"),32,{N:32768,r:8,p:3,maxmem:64*1024*1024},
   (err,result)=>err?reject(err):resolve(result));
 });
 return timingSafeEqual(key,Buffer.from(parts[2],"hex"));
}

function writeCookie(response:Response,name:string,value="",seconds=0){
 response.headers.append("Set-Cookie",name+"="+value+"; Path=/; Max-Age="+seconds+
  "; HttpOnly; SameSite=Lax"+(production?"; Secure":""));
 return response;
}

// A sealed cookie keeps the internal email, access token and refresh token out of the UI.
// The cookie alone is never proof of a live session: Auth verifies each private request.
const cookieSchema=z.object({
 a:z.string().min(1),r:z.string().min(1),exp:z.number().int(),sub:z.string().uuid(),phone:z.string().regex(mobile)
});
type Tokens=z.infer<typeof cookieSchema>;
function cookieKey(){
 const key=env.SUPABASE_SECRET_KEY?.trim();
 if(!key)throw Error("Missing configuration");
 return new Uint8Array(hkdfSync("sha256",key,"mustafa-store","customer-session-v1",32));
}
function readCookie(req:Request,name:string){
 return req.headers.get("cookie")?.split(";").map(s=>s.trim()).find(s=>s.startsWith(name+"="))?.slice(name.length+1);
}
async function readTokens(req:Request){
 const raw=readCookie(req,cookieName);
 if(!raw||raw.length>3950||raw.split(".").length!==5)return null;
 const key=cookieKey();
 try{
  const {payload}=await jwtDecrypt(raw,key,{keyManagementAlgorithms:["dir"],contentEncryptionAlgorithms:["A256GCM"]});
  return cookieSchema.parse(payload);
 }catch{return null}
}
function tokens(session:Session,phone:string,exp=now()+lifetime):Tokens{
 return cookieSchema.parse({a:session.access_token,r:session.refresh_token,sub:session.user.id,phone,exp});
}
async function saveCookie(response:Response,data:Tokens){
 const value=await new EncryptJWT(data).setProtectedHeader({alg:"dir",enc:"A256GCM"}).encrypt(cookieKey());
 if(value.length>3950)throw Error("Session too large");
 return writeCookie(response,cookieName,value,Math.max(0,data.exp-now()));
}
function remaining(t:Tokens){
 return Math.max(0,Math.min(t.exp,decodeJwt(t.a).exp??0)-now())*1000;
}

export async function authenticate(data:{action:"login"|"register";phone:string;password:string;name?:string}){
 const {phone,password}=data;
 const email=phoneToEmail(phone);
 const previous=await db.customerLogin(phone);
 const registering=data.action==="register";
 if(registering&&previous)return duplicate();
 const name=previous?.name??data.name??"";
 const metadata={phone,full_name:name};
 const supabase=client();
 if(previous?.password_hash){
  if(!await legacyMatches(password,previous.password_hash))return unauthorized();
  // Keep the existing UUID. An unrelated identity using the same address cannot claim it.
  const created=await supabase.auth.admin.createUser({id:previous.id,email,password,email_confirm:true,user_metadata:metadata});
  if(created.error&&!["email_exists","user_already_exists"].includes(created.error.code??""))
   throw Error("Upgrade unavailable");
  if(created.data.user&&created.data.user.id!==previous.id)throw Error("Identity conflict");
 }
 const result=registering
  ?await supabase.auth.signUp({email,password,options:{data:metadata}})
  :await supabase.auth.signInWithPassword({email,password});
 const {error:failure,data:{session}}=result;
 if(failure?.status===429)return error("محاولات كثيرة. يرجى الانتظار قليلًا ثم إعادة المحاولة.",429);
 checkError(failure);
 if(failure){
  if(failure.code==="weak_password")return error("يرجى اختيار كلمة مرور أقوى.");
  if(registering&&["email_exists","user_already_exists"].includes(failure.code??""))return duplicate();
  return registering?error("تعذّر إنشاء الحساب. يرجى مراجعة البيانات وإعادة المحاولة."):unauthorized();
 }
 if(!session)throw Error("Immediate sign-in unavailable");
 const verified=await supabase.auth.getUser(session.access_token);
 const user=verified.data.user;
 if(verified.error||!user||!ownsIdentity(user,phone)||session.user.id!==user.id||
    (previous&&previous.id!==user.id)){
  await supabase.auth.signOut({scope:"local"});
  throw Error("Identity mismatch");
 }
 // Recover a profile after an interrupted sign-up. Metadata never determines ownership.
 const displayName=previous||registering?name:String(user.user_metadata?.full_name??"").trim().slice(0,90);
 const customer={id:user.id,name:displayName,phone};
 if(!previous||previous.password_hash)await db.linkCustomer(customer,!!previous);
 const dataCookie=tokens(session,phone);
 return saveCookie(json({customer,remaining:remaining(dataCookie)},registering?201:200),dataCookie);
}

async function restore(req:Request){
 let current=await readTokens(req);
 if(!current)return null;
 const supabase=client();
 const refresh=(decodeJwt(current.a).exp??0)<=now()+30;
 if(refresh){
  const result=await supabase.auth.refreshSession({refresh_token:current.r});
  checkError(result.error);
  const session=result.data.session;
  if(!session||session.user.id!==current.sub)return null;
  current=tokens(session,current.phone,current.exp);
 }
 const verified=await supabase.auth.getUser(current.a);
 checkError(verified.error);
 const user=verified.data.user;
 if(verified.error||!user||user.id!==current.sub||!ownsIdentity(user,current.phone))return null;
 const sid=decodeJwt(current.a).session_id;
 if(typeof sid!=="string"||!sid)return null;
 const customer:CustomerProfile={id:user.id,phone:current.phone,name:String(user.user_metadata?.full_name??"").slice(0,90)};
 return {customer,sid,remaining:remaining(current),renewed:refresh?current:null};
}

type Active=NonNullable<Awaited<ReturnType<typeof restore>>>;
export function withCustomer(scope:"checkout"|"wishlist"|"tracking"|null,handler:(req:Request,session:Active|null)=>Promise<Response>){
 return withDatabase(async req=>{
  if(req.method==="POST"&&!safe(req))return error("طلب غير مسموح.",403);
  if(scope){
   const limited=throttle(req,scope);
   if(limited)return limited;
  }
  const active=await restore(req);
  const response=await handler(req,active);
  return active?.renewed?saveCookie(response,active.renewed):response;
 });
}

type PasswordChange={accountId:string;currentPassword:string;newPassword:string;confirmation:string};
export async function changePassword(req:Request,change:PasswordChange){
 const active=await restore(req);
 if(!active||active.customer.id!==change.accountId)return error("يلزم تسجيل الدخول مجددًا لتغيير كلمة المرور.",401);
 const respond=(r:Response)=>active.renewed?saveCookie(r,active.renewed):r;
 const {currentPassword,newPassword,confirmation}=change;
 if(newPassword!==confirmation)return respond(error("تأكيد كلمة المرور غير مطابق."));
 if(!newPassword.trim()||newPassword===currentPassword)
  return respond(error("يجب أن تختلف كلمة المرور الجديدة عن الحالية وألا تتكوّن من مسافات فقط."));

 // A fresh, user-scoped session verifies the current password before the change.
 const {customer}=active;
 const {auth}=client();
 const login=await auth.signInWithPassword({email:phoneToEmail(customer.phone),password:currentPassword});
 if(login.error?.status===429)return respond(error("محاولات كثيرة. يرجى الانتظار قليلًا ثم إعادة المحاولة.",429));
 checkError(login.error);
 const session=login.data.session;
 if(!session)return respond(error("كلمة المرور الحالية غير صحيحة."));
 let keep=false;
 try{
  if(session.user.id!==customer.id||!ownsIdentity(session.user,customer.phone))
   return respond(error("تغيّر الحساب. يرجى تسجيل الدخول مجددًا.",401));
  const result=await auth.updateUser({password:newPassword,current_password:currentPassword});
  if(result.error){
   if(result.error.status===429)return respond(error("محاولات كثيرة. يرجى الانتظار قليلًا ثم إعادة المحاولة.",429));
   checkError(result.error);
   if(result.error.code==="weak_password")return respond(error("يرجى اختيار كلمة مرور أقوى."));
   if(result.error.code==="same_password")return respond(error("يجب أن تختلف كلمة المرور الجديدة عن الحالية."));
   return respond(error("تعذّر تغيير كلمة المرور. يرجى مراجعة البيانات وإعادة المحاولة."));
  }
  if(result.data.user?.id!==customer.id||!ownsIdentity(result.data.user,customer.phone))
   throw Error("Password change not confirmed");
  const current=tokens(session,customer.phone);
  const revoked=await auth.signOut({scope:"others"}).catch(()=>null);
  const warning=revoked&&!revoked.error?undefined:"تعذّر تأكيد تسجيل الخروج من الأجهزة الأخرى.";
  const resultCookie=await saveCookie(json({updated:true,customer,remaining:remaining(current),warning}),current);
  keep=true;
  return resultCookie;
 }finally{
  if(!keep)await auth.signOut({scope:"local"}).catch(()=>null);
 }
}

export async function signOut(req:Request){
 let failed=false;
 try{
  const current=await readTokens(req);
  if(current){
   const supabase=client();
   const session=await supabase.auth.setSession({access_token:current.a,refresh_token:current.r});
   checkError(session.error);
   if(session.data.session){
    const result=await supabase.auth.signOut({scope:"local"});
    failed=!!result.error;
   }
  }
 }catch{failed=true}
 const response=failed?error("تم تسجيل الخروج من هذا الجهاز، وتعذّر تأكيد إنهاء الجلسة على الخادم.",503):json({customer:null});
 return paymentResponse(writeCookie(response,cookieName));
}

// The verified Auth session ID stays stable when access and refresh tokens rotate.
function marker(sid:string,id:string){
 return createHash("sha256").update(sid+":"+id).digest("hex");
}
export function pendingPayment(req:Request,sid:string,id:string){
 return readCookie(req,paymentCookie)===marker(sid,id);
}
export function paymentResponse(response:Response,sid?:string,id?:string){
 return sid&&id?writeCookie(response,paymentCookie,marker(sid,id),3600):writeCookie(response,paymentCookie);
}
