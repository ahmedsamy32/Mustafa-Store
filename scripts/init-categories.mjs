import {existsSync} from "node:fs";
import {database} from "../lib/supabase.ts";
for(const file of [".env.local",".env"])if(existsSync(file))process.loadEnvFile(file);
const db=database(process.env);
try{
 // Existing databases are initialized by the versioned store schema migration.
 const store=await db.store(undefined,true);
 const categories=new Set(store.categories.map(c=>c.id));
 if(store.products.some(p=>!categories.has(p.category)))throw Error("Unknown product category");
 console.log("Verified linked categories:",categories.size,"| No data changed");
}catch(error){
 console.error("Category initialization failed:",error.code||error.name);
 process.exitCode=1;
}
