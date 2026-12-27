import {existsSync} from "node:fs";
import {database} from "../lib/supabase.ts";
for(const file of [".env.local",".env"])if(existsSync(file))process.loadEnvFile(file);
const db=database(process.env);
try{
 const current=await db.readSettings();
 const {categories}=current.publicData;
 if(current.data.categories!==undefined){
  console.log("Categories already initialized:",categories.length);
 }else if(!process.argv.includes("--apply")){
  console.log("Dry run. Existing category names to persist:",categories.length);
 }else{
  const {products}=await db.store();
  if(products.some(p=>!categories.some(c=>c.id===p.category)))throw Error("Unknown product category");
  const result=await db.saveSettings(current,{categories,nextCategoryId:current.nextCategoryId});
  if(!result)throw Error("Settings changed during initialization");
  const verified=await db.readSettings();
  if(JSON.stringify(verified.data.categories)!==JSON.stringify(categories))throw Error("Unconfirmed write");
  console.log("Saved and verified",categories.length,"categories; settings revision",verified.revision);
 }
}catch(error){
 console.error("Category initialization failed:",error.code||error.name);
 process.exitCode=1;
}
