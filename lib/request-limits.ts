// Short-lived, per-instance backstop. A platform-wide quota belongs at the edge.
const perMinute={login:8,account:6,customerLogin:10,customerRegister:5,customerPassword:6,checkout:20,wishlist:90,tracking:60,upload:20,catalog:90};
type Scope=keyof typeof perMinute;
const buckets=new Map<string,number>();
let minute=-1;

function client(req:Request){
 // Only use forwarding metadata from a platform that supplies it.
 const address=process.env.VERCEL==="1"
  ? req.headers.get("x-vercel-forwarded-for")
  : ("cf" in req && req.cf)?req.headers.get("cf-connecting-ip"):null;
 if(!address)return "local";
 const ip=address.split(",")[0].trim();
 return /^[a-fA-F0-9:.]{2,45}$/.test(ip)?ip:"unknown";
}

export function throttle(req:Request,scope:Scope,now=Date.now()){
 const window=Math.floor(now/60000);
 if(window!==minute){buckets.clear();minute=window}
 const key=scope+":"+client(req);
 const bucket=buckets.has(key)||buckets.size<4096?key:scope+":overflow";
 const count=(buckets.get(bucket)??0)+1;
 buckets.set(bucket,count);
 if(count<=perMinute[scope])return null;
 if(count===perMinute[scope]+1)console.warn("Request limit reached",scope);
 return Response.json({error:"طلبات كثيرة. انتظر قليلًا ثم أعد المحاولة."},{
  status:429,headers:{"Retry-After":String(Math.ceil((60000-now%60000)/1000)),"Cache-Control":"private, no-store"}
 });
}
