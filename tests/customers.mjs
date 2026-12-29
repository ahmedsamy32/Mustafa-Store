import {registerHooks} from "node:module";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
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
const admin=await import("../app/api/admin/route.ts");
const orders=await import("../app/api/orders/route.ts");
const wishlist=await import("../app/api/wishlist/route.ts");
const favorites=[];
const tables={mustafa_orders:[]};
globalThis.fetch=async (url,init)=>{
 assert.equal(new URL(url).origin,"https://shop.test");
 return simulate(new Request(url,init));
};
const accounts=[],sessions=new Map();
let offline=false;
async function simulate(request){
 const url=new URL(request.url),q=url.searchParams;
 const resource=url.pathname.split("/").at(-1);
 const matches=row=>[...q].every(([key,value])=>!value.startsWith("eq.")||String(row[key])===value.slice(3));
 const select=row=>Object.fromEntries(q.get("select").split(",").map(k=>[k,row[k]]));
 const reply=rows=>Response.json(rows);
 if(offline)return Response.json({code:"DB_DOWN"},{status:503});
 if(resource==="mustafa_customers")return reply(accounts.filter(matches).map(select));
 if(resource==="mustafa_start_session"){
  const {p_token_hash,p_customer_id,p_name,p_phone,p_password_hash}=await request.json();
  let customer=accounts.find(c=>c.id===p_customer_id);
  if(!p_customer_id){
   if(accounts.some(c=>c.phone===p_phone))return Response.json({code:"23505"},{status:409});
   customer={id:crypto.randomUUID(),phone:p_phone,name:p_name,password_hash:p_password_hash};
   accounts.push(customer);
  }
  assert.match(p_token_hash,/^[0-9a-f]{64}$/);
  sessions.set(p_token_hash,{customer,expires:Date.now()+604800000});
  const {id,phone,name}=customer;
  return reply([{id,phone,name}]);
 }
 if(resource==="mustafa_customer_sessions"){
  const hash=q.get("token_hash").slice(3),session=sessions.get(hash);
  if(request.method==="DELETE"){sessions.delete(hash);return reply([])}
  assert.match(q.get("expires_at"),/^gt\./);
  return reply(!session||session.expires<=Date.parse(q.get("expires_at").slice(3))?[]:[{mustafa_customers:session.customer}]);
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
const save=(cookie,change={})=>wishlist.POST(req({accountPhone:login.phone,productId:"gold-0",saved:true,...change},cookie));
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

const created=await post(signup);
assert.equal(created.status,201);
const header=created.headers.get("set-cookie");
assert.match(header,/^__Host-mustafa-customer=[0-9a-f]{64}; Path=\/; Max-Age=604800; HttpOnly; SameSite=Lax; Secure$/);
const first=cookieOf(created),token=first.split("=")[1];
assert.ok(sessions.has(createHash("sha256").update(token).digest("hex")));
assert.equal(sessions.has(token),false);
assert.match(accounts[0].password_hash,/^scrypt-v1:[0-9a-f]{32}:[0-9a-f]{64}$/);
const customer={name:signup.name,phone:login.phone};
assert.deepEqual(await created.json(),{customer});
assert.deepEqual(await get(first),{customer,orders:[]});
assert.equal((await status(first,guestId)).status,404);
assert.equal((await (await status(first)).json()).latest,null);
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

const linked={accountPhone:customer.phone,customer_id:crypto.randomUUID()};
assert.equal((await place("",linked)).status,401);
assert.equal((await place(first,{})).status,409);
assert.equal((await place(first,{...linked,id:guestId})).status,409);
assert.equal((await place(first,{...linked,customer:{...checkout.customer,phone:"01200000000"}})).status,200);
assert.equal(tables.mustafa_orders[1].customer_id,accounts[0].id);
const history=(await get(first)).orders;
assert.equal(history.length,1);
assert.deepEqual(Object.keys(history[0]).sort(),["cod_fee","created","items","method","order_number","payment","shipping","status","total"]);
const second=cookieOf(await post({...signup,phone:"01500000000"}));
assert.notEqual(accounts[0].password_hash,accounts[1].password_hash);
assert.deepEqual((await get(second)).orders,[]);
const ownId=tables.mustafa_orders[1].id;
assert.equal((await (await status(first)).json()).latest,ownId);
assert.equal((await status(first,ownId)).status,200);
assert.equal((await status(second,ownId)).status,404);
assert.equal((await (await status(second)).json()).latest,null);
assert.deepEqual((await list(second)).ids,[]);
assert.equal((await save(second)).status,409);
assert.equal((await save(second,{accountPhone:"01500000000"})).status,200);
assert.equal(favorites.length,2);
assert.equal((await save(second,{accountPhone:"01500000000",saved:false})).status,200);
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
for(const session of sessions.values())session.expires=0;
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
