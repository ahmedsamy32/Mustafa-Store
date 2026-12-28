import assert from "node:assert/strict";
import {dateOf,metrics,searchOrders,ordersCsv,whatsapp,contactText} from "../lib/order-tools.ts";
const created=Date.parse("2026-01-01T22:30:00Z");
const today=dateOf(created);
assert.equal(today,"02/01/2026");
const base={
 id:"acd50037-150b-4a64-8c12-266cff104ae1",status:"new",created,method:"cod",payment:"pending",total:750,shipping:60,
 items:[{name:"ساعة كلاسيك",price:690,count:1}],reference:"",
 customer:{name:"أحمد عادل",phone:"01033445566",city:"المنصورة",address:"شارع الجامعة",email:"",note:""}
};
const list=[
 base,{...base,status:"cancelled",payment:"paid"},
 {...base,status:"confirmed",payment:"paid"},{...base,status:"delivered",payment:"paid"},
 {...base,status:"sent",payment:"review"},{...base,status:"delivered",payment:"reversed"},
 {...base,created:created-3600000}
];
assert.deepEqual(metrics(list,today),{fresh:1,sales:1500,waiting:4});
for(const q of ["أَحمد","احمد عادل","#ACD50037","٠١٠٣٣٤٤٥٥٦٦","+20 1033445566"])assert.equal(searchOrders([base],q).length,1);
assert.equal(searchOrders([base],"unknown").length,0);
const numbered={...base,order_number:"MS-1001"};
assert.equal(searchOrders([numbered],"#MS-١٠٠١").length,1);
assert.equal(new URL(whatsapp(numbered,"{order} {status}")).searchParams.get("text"),"MS-1001 جديد");
assert.ok(ordersCsv([numbered]).includes("MS-1001"));
const link=new URL(whatsapp(base));
assert.equal(link.pathname,"/201033445566");
assert.match(link.searchParams.get("text"),/#ACD50037.*جديد/);
assert.equal(contactText(base),"أحمد عادل\n01033445566\nالمنصورة، شارع الجامعة");
const csv=ordersCsv([{...base,customer:{...base.customer,name:'أحمد، "عادل"',note:" =1+1"}}]);
assert.equal(csv.charCodeAt(0),0xfeff);
assert.ok(csv.includes('"أحمد، ""عادل"""'));
assert.ok(csv.includes('"\' =1+1"'));
console.log("PASS | Cairo day boundary, KPIs, Arabic and English order search, contact links and CSV escaping");
