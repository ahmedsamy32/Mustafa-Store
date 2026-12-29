import {readJson} from "@/lib/request-guards";
import {withDatabase} from "@/lib/backend";
import {env} from "cloudflare:workers";
import {db,json,error,configured} from "@/lib/backend";
import {verifyCallback} from "@/lib/paymob";
async function handlePOST(req:Request){
 if(!configured())return error("Unavailable",403);
 // Server notifications have no browser Origin. Authenticate them with Paymob HMAC.
 const body=await readJson(req,131072);
 if(body instanceof Response)return body;
 const payload=body.data as {type?:string;obj?:Record<string,any>}|null;
 const o=payload?.obj;
 const signature=new URL(req.url).searchParams.get("hmac")||"";
 if(payload?.type!=="TRANSACTION"||!o||!await verifyCallback(o,signature,env.PAYMOB_HMAC_SECRET!))return error("Invalid signature",403);
 if(o.currency!=="EGP"||String(o.integration_id)!==env.PAYMOB_INTEGRATION_ID||!Number.isSafeInteger(o.order.id)||!Number.isSafeInteger(o.id))return error("Invalid identifiers");
 const gateway=String(o.order.id),txn=String(o.id);
 const order=await db.payment(gateway);
 if(!order||order.total*100!==o.amount_cents)return error("Amount or order mismatch");
 if(o.pending!==false)return json({ok:true});
 if(o.is_voided===true||o.is_refunded===true){
  if(order.gateway_txn===String(o.id))await db.setPayment(gateway,txn,"reversed");
 }else if(o.success===true&&o.error_occured===false&&o.is_auth===false&&o.is_standalone_payment===true&&o.has_parent_transaction===false){
  await db.setPayment(gateway,txn,"paid");
 }else if(o.success===false){
  await db.setPayment(gateway,txn,"failed");
 }
 return json({ok:true});
}

export const POST=withDatabase(handlePOST);
