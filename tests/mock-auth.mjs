import assert from "node:assert/strict";

// Minimal in-memory Auth transport for the real server-side Supabase SDK.
export function mockAuth(){
 const sessions=new Map(),users=new Map(),events=[];
 const encode=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
 const fail=(error_code,status=400)=>Response.json({error_code,msg:error_code},{status,headers:{"X-Supabase-Api-Version":"2024-01-01"}});
 function add({id=crypto.randomUUID(),email,password,data}){
  const user={id,email,email_confirmed_at:new Date().toISOString(),user_metadata:data};
  users.set(email,{user,password});
  return user;
 }
 function issue(user,sid=crypto.randomUUID()){
  const exp=Math.floor(Date.now()/1000)+3600;
  const jwt=[encode({alg:"HS256",typ:"JWT"}),encode({sub:user.id,email:user.email,session_id:sid,exp}),encode("fixture")].join(".");
  const session={user,access_token:jwt,refresh_token:crypto.randomUUID(),expires_at:exp,expires_in:3600,token_type:"bearer"};
  sessions.set(jwt,{...session,sid});
  return Response.json(session);
 }
 async function handle(request){
  const url=new URL(request.url);
  const action=url.pathname.slice("/auth/v1/".length);
  const token=request.headers.get("authorization")?.replace(/^Bearer /,"");
  const grant=url.searchParams.get("grant_type");
  events.push(grant??action);
  if(action==="signup"||action==="admin/users"){
   const p=await request.json();
   assert.match(p.email,/^01[0125]\d{8}@mustafa-store\.example\.com$/);
   if(users.has(p.email))return fail("email_exists",422);
   if(action==="admin/users"){
    assert.ok(p.id&&p.email_confirm);
    return Response.json(add({...p,data:p.user_metadata}));
   }
   assert.equal(p.data.phone,p.email.split("@")[0]);
   return issue(add(p));
  }
  if(grant==="password"){
   const {email,password}=await request.json(),account=users.get(email);
   if(!account||account.password!==password)return fail("invalid_credentials");
   return issue(account.user);
  }
  if(grant==="refresh_token"){
   const {refresh_token}=await request.json();
   const previous=[...sessions.values()].find(s=>s.refresh_token===refresh_token);
   if(!previous)return fail("refresh_token_not_found");
   sessions.delete(previous.access_token);
   return issue(previous.user,previous.sid);
  }
  const active=sessions.get(token);
  if(!active)return fail("session_not_found",401);
  if(action==="user"&&request.method==="PUT"){
   const {password,current_password}=await request.json();
   const account=users.get(active.user.email);
   if(!account||current_password!==account.password)return fail("invalid_credentials");
   if(password==="Rejected-Password")return fail("weak_password",422);
   account.password=password;
   return Response.json(active.user);
  }
  if(action==="user")return Response.json(active.user);
  if(action==="logout"){
   const scope=url.searchParams.get("scope");
   if(scope==="others"){
    for(const [jwt,s] of sessions)if(s.user.id===active.user.id&&jwt!==token)sessions.delete(jwt);
   }else{
    assert.equal(scope,"local");
    sessions.delete(token);
   }
   return new Response(null,{status:204});
  }
  throw Error("Unknown auth operation");
 }
 return {sessions,users,events,add,handle};
}
