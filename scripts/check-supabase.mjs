import {existsSync} from "node:fs";
import {database} from "../lib/supabase.ts";
for(const file of [".env.local",".env"])if(existsSync(file))process.loadEnvFile(file);
try{
 const {products,categories,revision}=await database(process.env).check();
 console.log("Supabase read check OK | products:",products,"| category links checked, visible categories:",categories,"| settings revision:",revision,"| order, wishlist and Auth-linked customer columns accessible");
}catch(error){
 console.error("Supabase read check failed:",error.code||error.name);
 console.error("Check .env.local, API permissions, table columns and mustafa_settings id=1. No data changed.");
 process.exitCode=1;
}
