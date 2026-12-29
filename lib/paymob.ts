import {env} from "cloudflare:workers";
import type {Order} from "./catalog";

export async function startPayment(order:Order){
 const {customer:c}=order;
 const [first,...rest]=c.name.split(/\s+/);
 const r=await fetch("https://accept.paymob.com/v1/intention/",{
  method:"POST",redirect:"manual",signal:AbortSignal.timeout(15000),
  headers:{"Content-Type":"application/json",Authorization:"Token "+env.PAYMOB_SECRET_KEY},
  body:JSON.stringify({amount:order.total*100,currency:"EGP",payment_methods:[Number(env.PAYMOB_INTEGRATION_ID)],
   special_reference:order.id,expiration:1800,
   billing_data:{first_name:first,last_name:rest.join(" ")||first,email:c.email,phone_number:"+2"+c.phone,street:c.address,city:c.city,state:c.region||c.city,country:"EG",building:"NA",apartment:"NA",floor:"NA"},
   notification_url:env.STORE_PUBLIC_URL+"/api/paymob",redirection_url:env.STORE_PUBLIC_URL+"/account?receipt="+order.id
  })
 });
 if(!r.ok)throw new Error("Gateway error");
 const result=await r.json() as {intention_order_id:number;client_secret:string};
 if(!result.client_secret||!Number.isSafeInteger(result.intention_order_id))throw new Error("Invalid response");
 const params=new URLSearchParams({publicKey:env.PAYMOB_PUBLIC_KEY!,clientSecret:result.client_secret});
 return {gateway:String(result.intention_order_id),url:"https://accept.paymob.com/unifiedcheckout/?"+params};
}
export async function verifyCallback(o:Record<string,any>,hmac:string,secret:string){
 if(!o||!/^[0-9a-f]{128}$/i.test(hmac))return false;
 const values=[o.amount_cents,o.created_at,o.currency,o.error_occured,o.has_parent_transaction,o.id,o.integration_id,
 o.is_3d_secure,o.is_auth,o.is_capture,o.is_refunded,o.is_standalone_payment,o.is_voided,o.order?.id,o.owner,o.pending,
 o.source_data?.pan,o.source_data?.sub_type,o.source_data?.type,o.success];
 if(values.some(v=>v==null||typeof v==="object"))return false;
 const text=new TextEncoder();
 const key=await crypto.subtle.importKey("raw",text.encode(secret),{name:"HMAC",hash:"SHA-512"},false,["verify"]);
 const sig=Uint8Array.from(hmac.match(/../g)!,h=>parseInt(h,16));
 return crypto.subtle.verify("HMAC",key,sig,text.encode(values.join("")));
}
