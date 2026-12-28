import {registerHooks} from "node:module";
import assert from "node:assert/strict";
import {initial,categoryRows} from "./fixtures.mjs";

process.env.NODE_ENV="production";
const ownerId=crypto.randomUUID(), otherId=crypto.randomUUID();
globalThis.mockAuthEnv={
 STORE_ADMIN_USER_ID:ownerId,
 STORE_OWNER_EMAIL:"owner@example.test",
 SUPABASE_URL:"https://auth.example.test",
 SUPABASE_SECRET_KEY:"example-test-key"
};
registerHooks({resolve(specifier,context,next){
 if(specifier==="cloudflare:workers")return {shortCircuit:true,url:"data:text/javascript,export const env=globalThis.mockAuthEnv"};
 if(specifier.startsWith("@/lib/"))return {shortCircuit:true,url:new URL("../"+specifier.slice(2)+".ts",import.meta.url).href};
 if(["./catalog","./supabase"].includes(specifier))return next(specifier+".ts",context);
 return next(specifier,context);
}});
const savedOwnerId=globalThis.mockAuthEnv.STORE_ADMIN_USER_ID;
delete globalThis.mockAuthEnv.STORE_ADMIN_USER_ID;
const disabled=await import("../lib/admin-auth.ts?gateway-disabled");
assert.equal(disabled.loginMode,"unconfigured");
assert.equal(await disabled.owner({headers:new Headers({"oai-authenticated-user-id":"test","oai-authenticated-user-email":"owner@example.test"})}),false);
globalThis.mockAuthEnv.STORE_ADMIN_USER_ID=savedOwnerId;
const login=await import("../app/api/admin/session/route.ts");
const admin=await import("../app/api/admin/route.ts");
const shop=await import("../app/api/shop/route.ts");
const upload=await import("../app/api/upload/route.ts");
const origin="https://store.example.test";
const access="test.owner.session",refresh="test-only-refresh";
let expired=false,loggedOut=false,reads=0;
const user=id=>({id,email_confirmed_at:"2026-01-01T00:00:00.000Z"});
globalThis.fetch=async(input,init)=>{
 const url=new URL(input);
 assert.equal(url.origin,"https://auth.example.test");
 assert.equal(init.headers.apikey,"example-test-key");
 assert.equal(init.redirect,"manual");
 assert.equal(init.cache,"no-store");
 const current=init.headers.Authorization==="Bearer "+access;
 if(url.pathname==="/auth/v1/token"){
  assert.equal(init.method,"POST");
  assert.equal(url.searchParams.get("grant_type"),"password");
  const {email,password}=JSON.parse(init.body);
  if(password==="fail")return Response.json({},{status:400});
  if(password==="limit")return Response.json({},{status:429});
  return Response.json({user:user(email==="owner@example.test"?ownerId:otherId),access_token:access,refresh_token:refresh,expires_in:3600});
 }
 if(url.pathname==="/auth/v1/user"){
  if(expired)return Response.json({},{status:401});
  return Response.json(user(current?ownerId:otherId));
 }
 if(url.pathname==="/auth/v1/logout"){
  assert.equal(url.search,"?scope=local");
  assert.ok(current); loggedOut=true;
  return new Response(null,{status:204});
 }
 reads++;
 if(url.pathname==="/rest/v1/mustafa_settings")return Response.json([{data:initial.settings,revision:1,mustafa_categories:categoryRows(initial.settings)}]);
 if(url.pathname==="/rest/v1/mustafa_products")return Response.json(url.searchParams.get("offset")==="0"?initial.products:[]);
 if(url.pathname==="/rest/v1/mustafa_orders")return Response.json([]);
 throw Error("Unexpected request");
};
const make=(body,cookie="",source=origin)=>new Request(origin+"/api/admin",{
 method:body?"POST":"GET",
 headers:{"Content-Type":"application/json",Origin:source,Cookie:cookie,
  "oai-authenticated-user-id":"ignored","oai-authenticated-user-email":"owner@example.test"},
 body:body&&JSON.stringify(body)
});
const {safe}=await import("../lib/backend.ts");
const localRequest=(origin,host)=>new Request("http://localhost:5173/api/admin/session",{headers:{Origin:origin,Host:host,"Content-Type":"application/json"}});
assert.ok(safe(localRequest("http://127.0.0.1:5173","127.0.0.1:5173")));
assert.ok(!safe(localRequest("http://127.0.0.1:5174","127.0.0.1:5173")));
assert.ok(!safe(localRequest("https://unrelated.example","store.example.test")));
assert.ok(safe(localRequest("https://store.example.test","store.example.test")));
const noOrigin=new Request(origin+"/api/admin",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
assert.equal(safe(noOrigin),false);
assert.equal((await admin.POST(noOrigin)).status,403);
assert.equal(safe(new Request(origin,{headers:{"Content-Type":"application/json",Origin:origin,"Sec-Fetch-Site":"cross-site"}})),false);
const credentials={email:"owner@example.test",password:"test-only"};
const denied=await admin.GET(make());
assert.equal(denied.status,403);
assert.equal((await denied.json()).loginMode,"supabase");
assert.equal((await admin.POST(make({type:"settings"}))).status,403);
assert.equal((await login.POST(make(credentials,"","https://other.test"))).status,403);
for(const [input,status] of [[{password:"fail"},401],[{email:"buyer@example.test"},401],[{password:"limit"},429]]){
 const result=await login.POST(make({...credentials,...input}));
 assert.equal(result.status,status);assert.equal(result.headers.get("set-cookie"),null);
}
const response=await login.POST(make(credentials));
assert.equal(response.status,200);
assert.deepEqual(await response.json(),{ok:true});
const header=response.headers.get("set-cookie");
for(const piece of ["HttpOnly","SameSite=Strict","Path=/","Max-Age=3600","Secure"])assert.ok(header.includes(piece));
assert.ok(!header.includes(refresh));
const cookie=header.split(";")[0];
assert.equal(cookie,"__Host-mustafa-admin="+access);
const other=cookie.replace(access,"test.customer.session");
assert.equal((await admin.GET(make(undefined,other))).status,403);
assert.equal((await admin.POST(make({type:"settings"},other))).status,403);
assert.equal((await upload.POST(new Request(origin+"/api/upload",{method:"POST",headers:{cookie:other,"content-type":"image/webp",origin}}))).status,403);
assert.equal(reads,0);
const dashboard=await admin.GET(make(undefined,cookie));
assert.equal(dashboard.status,200);
assert.equal((await dashboard.json()).store.products.length,18);
assert.equal((await (await shop.GET(make(undefined,cookie))).json()).owner,true);
expired=true;
assert.equal((await admin.GET(make(undefined,cookie))).status,403);
expired=false;
const logout=await login.POST(make({action:"logout"},cookie));
assert.ok(loggedOut);
assert.ok(logout.headers.get("set-cookie").includes("Max-Age=0"));
console.log("PASS | Supabase Auth owner, other user, credentials, expiry, cookies, permissions, logout");

// Account changes must prove the existing owner session AND the current password.
const account=await import("../app/api/admin/account/route.ts");
let writes=0;
const verifySession="new.verified.owner";
const liveMock=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
 const url=new URL(input);
 assert.equal(url.origin,"https://auth.example.test");
 assert.equal(init.headers.apikey,"example-test-key");
 assert.equal(init.redirect,"manual");
 const auth=init.headers.Authorization;
 if(url.pathname==="/auth/v1/user"&&init.method==="GET")
  return Response.json({...user(auth==="Bearer "+access?ownerId:otherId),email:"owner@example.test"});
 if(url.pathname==="/auth/v1/token"){
  const {email,password}=JSON.parse(init.body);
  assert.equal(email,"owner@example.test");
  if(password==="fail")return Response.json({},{status:400});
  return Response.json({access_token:verifySession,expires_in:3600,user:user(password==="wrong-owner"?otherId:ownerId)});
 }
 if(url.pathname==="/auth/v1/logout"){
  assert.equal(url.search,"?scope=local");
  return new Response(null,{status:204});
 }
 if(url.pathname==="/auth/v1/user"&&init.method==="PUT"){
  assert.equal(auth,"Bearer "+verifySession);
  const body=JSON.parse(init.body);
  writes++;
  if(body.password){
   assert.equal(body.current_password,"mock-current");
   assert.equal(body.password,"mock-strong-secret-123");
   assert.deepEqual(Object.keys(body).sort(),["current_password","password"]);
  }else assert.deepEqual(body,{email:"changed@example.test"});
  return Response.json({...user(ownerId),email:"owner@example.test",new_email:body.email});
 }
 throw Error("Unexpected account endpoint");
};
assert.equal((await account.GET(make())).status,403);
assert.equal((await account.GET(make(undefined,other))).status,403);
assert.deepEqual(await (await account.GET(make(undefined,cookie))).json(),{email:"owner@example.test"});
const updatePassword={action:"password",currentPassword:"mock-current",password:"mock-strong-secret-123",confirmation:"mock-strong-secret-123"};
const updateEmail={action:"email",email:"changed@example.test",currentPassword:"mock-current"};
assert.equal((await account.POST(make(updatePassword,cookie,"https://other.test"))).status,403);
assert.equal((await account.POST(make(updatePassword,other))).status,403);
assert.equal((await account.POST(make({...updatePassword,confirmation:"not-the-same"},cookie))).status,400);
assert.equal((await account.POST(make({...updateEmail,currentPassword:"fail"},cookie))).status,401);
assert.equal((await account.POST(make({...updatePassword,currentPassword:"wrong-owner"},cookie))).status,403);
assert.equal(writes,0);
const passResponse=await account.POST(make(updatePassword,cookie));
assert.equal(passResponse.status,200);
assert.ok(passResponse.headers.get("set-cookie").includes("HttpOnly"));
assert.deepEqual(await passResponse.json(),{email:"owner@example.test"});
const emailResponse=await account.POST(make(updateEmail,cookie));
assert.deepEqual(await emailResponse.json(),{email:"owner@example.test",pendingEmail:"changed@example.test"});
assert.equal(writes,2);
assert.equal((await account.POST(make(updateEmail,cookie))).status,429);
globalThis.fetch=liveMock;
console.log("PASS | isolated owner profile, reauthentication, email confirmation, password change, no credentials returned and rate limits");
