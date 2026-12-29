import {Buffer} from "node:buffer";
import {createHash,randomBytes,scrypt,timingSafeEqual} from "node:crypto";
import {db} from "@/lib/backend";

const production=process.env.NODE_ENV==="production";
const cookieName=production?"__Host-mustafa-customer":"mustafa-customer-dev";
const digest=(token:string)=>createHash("sha256").update(token).digest("hex");

async function derive(password:string,salt:string){
 return new Promise<Buffer>((resolve,reject)=>{
  scrypt(password,Buffer.from(salt,"hex"),32,{N:32768,r:8,p:3,maxmem:64*1024*1024},
   (err,key)=>err?reject(err):resolve(key));
 });
}

export async function passwordHash(password:string){
 const salt=randomBytes(16).toString("hex");
 return "scrypt-v1:"+salt+":"+(await derive(password,salt)).toString("hex");
}

export async function matches(password:string,hash?:string){
 // Perform the same expensive step when there is no matching account.
 const parsed=/^scrypt-v1:([0-9a-f]{32}):([0-9a-f]{64})$/.exec(hash??"");
 const derived=await derive(password,parsed?.[1]??"0".repeat(32));
 return timingSafeEqual(derived,Buffer.from(parsed?.[2]??"0".repeat(64),"hex"))&&!!parsed;
}

function sessionHash(req:Request){
 const prefix=cookieName+"=";
 const token=req.headers.get("cookie")?.split(";").map(s=>s.trim()).find(s=>s.startsWith(prefix))?.slice(prefix.length);
 return token&&/^[0-9a-f]{64}$/.test(token)?digest(token):null;
}


// Only a matching, paid card checkout may clear the cart. The cookie contains
// no order identifier and is bound to the customer's current session.
const paymentCookie=production?"__Host-mustafa-payment":"mustafa-payment-dev";
function marker(req:Request,id:string){
 return digest(sessionHash(req)+":"+id);
}
export function pendingPayment(req:Request,id:string){
 const expected=paymentCookie+"="+marker(req,id);
 return req.headers.get("cookie")?.split(";").some(value=>value.trim()===expected);
}
export function paymentResponse(response:Response,req?:Request,id?:string){
 const value=req&&id?marker(req,id):"";
 response.headers.append("Set-Cookie",paymentCookie+"="+value+"; Path=/; Max-Age="+(value?3600:0)+
  "; HttpOnly; SameSite=Lax"+(production?"; Secure":""));
 return response;
}

export async function customerFor(req:Request){
 const hash=sessionHash(req);
 return hash?db.customerSession(hash):null;
}

export async function signOut(req:Request){
 const hash=sessionHash(req);
 if(hash)await db.endSession(hash);
}

export async function signIn(account:Parameters<typeof db.startSession>[1]){
 const token=randomBytes(32).toString("hex");
 const {name,phone}=await db.startSession(digest(token),account);
 return {customer:{name,phone},token};
}

export function sessionResponse(response:Response,token=""){
 response.headers.set("Set-Cookie",cookieName+"="+token+"; Path=/; Max-Age="+(token?604800:0)+
  "; HttpOnly; SameSite=Lax"+(production?"; Secure":""));
 return response;
}
