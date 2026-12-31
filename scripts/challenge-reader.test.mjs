import test from "node:test";
import assert from "node:assert/strict";
import {reader} from "./challenge-reader.mjs";
import {session,reconcile,reports} from "../src/frontend/src/lib/challenge.ts";
const account="LTE123456",date="2026-07-07";
const env={PY_CHALLENGE:account,PY_DEMO_ID:"71",PY_USD_CURRENCY_ID:"1",PY_DEMO_READ_TOKEN:"test-only",PY_DEMO_READ_ONLY:"confirmed"};
function fixture(){
 const d={year:2026,month:7,day:7};
 return {"account/item":{id:71,name:account},"order/deps":[1,2].map(id=>({id,accountId:71,contractId:42})),
 "contract/items":[{id:42,name:"MNQH7"}],
 "fill/ldeps":[100,100.5,101].map((price,i)=>({price,id:10+i,orderId:i<2?1:2,action:i<2?"Buy":"Sell",qty:i<2?1:2,contractId:42,active:true,tradeDate:d,timestamp:"2026-07-06T22:01:0"+i+"Z"})),
 "cashBalanceLog/deps":[99.5,99,98,101].map((amount,i)=>({amount,id:i+21,accountId:71,currencyId:1,delta:[-.5,-.5,-1,3][i],cashChangeType:i===3?"TradePaired":"Commission",tradeDate:d}))}
}
async function fetchFeed(data=fixture()){
 return reader(env,async(url,options)=>{
 assert.equal(url.origin,"https://demo.tradovateapi.com");assert.equal(options.method,"GET");assert.equal(options.redirect,"error");
 assert.ok(["account/item?id=71","order/deps?masterid=71","fill/ldeps?masterids=1%2C2","contract/items?ids=42","cashBalanceLog/deps?masterid=71"].includes(url.href.split("/v1/")[1]));
 return {ok:true,json:async()=>data[url.pathname.slice(4)]};
 })();
}
test("Reader is disabled by default and rejects mismatched accounts",async()=>{
 assert.throws(()=>reader({...env,PY_DEMO_READ_ONLY:""}));
 assert.throws(()=>reader({...env,PY_CHALLENGE:"LIVE123456"}));
 for(const key of ["account/item","order/deps","fill/ldeps","cashBalanceLog/deps"]){
 const d=fixture();if(key==="account/item")d[key].name="LTE999999";else d[key][0].accountId=88;
 await assert.rejects(fetchFeed(d))
 }
});
test("GET-only reader, partial fills and costs survive replay",async()=>{
 const feed=await fetchFeed(),r=reconcile(feed,account,date,[]),rows=r.snapshot.trades[0][1];
 assert.equal(r.closed,1);assert.equal(r.pnl,1);assert.equal(rows[0].price,100.25);
 assert.deepEqual(reconcile(feed,account,date,rows),r);
 assert.throws(()=>reconcile(feed,account,date,[...rows,{...rows[0],key:"later"}]));
 assert.throws(()=>reconcile(feed,"LTE999999",date,[]))
});
test("Conflicts, repeat executions, open trades and incomplete cash fail closed",async()=>{
 for(const change of [f=>f.fills.pop(),f=>f.fills.push(f.fills[0]),f=>f.cash.shift(),f=>f.cash.pop(),f=>f.fills[0].price++,f=>f.cash[1].amount++]){
 const f=await fetchFeed();change(f);assert.throws(()=>reconcile(f,account,date,[]))
 }
});
test("Eastern rollover and different-account reports",()=>{
 assert.equal(session("2026-07-06T21:59:59Z"),"2026-07-06");assert.equal(session("2026-07-06T22:00:00Z"),date);
 assert.equal(session("2026-12-30T23:00:00Z"),"2026-12-31");
 assert.throws(()=>reports(account,"Account\nLIVE000","Account\nLIVE000"))
});
