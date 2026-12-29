import assert from "node:assert/strict";
import {createServer} from "node:http";
import next from "next";

// Run only against a local production build. No external database or sign-in calls.
process.env.NODE_ENV="production";
process.env.NEXT_TELEMETRY_DISABLED="1";
process.env.SUPABASE_URL="";
process.env.SUPABASE_SECRET_KEY="";
process.env.STORE_ADMIN_USER_ID=crypto.randomUUID();
const app=next({dev:false,dir:process.cwd(),hostname:"127.0.0.1"});
await app.prepare();
const server=createServer(app.getRequestHandler());
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const origin="http://127.0.0.1:"+server.address().port;
const read=(path,options={})=>fetch(origin+path,{...options,redirect:"error",signal:AbortSignal.timeout(20000)});
try{
 const seen=new Set();
 for(const path of ["/","/products","/category/0","/account","/account?checkout=1","/admin","/admin"]){
  const r=await read(path);
  assert.equal(r.status,200);
  const h=r.headers;
  const policy=h.get("content-security-policy")||"";
  const nonce=policy.match(/'nonce-([^']+)'/)?.[1];
  assert.ok(nonce && !seen.has(nonce),"Expected fresh CSP nonce");
  seen.add(nonce);
  assert.match(policy,/frame-ancestors 'none'/);
  assert.match(policy,/object-src 'none'/);
  const images=policy.match(/img-src [^;]+/)[0];
  if(path.startsWith("/account"))assert.doesNotMatch(images,/https:/);
  else assert.match(images,/https:/);
  assert.doesNotMatch(policy,/unsafe-inline|unsafe-eval/);
  if(path.startsWith("/account"))assert.equal(h.get("x-robots-tag"),"noindex, nofollow");
  assert.equal(h.get("x-frame-options"),"DENY");
  assert.equal(h.get("x-content-type-options"),"nosniff");
  assert.equal(h.get("referrer-policy"),"no-referrer");
  assert.equal(h.get("x-powered-by"),null);
  assert.match(h.get("cache-control"),/no-store/);
  const html=await r.text();
  const scripts=[...html.matchAll(/<script\b([^>]*)>/gi)];
  assert.ok(scripts.length>0);
  const missing=scripts.filter(([tag])=>!tag.includes('nonce="'+nonce+'"'));
  console.log(path, scripts.length, "scripts, nonces missing:",missing.length);
  assert.equal(missing.length,0);
  assert.ok(html.includes('dir="rtl"'));
  for(const rel of ["icon","apple-touch-icon"]){
   const links=html.match(/<link\b[^>]*>/g)??[];
   assert.ok(links.some(link=>link.includes('rel="'+rel+'"')&&link.includes('href="/favicon.svg"')),path+" "+rel);
  }
 }
 const guard=await read("/api/admin");
 assert.equal(guard.status,403);
 assert.match(guard.headers.get("cache-control"),/no-store/);
 assert.equal((await guard.json()).loginMode,"supabase");
 const logout=await read("/api/admin/session",{method:"POST",headers:{"Content-Type":"application/json",origin},body:JSON.stringify({action:"logout"})});
 assert.equal(logout.status,200);
 assert.match(logout.headers.get("set-cookie"),/__Host-mustafa-admin=;.*Max-Age=0.*HttpOnly.*SameSite=Strict.*Secure/);
 console.log("PASS | local production headers, per-request script nonces, admin guard and session cleanup");
}finally{server.close();await app.close()}
