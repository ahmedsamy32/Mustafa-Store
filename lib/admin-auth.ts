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

async function auth(path:string,method:"GET"|"POST",token?:string,credentials?:{email:string;password:string}){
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
