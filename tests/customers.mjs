import {registerHooks} from "node:module";
import assert from "node:assert/strict";
import {scryptSync} from "node:crypto";
import {mockAuth} from "./mock-auth.mjs";
import {initial,categoryRows} from "./fixtures.mjs";

process.env.NODE_ENV="production";
globalThis.customerTest={STORE_ADMIN_USER_ID:crypto.randomUUID(),SUPABASE_URL:"https://shop.test",SUPABASE_SECRET_KEY:"sb_secret_test"};
registerHooks({
 resolve(specifier,context,next){
  if(specifier==="cloudflare:workers")return {shortCircuit:true,url:"data:text/javascript,export const env=globalThis.customerTest"};
  if(specifier.startsWith("@/lib/"))return {shortCircuit:true,url:new URL("../"+specifier.slice(2)+".ts",import.meta.url).href};
  if(specifier==="./catalog"||specifier==="./supabase")return next(specifier+".ts",context);
  return next(specifier,context);
 }
});

const customers=await import("../app/api/customer/route.ts");
const {phoneToEmail}=await import("../lib/customer-session.ts");
const admin=await import("../app/api/admin/route.ts");
const orders=await import("../app/api/orders/route.ts");
const wishlist=await import("../app/api/wishlist/route.ts");
const favorites=[];
const tables={mustafa_orders:[]};
globalThis.fetch=async (url,init)=>{
 assert.equal(new URL(url).origin,"https://shop.test");
 return simulate(new Request(url,init));
};
const accounts=[],auth=mockAuth();
let offline=false;
async function simulate(request){
 const url=new URL(request.url),q=url.searchParams;
 const resource=url.pathname.split("/").at(-1);
 const matches=row=>[...q].every(([key,value])=>!value.startsWith("eq.")||String(row[key])===value.slice(3));
 const select=row=>Object.fromEntries(q.get("select").split(",").map(k=>[k,row[k]]));
 const reply=rows=>Response.json(rows);
 if(offline)return Response.json({code:"DB_DOWN"},{status:503});
 if(url.pathname.startsWith("/auth/v1/"))return auth.handle(request);
 if(resource==="mustafa_customers"){
  if(request.method==="GET")return reply(accounts.filter(matches).map(select));
  const value=await request.json();
  assert.equal(value.password_hash,null);
  const account=request.method==="PATCH"?accounts.find(matches):value;
  assert.ok([...auth.users.values()].some(({user})=>user.id===account.id));
  if(request.method==="POST")accounts.push(account);
  Object.assign(account,value,{auth_user_id:account.id});
  return reply([select(account)]);
 }
 if(resource==="mustafa_settings")return reply([{revision:1,data:initial.settings,mustafa_categories:categoryRows(initial.settings)}]);
 if(resource==="mustafa_products")return reply(initial.products.slice(Number(q.get("offset")||0)));
 if(resource==="mustafa_wishlist"){
  if(request.method==="POST"){
   const record=await request.json();
   assert.ok(accounts.some(c=>c.id===record.user_id));
   if(favorites.some(f=>f.user_id===record.user_id&&f.product_id===record.product_id))
    return Response.json({code:"23505"},{status:409});
   favorites.push(record);
   return reply([select(record)]);
  }
  assert.ok(q.has("user_id"));
  const rows=favorites.filter(matches);
  if(request.method==="DELETE"){
   assert.ok(q.has("product_id"));
   for(const item of rows)favorites.splice(favorites.indexOf(item),1);
  }
  return reply(rows.map(select));
 }
 if(resource==="mustafa_orders"){
  const rows=tables.mustafa_orders;
  if(request.method==="POST"){
   const order=await request.json();
   if(rows.some(r=>r.id===order.id))return Response.json({code:"23505"},{status:409});
   order.order_number="MS-"+(1001+rows.length);
   rows.push(order);
   return reply([select(order)]);
  }
  return reply(rows.filter(matches).reverse().slice(0,Number(q.get("limit")??1000)).map(select));
 }
 throw Error("Unexpected resource "+resource);
}

function req(body,cookie="",origin="https://shop.test"){
 return new Request("https://shop.test/api/customer?orders=1",{method:body?"POST":"GET",headers:{
  "content-type":"application/json",origin,cookie},body:body?JSON.stringify(body):undefined});
}
const post=(body,cookie)=>customers.POST(req(body,cookie));
const get=async cookie=>(await customers.GET(req(undefined,cookie))).json();
const cookieOf=response=>response.headers.get("set-cookie").split(";")[0];
const login={action:"login",phone:"01000000000",password:"Fixture-12345"};
const signup={...login,action:"register",name:"عميلة تجريبية",phone:"+٢٠١٠٠٠٠٠٠٠٠٠",confirmation:login.password};
const checkout={revision:1,customer:{name:"عميلة تجريبية",phone:login.phone,address:"عنوان تجريبي",city:"القاهرة",note:"",email:""},
 method:"cod",reference:"",total:700,items:[{id:"gold-0",price:320,count:2}]};
const place=(cookie,extra)=>orders.POST(req({...checkout,id:crypto.randomUUID(),...extra},cookie));

assert.deepEqual(await get(),{customer:null});
assert.equal((await customers.POST(req(signup,"","https://other.test"))).status,403);
assert.equal((await post({...signup,phone:"123"})).status,400);
assert.equal((await post({...signup,confirmation:"Mismatch!"})).status,400);
assert.equal((await post({...signup,password:"short",confirmation:"short"})).status,400);
const guestId=crypto.randomUUID();
const status=(cookie,id)=>orders.GET(new Request("https://shop.test/api/orders"+(id?"?id="+id:""),{headers:{cookie}}));
const list=async cookie=>(await wishlist.GET(req(undefined,cookie))).json();
const save=(cookie,change={})=>wishlist.POST(req({accountId:accounts[0]?.id,productId:"gold-0",saved:true,...change},cookie));
assert.equal((await wishlist.GET(req())).status,401);
assert.equal((await save("")).status,401);
assert.equal((await wishlist.POST(req({},"","https://elsewhere.test"))).status,403);
assert.equal((await status("")).status,401);
// Historical guest orders cannot be looked up or claimed by registering the same phone.
tables.mustafa_orders.push({...checkout,id:guestId,order_number:"MS-1001",customer_id:null,status:"new",payment:"pending"});
assert.equal((await status("",guestId)).status,401);
for(const method of ["cod","instapay","cash","card"]){
 assert.equal((await place("",{method,customer_id:crypto.randomUUID()})).status,401);
}
assert.equal((await place("__Host-mustafa-customer="+"0".repeat(64),{})).status,401);
assert.equal(tables.mustafa_orders.length,1);

for(const input of [signup.phone,login.phone,"(010) 0000-0000","0020 10 0000 0000"])
 assert.equal(phoneToEmail(input),login.phone+"@mustafa-store.example.com");
assert.throws(()=>phoneToEmail("123"));
const created=await post(signup);
assert.equal(created.status,201);
const header=created.headers.get("set-cookie");
assert.match(header,/^__Host-mustafa-customer=[\w.-]+; Path=\/; Max-Age=604(?:800|799); HttpOnly; SameSite=Lax; Secure$/);
const first=cookieOf(created);
const identity=auth.users.get(login.phone+"@mustafa-store.example.com").user;
assert.deepEqual(identity.user_metadata,{phone:login.phone,full_name:signup.name});
assert.equal(accounts[0].password_hash,null);
assert.equal(accounts[0].auth_user_id,identity.id);
const customer={id:identity.id,name:signup.name,phone:login.phone};
const initialResponse=await created.json();
assert.deepEqual(initialResponse.customer,customer);
assert.ok(initialResponse.remaining>0);
assert.doesNotMatch(JSON.stringify(initialResponse)+first,/mustafa-store\.example\.com|access_token|refresh_token|Fixture-/);
assert.deepEqual((await get(first)).customer,customer);
assert.deepEqual((await get(first)).orders,[]);
assert.deepEqual(await get(first.slice(0,-8)+"00000000"),{customer:null});
assert.equal((await status(first,guestId)).status,404);
assert.equal((await status(first)).status,400);
assert.deepEqual((await list(first)).ids,[]);
assert.equal((await save(first,{user_id:crypto.randomUUID()})).status,400);
assert.equal((await save(first,{productId:"missing-id"})).status,404);
assert.equal((await save(first)).status,200);
assert.equal((await save(first)).status,200);
assert.deepEqual((await list(first)).ids,["gold-0"]);
assert.equal(favorites.length,1);
assert.equal((await admin.GET(req(undefined,first))).status,403);
assert.equal((await post({...signup,phone:login.phone})).status,409);
assert.equal(accounts.length,1);
const unknown=await post({...login,phone:"01100000000"});
const wrong=await post({...login,password:"incorrect!"});
assert.equal(unknown.status,401);
assert.equal(wrong.status,401);
assert.deepEqual(await unknown.json(),await wrong.json());

const linked={accountId:customer.id,customer_id:crypto.randomUUID()};
assert.equal((await place("",linked)).status,401);
assert.equal((await place(first,{})).status,409);
assert.equal((await place(first,{...linked,id:guestId})).status,409);
assert.equal((await place(first,{...linked,customer:{...checkout.customer,phone:"01200000000"}})).status,200);
assert.equal(tables.mustafa_orders[1].customer_id,accounts[0].id);
const history=(await get(first)).orders;
assert.equal(history.length,1);
assert.deepEqual(Object.keys(history[0]).sort(),["cod_fee","created","id","items","method","order_number","payment","shipping","status","total"]);
const second=cookieOf(await post({...signup,phone:"01500000000"}));
assert.notEqual(accounts[0].id,accounts[1].id);
assert.deepEqual((await get(second)).orders,[]);
const ownId=tables.mustafa_orders[1].id;
assert.equal(history[0].id,ownId);
assert.equal((await status(first,ownId)).status,200);
assert.equal((await status(second,ownId)).status,404);
assert.equal((await status(second)).status,400);
assert.deepEqual((await list(second)).ids,[]);
assert.equal((await save(second)).status,409);
assert.equal((await save(second,{accountId:accounts[1].id})).status,200);
assert.equal(favorites.length,2);
assert.equal((await save(second,{accountId:accounts[1].id,saved:false})).status,200);
assert.deepEqual((await list(second)).ids,[]);
assert.deepEqual((await list(first)).ids,["gold-0"]);
assert.equal((await place(second,linked)).status,409);
const logout=await post({action:"logout"},first);
assert.match(logout.headers.get("set-cookie"),/Max-Age=0/);
assert.deepEqual(await get(first),{customer:null});
assert.equal((await status(first,ownId)).status,401);
assert.equal((await save(first,{saved:false})).status,401);
assert.equal((await place(first,linked)).status,401);
assert.ok((await get(second)).customer);
const returning=cookieOf(await post(login));
assert.notEqual(returning,first);
assert.deepEqual((await list(returning)).ids,["gold-0"]);
assert.deepEqual((await get(returning)).orders,history);
assert.equal((await get(returning)).customer.id,identity.id);
assert.equal(auth.users.size,2);
assert.ok(auth.events.includes("logout"));
const realNow=Date.now;
const later=realNow()+3610000;
Date.now=()=>later;
const renewed=await customers.GET(req(undefined,returning));
Date.now=realNow;
assert.ok(auth.events.includes("refresh_token"));
assert.deepEqual((await renewed.json()).orders,history);
assert.ok(renewed.headers.get("set-cookie"));
assert.deepEqual((await get(cookieOf(renewed))).customer,customer);
const oldSession=cookieOf(renewed);
const replacement="Updated-Fixture-4567";
const update={action:"password",accountId:customer.id,currentPassword:login.password,newPassword:replacement,confirmation:replacement};
assert.equal((await customers.POST(req(update,oldSession,"https://elsewhere.test"))).status,403);
assert.equal((await post({...update,phone:login.phone},oldSession)).status,400);
assert.equal((await post({...update,newPassword:"tiny"},oldSession)).status,400);
assert.equal((await post(update)).status,401);
assert.equal((await post(update,second)).status,401);
assert.equal((await post({...update,confirmation:"different!"},oldSession)).status,400);
assert.equal((await post({...update,currentPassword:"WrongFixture"},oldSession)).status,400);
const countBefore=auth.sessions.size;
assert.equal((await post({...update,newPassword:"Rejected-Password",confirmation:"Rejected-Password"},oldSession)).status,400);
assert.equal(auth.sessions.size,countBefore);
const changed=await post(update,oldSession);
assert.equal(changed.status,200);
const changedBody=await changed.json();
assert.ok(changedBody.updated&&changedBody.remaining>0);
assert.deepEqual(changedBody.customer,customer);
assert.doesNotMatch(JSON.stringify(changedBody),/Fixture|access_token|password|mustafa-store\.example\.com/);
assert.deepEqual(await get(oldSession),{customer:null});
const newCookie=cookieOf(changed);
assert.deepEqual((await get(newCookie)).orders,history);
assert.deepEqual((await list(newCookie)).ids,["gold-0"]);
assert.equal((await post(login)).status,401);
const sameUser=await post({...login,password:replacement});
assert.equal(sameUser.status,200);
assert.deepEqual((await sameUser.json()).customer,customer);
assert.ok((await get(second)).customer);
assert.equal((await post(update,newCookie)).status,429);
console.log("PASS | current password verification, cross-account guard, fresh session, preserved UID, orders and favorites");
auth.sessions.clear();
const salt="be".repeat(16);
const old={id:crypto.randomUUID(),phone:"01111111111",name:"عميل قديم",
 password_hash:"scrypt-v1:"+salt+":"+scryptSync(login.password,Buffer.from(salt,"hex"),32,{N:32768,r:8,p:3,maxmem:64*1024*1024}).toString("hex")};
accounts.push(old);
const oldLogin={...login,phone:old.phone};
assert.equal((await post({...oldLogin,password:"wrong-old-password"})).status,401);
assert.ok(old.password_hash);
assert.equal(auth.users.has(old.phone+"@mustafa-store.example.com"),false);
const upgraded=await post(oldLogin);
assert.equal(upgraded.status,200);
assert.equal(old.password_hash,null);
assert.equal((await get(cookieOf(upgraded))).customer.id,old.id);
assert.equal(auth.users.get(old.phone+"@mustafa-store.example.com").user.id,old.id);
assert.deepEqual((await get(cookieOf(upgraded))).orders,[]);
console.log("PASS | verified Auth UUID, refresh rotation, invalid cookies and one-time upgrade preserving UUID");
assert.deepEqual(await get(returning),{customer:null});
assert.equal((await place(returning,linked)).status,401);
assert.equal((await status(returning,ownId)).status,401);
assert.equal((await wishlist.GET(req(undefined,returning))).status,401);
offline=true;
assert.equal((await save(returning)).status,503);
const failedSignup=await post({...signup,phone:"01200000000"});
assert.equal(failedSignup.status,503);
assert.equal(failedSignup.headers.get("set-cookie"),null);
const failed=await post(login);
assert.equal(failed.status,503);
assert.equal(failed.headers.get("set-cookie"),null);
assert.equal((await place(returning,linked)).status,503);
assert.equal(tables.mustafa_orders.length,2);
console.log("PASS isolated wishlist, authenticated tracking, customer signup/login, cookies, duplicate numbers, isolation from admin, mandatory login for all payment methods, historical guest orders, checkout, stale sessions, logout and failed writes");
