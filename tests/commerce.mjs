import {registerHooks} from "node:module";
import assert from "node:assert/strict";
import {checkDigit,codeIndex,codeProblem,fillCodes,validGTIN} from "../lib/product-codes.ts";
import {mockAuth} from "./mock-auth.mjs";
import {createHmac} from "node:crypto";
import {initial,categoryRows} from "./fixtures.mjs";

// No live credentials or network calls in this suite.
const mocked={STORE_TRUSTED_GATEWAY:"true",STORE_OWNER_EMAIL:"owner@example.test",SUPABASE_URL:"https://shop.test",SUPABASE_SECRET_KEY:"sb_secret_test"};
globalThis.storeTest=mocked;
registerHooks({
 resolve(specifier,context,next){
  if(specifier==="cloudflare:workers")return {shortCircuit:true,url:"data:text/javascript,export const env=globalThis.storeTest"};
  if(specifier.startsWith("@/lib/"))return {shortCircuit:true,url:new URL("../"+specifier.slice(2)+".ts",import.meta.url).href};
  if(specifier==="./catalog"||specifier==="./supabase")return next(specifier+".ts",context);
  return next(specifier,context);
 }
});
// Covers use the same visible catalog as the storefront, including parent category pages.
const {categoryCovers}=await import("../lib/catalog.ts");
const covers=categoryCovers([
 {id:0,name:"Parent",image:"https://images.example.test/header.webp"},
 {id:1,name:"Child",parent:0},{id:2,name:"Hidden",parent:0,active:false},
 {id:3,name:"Empty",image:"http://invalid.test/cover.webp"}
],[
 {...initial.products[0],category:1,shown:false},
 {...initial.products[1],category:2},
 {...initial.products[2],category:1},
 {...initial.products[2],category:1},
 {...initial.products[3],category:0}
]);
assert.deepEqual(covers.get(0),["https://images.example.test/header.webp","/images/gold-4.webp","/images/chic-1.webp"]);
assert.deepEqual(covers.get(1),["/images/gold-4.webp"]);
assert.equal(covers.has(2),false);
assert.deepEqual(covers.get(3),[]);
console.log("PASS | category cover priority, hidden products, nested categories, invalid links and fallback order");

const shop=await import("../app/api/shop/route.ts");
const admin=await import("../app/api/admin/route.ts");
const orders=await import("../app/api/orders/route.ts");
const webhook=await import("../app/api/paymob/route.ts");
const upload=await import("../app/api/upload/route.ts");
const customer={id:crypto.randomUUID(),name:"Test",phone:"01000000000"};
const auth=mockAuth();
const credentials={action:"login",phone:customer.phone,password:"Fixture-12345"};
auth.add({id:customer.id,email:customer.phone+"@mustafa-store.com",password:credentials.password,
 data:{full_name:customer.name,phone:customer.phone}});
const tables={
 mustafa_settings:[{id:1,revision:1,data:initial.settings}],
 mustafa_products:initial.products.map((p,i)=>({...p,position:100-i})),
 mustafa_orders:[],mustafa_customers:[{...customer,password_hash:null}],mustafa_wishlist:[]
};
const state=initial, byId=id=>tables.mustafa_orders.find(o=>o.id===id);
let failure="";
globalThis.fetch=async(input,init)=>{
 const url=new URL(input);
 if(url.hostname==="accept.paymob.com"){
  assert.equal(init.redirect,"manual");
  const payload=JSON.parse(init.body);
  assert.equal(payload.amount,70000);
  assert.match(payload.redirection_url,/^https:\/\/shop\.test\/account\?receipt=/);
  assert.equal(payload.currency,"EGP");
  return Response.json({client_secret:"test_session",intention_order_id:22});
 }
 assert.equal(url.origin,"https://shop.test");
 if(url.pathname.startsWith("/auth/v1/"))return auth.handle(new Request(input,init));
 assert.equal(init.headers.apikey,"sb_secret_test");
 assert.equal(init.redirect,"manual");
 if(url.pathname==="/rest/v1/rpc/mustafa_write_catalog"){
  const {expected,operation,payload}=JSON.parse(init.body);
  const cfg=tables.mustafa_settings[0],inventory=cfg.data.inventory??={};
  if(expected!==cfg.revision)return Response.json([]);
  if(operation==="create"||operation==="edit"){
   const p=payload.product;
   if(operation==="create")tables.mustafa_products.push(p);
   else Object.assign(tables.mustafa_products.find(item=>item.id===p.id),p);
   if(payload.quantity==null)delete inventory[p.id];else inventory[p.id]=payload.quantity;
  }else for(const id of payload.ids){
   const p=tables.mustafa_products.find(item=>item.id===id);
   p.shown=operation==="show";p.details={...p.details,draft:false,archived:operation==="archive"};
   if(operation==="archive")delete inventory[id];
  }
  cfg.data.checkoutRevision??=expected;
  return Response.json([{saved_revision:++cfg.revision}]);
 }
 const q=url.searchParams, table=tables[url.pathname.split("/").pop()];
 assert.ok(table);
 const payload=init.body&&JSON.parse(init.body);
 let selected=table.slice();
 for(const [key,filter] of q){
  if(["select","limit","offset","order"].includes(key))continue;
  const [op,...parts]=filter.split("."), value=parts.join(".");
  selected=selected.filter(r=>op==="eq"?String(r[key])===value:op==="neq"?String(r[key])!==value:value.slice(1,-1).split(",").includes(r[key]));
 }
 if(init.method!=="GET"){
  assert.equal(init.headers.Prefer,"return=representation");
  if(failure==="redirect")return Response.redirect("https://redirect.example.test",307);
  if(failure==="offline")throw Error("offline");
  if(failure==="denied")return Response.json({code:"42501"},{status:403});
  if(failure==="empty")return Response.json([]);
  if(init.method==="POST"){
   if(table.some(r=>r.id===payload.id))return Response.json({code:"23505"},{status:409});
   if(table===tables.mustafa_orders)payload.order_number="MS-"+(1001+table.length);
   table.push(payload);
   selected=[payload];
  }else{
   assert.equal(init.method,"PATCH");
   selected.forEach(row=>Object.assign(row,payload));
  }
 }
 if(q.has("order")){
  const key=q.get("order").split(".")[0];
  selected.sort((a,b)=>b[key]-a[key]);
 }
 selected=selected.slice(Number(q.get("offset")||0)).slice(0,Number(q.get("limit")??1000));
 if(table===tables.mustafa_settings&&q.get("select").includes("mustafa_categories("))
  return Response.json(selected.map(s=>({...s,mustafa_categories:categoryRows(s.data)})));
 const keys=q.get("select").split(",");
 return Response.json(selected.map(row=>Object.fromEntries(keys.map(k=>[k,row[k]]))));
};
function make(body,owner=false,signature=''){
 return new Request('https://shop.test/api/test'+signature,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','Origin':'https://shop.test',...(body?.accountId?{cookie:sessionCookie}:{}),...(owner?{'oai-authenticated-user-id':'owner','oai-authenticated-user-email':mocked.STORE_OWNER_EMAIL}:{})},body:body&&JSON.stringify(body)})
}
const customerEndpoint=await import("../app/api/customer/route.ts");
const signed=await customerEndpoint.POST(make(credentials));
assert.equal(signed.status,200);
const sessionCookie=signed.headers.get("set-cookie").split(";")[0];
const body={id:crypto.randomUUID(),revision:1,accountId:customer.id,customer:{name:"طلب تجريبي",phone:"٠١٠٠٠٠٠٠٠٠٠",address:"عنوان تجريبي",city:"مدينة نصر",region:"القاهرة",note:"",email:""},method:"cod",reference:"",total:700,items:[{id:"gold-0",price:320,count:2,photo:"/images/chic-1.webp"}]};
assert.equal((await admin.GET(make())).status,403);
assert.equal((await admin.POST(make({type:"settings"}))).status,403);
const dashboard=await admin.GET(make(undefined,true));
assert.equal(dashboard.status,200);
assert.equal((await dashboard.json()).store.settings.name,"LUNA");
const firstStore=await (await shop.GET(make())).json();
assert.equal(firstStore.settings.name,"LUNA");
assert.equal(firstStore.products[0].details.metaTitle,firstStore.products[0].name+" - LUNA");
assert.equal(tables.mustafa_settings[0].data.name,"LUNA");
assert.equal((await (await shop.GET(make())).json()).products.length,18);
assert.equal((await orders.POST(make({...body,total:1}))).status,409);
assert.equal((await orders.POST(make({...body,method:"card"}))).status,400);
assert.equal((await orders.POST(make({...body,method:"cash",reference:"12345"}))).status,400);
assert.equal((await orders.POST(make(body))).status,200);
assert.equal((await orders.POST(make(body))).status,200);
assert.equal(tables.mustafa_orders.length,1);
assert.equal(tables.mustafa_orders[0].order_number,"MS-1001");
assert.equal(tables.mustafa_orders[0].customer_id,customer.id);
assert.equal((await (await orders.POST(make(body))).json()).order_number,"MS-1001");
assert.equal((await byId(body.id)).total,700);
assert.equal(byId(body.id).items[0].photo,"/images/gold-0.webp");
assert.equal((await byId(body.id)).customer.phone,"01000000000");
const updated={...state.settings,instapay:"demo@instapay",name:"Demo"};
assert.equal((await admin.POST(make({type:"settings",revision:1,value:updated},true))).status,200);
const renamedStore=await (await shop.GET(make())).json();
assert.equal(renamedStore.settings.name,"Demo");
assert.equal(renamedStore.products[0].details.metaTitle,renamedStore.products[0].name+" - Demo");
assert.equal(renamedStore.products[0].id,firstStore.products[0].id);
const product={...initial.products[1],price:875};
assert.equal((await admin.POST(make({type:"product",value:product,create:false},true))).status,200);
assert.equal((await (await shop.GET(make())).json()).products[1].price,875);
const manual={...body,id:crypto.randomUUID(),revision:2,method:"instapay",reference:"1234567"};
assert.equal((await orders.POST(make(manual))).status,200);
assert.equal((await byId(manual.id)).payment,"review");
const change={type:"order",id:manual.id,status:"confirmed",paid:false};
assert.equal((await admin.POST(make(change,true))).status,400);
assert.equal((await admin.POST(make({...change,paid:true},true))).status,200);
assert.equal((await byId(manual.id)).payment,"paid");
Object.assign(mocked,{PAYMOB_INTEGRATION_ID:"555",PAYMOB_SECRET_KEY:"example",PAYMOB_HMAC_SECRET:"local-only",PAYMOB_PUBLIC_KEY:"demo",STORE_PUBLIC_URL:"https://shop.test"});
assert.equal((await admin.POST(make({type:"settings",value:updated,revision:1},true))).status,409);
assert.equal((await admin.POST(make({type:"settings",value:{...updated,cards:true},revision:2},true))).status,200);
const card={...body,id:crypto.randomUUID(),method:"card",revision:3,customer:{...body.customer,email:"customer@example.test"}};
const cardResponse=await orders.POST(make(card));
const marker=cardResponse.headers.get("set-cookie");
assert.match(marker,/HttpOnly/);
assert.ok(!marker.includes(card.id));
const paymentCookie=sessionCookie+"; "+marker.split(";")[0];
const tracking=(id,cookie)=>orders.GET(new Request("https://shop.test/api/orders?id="+id,{headers:{cookie}}));
const pay=await cardResponse.json();
assert.equal((await tracking(card.id,"")).status,401);
assert.equal((await (await tracking(card.id,paymentCookie)).json()).paidCart,undefined);
assert.equal(new URL(pay.url).hostname,"accept.paymob.com");
assert.equal((await byId(card.id)).payment,"pending");
const payload={type:"TRANSACTION",obj:{amount_cents:70000,created_at:"today",currency:"EGP",error_occured:false,has_parent_transaction:false,id:191,integration_id:555,is_3d_secure:true,is_auth:false,is_capture:false,is_refunded:false,is_standalone_payment:true,is_voided:false,order:{id:22},owner:42,pending:false,source_data:{pan:"0000",sub_type:"Visa",type:"card"},success:true}};
const digest=createHmac("sha512",mocked.PAYMOB_HMAC_SECRET).update("70000todayEGPfalsefalse191555truefalsefalsefalsetruefalse2242false0000Visacardtrue").digest("hex");
assert.equal((await webhook.POST(make(payload,false,"?hmac=wrong"))).status,403);
assert.equal((await byId(card.id)).payment,"pending");
assert.equal((await webhook.POST(make(payload,false,"?hmac="+digest))).status,200);
assert.equal((await byId(card.id)).payment,"paid");
const paidStatus=await tracking(card.id,paymentCookie);
assert.match(paidStatus.headers.get("set-cookie"),/Max-Age=0/);
assert.deepEqual((await paidStatus.json()).paidCart,[{id:"gold-0",count:2}]);
const receipt=await (await tracking(card.id,sessionCookie)).json();
assert.equal(receipt.payment,"paid");
assert.deepEqual(Object.keys(receipt).sort(),["id","method","order_number","payment","status","total"]);
assert.equal((await admin.POST(make({type:"order",id:card.id,status:"confirmed",paid:false},true))).status,200);
const another={...body,id:crypto.randomUUID(),revision:3};
const duplicates=await Promise.all([orders.POST(make(another)),orders.POST(make(another))]);
assert.deepEqual(duplicates.map(x=>x.status),[200,200]);
const report=await (await admin.GET(make(undefined,true))).json();
assert.equal(report.orders.length,4);
const variant={...product,id:"sample-add",name:"سوار وردي 🌙",shown:false};
assert.equal((await admin.POST(make({type:"product",create:true,value:variant},true))).status,200);
assert.equal((await (await shop.GET(make())).json()).products.length,18);
assert.equal((await admin.POST(make({type:"product",create:false,value:{...variant,shown:true}},true))).status,200);
assert.equal((await (await shop.GET(make())).json()).products[0].name,variant.name);

assert.equal((await admin.POST(make({type:"product",create:true,value:variant},true))).status,409);
assert.equal(tables.mustafa_products.length,19);
assert.equal((await admin.POST(make({type:"settings",revision:3,value:{...updated,cash:"01000000000",shipping:80}},true))).status,200);
const cash={...body,id:crypto.randomUUID(),revision:4,method:"cash",reference:"abc123",total:720};
assert.equal((await orders.POST(make(cash))).status,200);
assert.equal((await (await admin.GET(make(undefined,true))).json()).orders.find(o=>o.id===cash.id).shipping,80);
assert.equal((await admin.POST(make({...change,id:cash.id,paid:true},true))).status,200);
const {db}=await import("../lib/backend.ts");
assert.deepEqual(await db.check(),{products:19,categories:6,revision:4});
const checkedProduct=tables.mustafa_products[0];
const originalCategory=checkedProduct.category;
try{
 checkedProduct.category=9999;
 await assert.rejects(db.check(),{code:"UNKNOWN_PRODUCT_CATEGORY"});
}finally{
 checkedProduct.category=originalCategory;
}
await db.setPayment("22","191","failed");
assert.equal(byId(card.id).payment,"paid");
await db.setPayment("22","191","reversed");
assert.equal(byId(card.id).payment,"reversed");
assert.equal((await upload.POST(make({}))).status,403);
assert.equal((await orders.POST(make({...cash,customer:{...another.customer,name:"مختلف"}}))).status,409);
const testOrder={...another,revision:4,total:720,id:crypto.randomUUID()};
for(failure of ["offline","empty","denied","redirect"]){
 assert.equal((await orders.POST(make(testOrder))).status,503);
 assert.equal(byId(testOrder.id),undefined);
}
failure="";
// Category writes use the same revision as store preferences; never renumber products.
const modify=(action,revision=tables.mustafa_settings[0].revision)=>admin.POST(make({...action,revision},true));
const currentShop=async()=>await (await shop.GET(make())).json();
const create={type:"category",name:"هدايا"};
assert.equal((await currentShop()).categories.length,6);
assert.equal((await admin.POST(make({...create,revision:4}))).status,403);
assert.equal((await modify({...create,name:"   "})).status,400);
assert.equal((await modify({...create,name:" حلي "})).status,409);
assert.equal((await modify({type:"deleteCategory",id:0})).status,409);
assert.equal((await modify({type:"deleteCategory",id:999})).status,404);
tables.mustafa_settings[0].data.privateNote="server only";
const added=await (await modify(create)).json();
assert.deepEqual(added.categories.at(-1),{id:6,name:"هدايا",slug:"6",sort:6,active:true});
assert.equal(added.settings.privateNote,undefined);
assert.equal((await modify({...create,name:"آخر"},4)).status,409);
assert.equal((await modify({type:"settings",value:{...updated,shipping:75,categories:[]}})).status,200);
assert.equal((await currentShop()).categories[6].name,"هدايا");
const move={type:"product",value:{...variant,category:6},create:false};
assert.equal((await modify(move)).status,200);
assert.equal((await modify({type:"deleteCategory",id:6})).status,409,"hidden product must block deletion");
assert.equal((await modify({...move,value:{...move.value,shown:true}})).status,200);
assert.equal((await modify({...create,id:6,name:"علب   هدايا"})).status,200);
const after=await currentShop();
assert.deepEqual(after.categories.at(-1),{id:6,name:"علب هدايا",slug:"6",sort:6,active:true});
assert.equal(after.products.find(p=>p.id===variant.id).category,6);
assert.equal(after.settings.shipping,75);
assert.equal((await modify({...move,value:variant})).status,200);
assert.equal((await modify({type:"deleteCategory",id:6})).status,200);
assert.equal((await modify(move)).status,409);
assert.equal((await modify(create)).status,200);
assert.deepEqual((await currentShop()).categories.at(-1),{id:7,name:"هدايا",slug:"7",sort:7,active:true});
assert.equal(tables.mustafa_settings[0].data.privateNote,"server only");
assert.equal(tables.mustafa_products.length,19);
failure="denied";
assert.equal((await modify({type:"deleteCategory",id:7})).status,503);
failure="";
assert.equal((await currentShop()).categories.at(-1).id,7);
const meta={image:"https://images.example.test/art.webp",description:"وصف الهدايا",featured:true};
const categoryEdit={type:"category",name:"هدايا",id:7,...meta};
assert.equal((await modify({...categoryEdit,image:"http://localhost/image.png"})).status,400);
assert.equal((await modify({...categoryEdit,image:"javascript:bad"})).status,400);
assert.equal((await modify({...categoryEdit,description:"a".repeat(351)})).status,400);
assert.equal((await modify(categoryEdit)).status,200);
const reorder={type:"moveCategory",id:7,target:0};
const beforeMove=await currentShop();
assert.equal((await admin.POST(make({...reorder,revision:beforeMove.revision}))).status,403);
assert.equal((await modify(reorder)).status,200);
assert.equal((await modify(reorder,beforeMove.revision)).status,409);
assert.equal((await modify({...reorder,target:9999})).status,400);
const changed=await currentShop();
assert.equal(changed.categories[0].id,7);
assert.equal(changed.categories[0].sort,0);
assert.equal(changed.categories.find(c=>c.id===0).sort,7);
assert.equal(changed.categories[1].id,1);
assert.equal((await modify({type:"category",id:7,name:"هدايا",active:false})).status,200);
assert.equal((await currentShop()).categories.some(c=>c.id===7),false);
const stored=(await db.store(undefined,true)).categories.find(c=>c.id===7);
for(const [key,value] of Object.entries(meta))assert.equal(stored[key],value);
assert.equal((await modify({...categoryEdit,image:"",description:"",featured:false,active:true})).status,200);
const cleared=(await currentShop()).categories.find(c=>c.id===7);
assert.ok(!cleared.image&&!cleared.description&&!cleared.featured);
assert.equal((await modify(reorder)).status,200);
console.log("PASS | category display fields, linked photos, access, ordering, stale revision and visibility");
const race=await Promise.all(["حقائب سفر","مجوهرات"].map(name=>modify({...create,name})));
assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
console.log("PASS | category persistence, permissions, conflicts, safe removal, renaming, duplicates and product assignments");
const checkoutBeforeCount=await currentShop();
const inventoryUpdate={type:"inventory",changes:[{id:"gold-0",quantity:3},{id:"chic-0",quantity:0}]};
assert.equal((await admin.POST(make({...inventoryUpdate,revision:tables.mustafa_settings[0].revision}))).status,403);
assert.equal((await modify({...inventoryUpdate,changes:[{id:"gold-0",quantity:-1}]})).status,400);
assert.equal((await modify({...inventoryUpdate,changes:[{id:"missing",quantity:20}]})).status,409);
assert.equal((await modify(inventoryUpdate)).status,200);
assert.equal((await currentShop()).revision,checkoutBeforeCount.revision);
assert.equal((await (await admin.GET(make(undefined,true))).json()).store.revision,tables.mustafa_settings[0].revision);
assert.equal((await modify(inventoryUpdate,1)).status,409);
assert.equal((await modify({type:"settings",value:updated})).status,200);
assert.equal((await currentShop()).revision,tables.mustafa_settings[0].revision);
const adminData=await (await admin.GET(make(undefined,true))).json();
assert.deepEqual(adminData.inventory,{"gold-0":3,"chic-0":0});
assert.equal((await currentShop()).settings.inventory,undefined);
assert.equal((await currentShop()).inventory,undefined);
assert.equal((await modify({type:"inventory",changes:[{id:"gold-0",quantity:null}]})).status,200);
assert.deepEqual(tables.mustafa_settings[0].data.inventory,{"chic-0":0});
assert.equal((await admin.GET(make(undefined,false,"?ordersOnly=1"))).status,403);
assert.deepEqual(Object.keys(await (await admin.GET(make(undefined,true,"?ordersOnly=1"))).json()),["orders"]);
console.log("PASS | inventory counts, preservation, access control, stale updates and admin pagination");
// Owner-only catalog writes, public fields, variant prices and quantities.
const {combinations,productMetadata,stockOf,variantSum}=await import("../lib/products.ts");
const {productProblem}=await import("../lib/product-validation.ts");
const options=[{name:"اللون",values:["وردي","ذهبي"]},{name:"المقاس",values:["S","M"]}];
const variants=combinations(options).map((values,i)=>({id:crypto.randomUUID(),values,price:200+i,quantity:i,sku:"X-"+i}));
assert.equal(variants.length,4);
assert.equal(variantSum(variants),6);
assert.equal(combinations([{name:"x",values:Array(101).fill("large")}]),null);
const metaSource={name:"خاتم فضي",description:"   تفاصيل\n\n الخاتم\tالفضي  ",details:{short:" \n ",metaTitle:"عنوان يدوي",metaDescription:"وصف يدوي"}};
assert.deepEqual(productMetadata(metaSource),{metaTitle:"خاتم فضي - Mustafa-Store",metaDescription:"تفاصيل الخاتم الفضي"});
assert.equal(productMetadata({...metaSource,details:{short:"  سطر  \r\n   ثانٍ "}}).metaDescription,"سطر ثانٍ");
assert.equal(productMetadata({...metaSource,details:undefined,description:""}).metaDescription,"");
const longMeta=productMetadata({name:"خ".repeat(52)+"💍ب",description:"و".repeat(154)+"💍ب"},"نورك");
assert.equal(longMeta.metaTitle,"خ".repeat(52)+"💍 - نورك");
assert.equal(longMeta.metaDescription,"و".repeat(154)+"💍");
assert.equal(productMetadata({...metaSource,details:{short:"س".repeat(180)}}).metaDescription,"س".repeat(155));
const sampleCodes=initial.products.slice(0,2);
const reservedCodes=codeIndex(sampleCodes);
assert.equal(checkDigit("400638133393"),"1");
for(const gtin of ["4006381333931","036000291452","96385074","10012345000017"])assert.ok(validGTIN(gtin),gtin);
for(const bad of ["0004321","invalid","4006381333932"])assert.equal(validGTIN(bad),false);
const generated=fillCodes({...sampleCodes[0],category:1,details:{variants:variants.map(({sku,...v})=>v)}},[{id:1,name:"شنط"}],reservedCodes);
assert.match(generated.sku,/^MS-BAG-\d{4}$/);
assert.equal(generated.variants[0].sku,generated.sku+"-01");
const assigned=[generated,...generated.variants];
assert.ok(assigned.every(v=>/^200\d{10}$/.test(v.barcode)&&validGTIN(v.barcode)));
assert.equal(codeProblem(assigned,reservedCodes),"");
assert.ok(codeProblem([generated,generated.variants[0],{barcode:generated.variants[0].barcode}],reservedCodes));
assert.ok(codeProblem([{barcode:"036000291452"},{barcode:"0036000291452"}],reservedCodes));
assert.ok(codeProblem([generated,{sku:generated.sku.toLowerCase()}],reservedCodes));
assert.deepEqual(fillCodes({...sampleCodes[0],details:generated},[],reservedCodes),generated);
variants.forEach((v,i)=>{v.barcode=generated.variants[i].barcode});
const detail={short:"وصف\n\n مختصر",metaTitle:"عنوان سابق",metaDescription:"وصف سابق",sku:"SKU-2",cost:60,threshold:2,barcode:"4006381333931",slug:"blush",gallery:["/images/chic-1.webp"],variants,options};
const draft={...variant,id:"product-test",details:detail,shown:true,old:0};
assert.ok(productProblem({...draft,id:"duplicate"},[draft]));
assert.equal(stockOf(draft,3),"available");
assert.equal(stockOf(draft,2),"low");
assert.equal(stockOf(draft,0),"empty");
const write={type:"saveProduct",create:true,value:draft,quantity:null};
assert.equal((await admin.POST(make({...write,revision:1}))).status,403);
assert.equal((await modify({...write,value:{...draft,details:{video:"bad"}}})).status,400);
assert.equal((await modify(write,1)).status,409);
for(const barcode of ["4006381333932",variants[1].barcode]){
 assert.equal((await modify({...write,value:{...draft,details:{...detail,barcode}}})).status,400);
}
assert.equal((await modify(write)).status,200);
const manager=await (await admin.GET(make(undefined,true))).json();
assert.equal(manager.inventory[draft.id],6);
const savedDetails=manager.store.products.find(p=>p.id===draft.id).details;
assert.equal(savedDetails.metaTitle,draft.name+" - "+manager.store.settings.name);
assert.equal(savedDetails.metaDescription,"وصف مختصر");
assert.equal(savedDetails.variants[0].barcode,variants[0].barcode);
for(const duplicate of [{barcode:detail.barcode},{barcode:variants[0].barcode},{sku:variants[1].sku}]){
 const value={...draft,id:"another-product",details:duplicate};
 assert.equal((await modify({...write,value})).status,400);
}
assert.equal(manager.store.products.find(p=>p.id===draft.id).details.cost,60);
const publicItem=(await currentShop()).products.find(p=>p.id===draft.id);
assert.equal(publicItem.details.metaTitle,savedDetails.metaTitle);
assert.equal(publicItem.details.metaDescription,savedDetails.metaDescription);
console.log("PASS | dynamic store identity, metadata, fallback, Unicode cutoffs and server-side save");
for(const k of ["cost","barcode","sku","threshold"])assert.equal(publicItem.details[k],undefined);
assert.equal(publicItem.details.variants[0].soldOut,true);
assert.equal(publicItem.details.variants[1].quantity,undefined);
for(const v of publicItem.details.variants)for(const k of ["sku","barcode"])assert.equal(v[k],undefined);
process.env.VERCEL="1";
const buy=async(i,price,count=1)=>{
 const now=await currentShop();
 const item={id:draft.id+(i===null?"":"~"+variants[i].id),count,price};
 const req=make({...body,id:crypto.randomUUID(),items:[item],total:price*count+now.settings.shipping,revision:now.revision});
 req.headers.set("x-vercel-forwarded-for","192.0.2.10");
 return orders.POST(req);
};
assert.equal((await buy(null,draft.price)).status,409);
assert.equal((await buy(0,200)).status,409);
assert.equal((await buy(1,201,2)).status,409);
assert.equal((await buy(1,1)).status,409);
assert.equal((await buy(1,201)).status,200);
assert.equal(tables.mustafa_orders.at(-1).items[0].photo,draft.photo);
delete process.env.VERCEL;
const act=operation=>modify({type:"productAction",operation,ids:[draft.id]});
assert.equal((await act("hide")).status,200);
assert.equal((await currentShop()).products.some(p=>p.id===draft.id),false);
assert.equal((await act("show")).status,200);
assert.equal((await act("archive")).status,200);
assert.equal((await modify({...write,value:{...draft,id:"new-after-archive",details:{barcode:variants[0].barcode}}})).status,400);
assert.equal(productProblem({...draft,id:"shared-slug",details:{slug:detail.slug}},[{...draft,details:{...detail,archived:true}}]),"");
assert.equal((await db.store()).products.some(p=>p.id===draft.id),false);
assert.equal((await db.store(undefined,true)).orderPhotos[draft.id],draft.photo);
assert.equal((await currentShop()).orderPhotos,undefined);
console.log("PASS | product metadata, inventory, variant checkout, price validation, visibility, archive and privacy");
process.env.VERCEL="1";
function regionRequest(input){
 const req=make(input);
 req.headers.set("x-vercel-forwarded-for","192.0.2.21");
 return req;
}
const child={type:"category",name:"سلاسل",slug:"chains",parent:0,sort:1};
const createdChild=await (await modify(child)).json();
const childId=createdChild.categories.find(c=>c.slug==="chains").id;
assert.equal((await modify({...child,id:0,name:"حلي",slug:"rings",parent:childId})).status,400);
assert.equal((await modify({...child,name:"فرع مكرر"})).status,409);
assert.equal((await modify({type:"category",id:0,name:"حلي",active:false})).status,200);
const hidden=await currentShop();
assert.ok(!hidden.categories.some(c=>c.id===0||c.id===childId));
assert.ok(!hidden.products.some(p=>p.category===0));
assert.equal((await orders.POST(regionRequest({...body,id:crypto.randomUUID(),revision:hidden.revision,total:715}))).status,409);
assert.equal((await modify({type:"category",id:0,name:"حلي",active:true})).status,200);
assert.equal((await modify({type:"settings",value:{...updated,shippingRates:{"الجيزة":35,"أسوان":0},codFee:15,whatsappTemplate:"طلب {order}"}})).status,200);
const regional=await currentShop();
assert.equal(regional.settings.whatsappTemplate,undefined);
const checkout={...body,id:crypto.randomUUID(),revision:regional.revision,customer:{...body.customer,region:"الجيزة"},total:690};
assert.equal((await orders.POST(regionRequest({...checkout,customer:{...body.customer,region:undefined}}))).status,400);
assert.equal((await orders.POST(regionRequest({...checkout,total:675}))).status,409);
assert.equal((await orders.POST(regionRequest(checkout))).status,200);
assert.equal(byId(checkout.id).shipping,35);
assert.equal(byId(checkout.id).cod_fee,15);
assert.equal((await orders.POST(regionRequest({...checkout,id:crypto.randomUUID(),method:"instapay",reference:"12345",total:675}))).status,200);
console.log("PASS | nested categories, visibility, order numbers, shipping rates and cash fees");
const prefs={...updated,shipping:60,shippingRates:{"الجيزة":35},freeShippingFrom:640,codFee:15,
 disabledRegions:["أسوان"],ordersOpen:true,logo:"/api/image/"+crypto.randomUUID(),social:{instagram:"https://instagram.com/example"}};
assert.equal((await modify({type:"settings",value:{...prefs,whatsapp:"01001"}})).status,400);
assert.equal((await modify({type:"settings",value:{...prefs,social:{facebook:"https://facebook.com.unrelated.test"}}})).status,400);
assert.equal((await modify({type:"settings",value:{...prefs,social:{facebook:"javascript:invalid"}}})).status,400);
assert.equal((await modify({type:"settings",value:{...prefs,disabledRegions:["مدينة"]}})).status,400);
assert.equal((await modify({type:"settings",value:prefs})).status,200);
const withFree=await currentShop();
assert.deepEqual(withFree.settings.social,prefs.social);
assert.equal(withFree.settings.logo,prefs.logo);
assert.equal(withFree.settings.freeShippingFrom,640);
assert.deepEqual(withFree.settings.disabledRegions,["أسوان"]);
const place=async(payload)=>orders.POST(regionRequest({...checkout,id:crypto.randomUUID(),revision:withFree.revision,...payload}));
assert.equal((await place({total:655,customer:{...checkout.customer,region:"أسوان"}})).status,409);
assert.equal((await place({total:655})).status,200);
assert.equal(tables.mustafa_orders.at(-1).shipping,0);
assert.equal(tables.mustafa_orders.at(-1).cod_fee,15);
assert.equal((await place({total:640,method:"instapay",reference:"demo-345"})).status,200);
const small=[{id:"gold-0",count:1,price:320}];
assert.equal((await place({items:small,total:335})).status,409);
assert.equal((await place({items:small,total:370})).status,200);
assert.equal((await modify({type:"settings",value:{...prefs,ordersOpen:false}})).status,200);
const paused=await currentShop(),previousCount=tables.mustafa_orders.length;
assert.equal(paused.settings.ordersOpen,false);
assert.equal((await place({total:655,revision:paused.revision})).status,409);
assert.equal(tables.mustafa_orders.length,previousCount);
assert.equal((await tracking(body.id,sessionCookie)).status,200);
console.log("PASS | storefront identity, disabled delivery, server subtotal threshold, separate COD fee, paused orders and tracking");

const slide={image:"/images/hero.webp",title:"عروض اليوم",subtitle:"تشكيلة جديدة",cta:"التسوّق الآن",href:"/products?view=sale"};
const secondSlide={...slide,image:"https://images.example.test/banner.png",title:"اختياراتنا",cta:"",href:""};
const saveSlides=heroSlides=>modify({type:"settings",value:{...prefs,heroSlides}});
const settingsRow=tables.mustafa_settings[0];
assert.deepEqual(paused.settings.heroSlides,[]);
const beforeInvalid=settingsRow.revision;
for(const patch of [
 {image:"javascript:alert(1)"},{image:"https://user:pass@example.test/img"},
 {title:"  "},{cta:""},{href:""},{href:"javascript:alert(1)"},{href:"//example.test"},
 {href:"/\\example.test"},{href:"http://example.test"}
])assert.equal((await saveSlides([{...slide,...patch}])).status,400);
assert.equal((await saveSlides(Array(13).fill(slide))).status,400);
assert.equal(settingsRow.revision,beforeInvalid);
assert.equal((await saveSlides([slide,secondSlide])).status,200);
assert.deepEqual(settingsRow.hero_slides,[slide,secondSlide]);
assert.equal(settingsRow.data.heroSlides,undefined);
assert.deepEqual((await currentShop()).settings.heroSlides,[slide,secondSlide]);
assert.equal((await modify({type:"settings",value:prefs})).status,200);
assert.deepEqual(settingsRow.hero_slides,[slide,secondSlide]);
assert.equal((await saveSlides([secondSlide,slide])).status,200);
const reordered=(await currentShop()).settings;
assert.deepEqual(reordered.heroSlides,[secondSlide,slide]);
assert.equal(reordered.logo,prefs.logo);
assert.equal(reordered.whatsappTemplate,undefined);
assert.equal((await saveSlides([])).status,200);
assert.deepEqual((await currentShop()).settings.heroSlides,[]);
console.log("PASS | hero slide validation, persistence, ordering, clearing and compatibility with other settings updates");
delete process.env.VERCEL;
process.env.VERCEL="1";
// Only the saved list controls checkout, even when all prices use the default.
const saveRegions=(shippingRegions,shippingRates={},disabledRegions=[])=>modify({type:"settings",
 value:{...updated,shipping:60,codFee:0,freeShippingFrom:null,shippingRegions,shippingRates,disabledRegions,ordersOpen:true}});
const regionalOrder=async (region,shipping,revision)=>{
 revision??=(await currentShop()).revision;
 const order={...body,revision,id:crypto.randomUUID(),total:640+shipping,customer:{...body.customer,region}};
 const req=regionRequest(order);
 req.headers.set("x-vercel-forwarded-for","192.0.2.25");
 return orders.POST(req);
};
for(const invalid of [["القاهرة","القاهره"],["أسوان","اسوان"],[""],["   "],["__proto__"],["<b>محافظة</b>"]]){
 assert.equal((await saveRegions(invalid)).status,400);
}
assert.equal((await saveRegions(["الجيزة"],{"محذوفة":15})).status,400);
assert.equal((await saveRegions(["القاهرة","العاصمة الجديدة"],{})).status,200);
const savedRegions=await currentShop();
assert.deepEqual(savedRegions.settings.shippingRegions,["القاهرة","العاصمة الجديدة"]);
assert.equal((await regionalOrder(undefined,60)).status,400);
assert.equal((await regionalOrder("الجيزة",60)).status,409);
assert.equal((await regionalOrder("العاصمة الجديدة",60)).status,200);
const historical=tables.mustafa_orders.at(-1);
assert.equal(historical.shipping,60);
assert.equal((await saveRegions(["العاصمة الإدارية","الجيزة","أسوان"],{"العاصمة الإدارية":35,"الجيزة":0},["أسوان"])).status,200);
assert.equal((await regionalOrder("العاصمة الجديدة",60)).status,409);
assert.equal((await regionalOrder("العاصمة الإدارية",35,savedRegions.revision)).status,409);
assert.equal((await regionalOrder("العاصمة الإدارية",0)).status,409);
assert.equal((await regionalOrder("العاصمة الإدارية",35)).status,200);
assert.equal((await regionalOrder("الجيزة",0)).status,200);
assert.equal((await regionalOrder("أسوان",60)).status,409);
assert.equal((await saveRegions([])).status,200);
assert.deepEqual((await currentShop()).settings.shippingRegions,[]);
assert.equal((await regionalOrder("القاهرة",60)).status,409);
assert.equal(historical.customer.region,"العاصمة الجديدة");
assert.equal(historical.shipping,60);
console.log("PASS | shipping region CRUD, duplicate names, mandatory selection, rate validation, stale and disabled regions, old orders");
delete process.env.VERCEL;
delete mocked.SUPABASE_SECRET_KEY;
assert.equal((await orders.POST(make(testOrder))).status,503);
assert.equal((await shop.GET(make())).status,503);
console.log("PASS | isolated Supabase REST simulation: catalog, settings, shipping, hidden items, permissions, checkout, duplicate handling, data privacy, payment reviews, Paymob, failed writes");
