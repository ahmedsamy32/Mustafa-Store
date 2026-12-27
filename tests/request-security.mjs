import assert from "node:assert/strict";
import {readBytes,readJson} from "../lib/request-body.ts";
import {throttle} from "../lib/request-limits.ts";

const url="https://shop.example.test";
function stream(values,extra={}){
 const body=new ReadableStream({start(c){
  for(const value of values)c.enqueue(new TextEncoder().encode(value));
  c.close();
 }});
 return new Request(url,{method:"POST",body,duplex:"half",headers:{"Content-Type":"application/json",...extra}});
}
assert.deepEqual(await readJson(stream(['{"i":','1}']),7),{data:{i:1}});
assert.equal((await readBytes(stream(["1","23","4"]),3)).status,413);
assert.equal((await readBytes(stream(["abcd"],{"content-length":"2"}),3)).status,413);
assert.equal((await readBytes(stream(["{}"],{"content-length":"5000"}),4096)).status,413);
assert.equal((await readBytes(stream(["{}"],{"content-length":"3"}),8)).status,400);
assert.equal((await readJson(stream(["invalid"]),32)).status,400);
assert.equal((await readJson(stream(["{}"],{"content-type":"text/plain"}),32)).status,415);

process.env.VERCEL="1";
const user=ip=>new Request(url,{headers:{"x-vercel-forwarded-for":ip}});
const one=user("192.0.2.1"), two=user("192.0.2.2");
for(let i=0;i<8;i++)assert.equal(throttle(one,"login",30000),null);
const wait=throttle(one,"login",30000);
assert.equal(wait.status,429);
assert.equal(wait.headers.get("retry-after"),"30");
assert.equal(throttle(two,"login",30000),null);
assert.equal(throttle(one,"checkout",30000),null);
assert.equal(throttle(one,"login",60000),null);
console.log("PASS | request byte limits, JSON handling and separate per-client windows");
