import {existsSync} from "node:fs";
import {isDeepStrictEqual} from "node:util";
import {createClient} from "@supabase/supabase-js";

// One-time bootstrap of the former list. An existing list, even [], is authoritative.
const original=["القاهرة","الجيزة","الإسكندرية","الدقهلية","البحر الأحمر","البحيرة","الفيوم","الغربية","الإسماعيلية","المنوفية","المنيا","القليوبية","الوادي الجديد","السويس","أسوان","أسيوط","بني سويف","بورسعيد","دمياط","الشرقية","جنوب سيناء","كفر الشيخ","مطروح","الأقصر","قنا","شمال سيناء","سوهاج"];
for(const file of [".env.local",".env"])if(existsSync(file))process.loadEnvFile(file);
const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY;
if(!url||!key||!/^https:\/\/[a-z0-9.-]+\/?$/i.test(url))throw Error("Missing Supabase server configuration");
const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const table="mustafa_settings";
const {data:row,error}=await db.from(table).select("revision,data").eq("id",1).single();
if(error||!row?.data)throw Error("Could not read store settings");
if(Object.hasOwn(row.data,"shippingRegions")){
 console.log("No change. Shipping regions already initialized.");
}else{
 const shippingRegions=Array.from(new Set([...original,...Object.keys(row.data.shippingRates??{}),...(row.data.disabledRegions??[])]));
 if(!process.argv.includes("--apply")){
  console.log("Preview:",shippingRegions.length,"regions. Use --apply to initialize.");
 }else{
  const data={...row.data,shippingRegions};
  delete data.checkoutRevision;
  const revision=row.revision+1;
  const saved=await db.from(table).update({data,revision}).eq("id",1).eq("revision",row.revision)
   .select("revision,data").single();
  if(saved.error||saved.data?.revision!==revision||!isDeepStrictEqual(saved.data.data,data))
   throw Error("Settings changed or save not confirmed. Check before retrying.");
  console.log("Verified",shippingRegions.length,"shipping regions. Settings revision",revision);
 }
}
