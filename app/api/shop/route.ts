import {throttle} from "@/lib/request-limits";
import {withDatabase} from "@/lib/backend";
import {getStore,json,owner} from "@/lib/backend";
export const dynamic="force-dynamic";
async function handleGET(req:Request){
 const limited=throttle(req,"catalog");
 if(limited)return limited;
 const store=await getStore();
 return json({...store,owner:await owner(req),products:store.products.filter(p=>p.shown)});
}

export const GET=withDatabase(handleGET);
