// Run only on a private host. No trading endpoints or live account discovery.
import {createServer} from "node:http";
import {timingSafeEqual} from "node:crypto";
import {pathToFileURL} from "node:url";
const origin="https://profit-yellow-kvx.caffeine.xyz";
const paths=new Set(["account/item","order/deps","fill/ldeps","cashBalanceLog/deps","contract/items","auth/renewaccesstoken"]);
const validId=id=>Number.isSafeInteger(id)&&id>0;
function requireValid(ok){if(!ok)throw Error("Account, scope or response mismatch")}
function date(d){requireValid(d&&Number.isInteger(d.year)&&d.month>=1&&d.month<=12&&d.day>=1&&d.day<=31);return [d.year,String(d.month).padStart(2,"0"),String(d.day).padStart(2,"0")].join("-")}
export function reader(env,request=fetch){
 const account=env.PY_CHALLENGE,id=Number(env.PY_DEMO_ID),currency=Number(env.PY_USD_CURRENCY_ID);
 let token=env.PY_DEMO_READ_TOKEN,renew=Date.now()+30*60_000;
 requireValid(env.PY_DEMO_READ_ONLY==="confirmed"&&/^LTE\d{6,}$/.test(account)&&validId(id)&&validId(currency)&&token);
 async function get(path,params={}){
 requireValid(paths.has(path));
 const url=new URL("https://demo.tradovateapi.com/v1/"+path);url.search=new URLSearchParams(params);
 const res=await request(url,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw Error("Demo read failed "+res.status);
 return res.json()
 }
 async function groups(path,key,ids){
 const out=[];for(let i=0;i<ids.length;i+=50)out.push(...await get(path,{[key]:ids.slice(i,i+50).join(",")}));return out
 }
 return async()=>{
 if(Date.now()>=renew){
 const result=await get("auth/renewaccesstoken");requireValid(typeof result.accessToken==="string"&&result.accessToken);
 token=result.accessToken;renew=Date.now()+30*60_000;
 }
 const a=await get("account/item",{id});requireValid(a.id===id&&a.name===account);
 const orders=await get("order/deps",{masterid:id});
 requireValid(orders.every(o=>o.accountId===id&&validId(o.id)&&validId(o.contractId)));
 const byId=new Map(orders.map(o=>[o.id,o]));
 const fills=await groups("fill/ldeps","masterids",[...byId.keys()]);
 requireValid(fills.every(f=>validId(f.id)&&byId.has(f.orderId)&&byId.get(f.orderId).contractId===f.contractId&&f.active===true&&(!("accountId" in f)||f.accountId===id)));
 const contracts=await groups("contract/items","ids",[...new Set(fills.map(f=>f.contractId))]);
 const names=new Map(contracts.map(c=>[c.id,c.name]));
 const logs=await get("cashBalanceLog/deps",{masterid:id});
 requireValid(logs.every(l=>l.accountId===id&&l.currencyId===currency&&validId(l.id)));
 return {account,checked:Date.now(),fills:fills.map(f=>({id:String(f.id),order:String(f.orderId),at:f.timestamp,date:date(f.tradeDate),symbol:names.get(f.contractId),side:f.action,qty:f.qty,price:f.price})),cash:logs.map(l=>({id:String(l.id),date:date(l.tradeDate),kind:l.cashChangeType,delta:l.delta,amount:l.amount}))}
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const key=process.env.PY_READER_KEY;
 requireValid(/^pyro_[A-Za-z0-9_-]{43,}$/.test(key)&&key!==process.env.PY_DEMO_READ_TOKEN);
 const expected=Buffer.from("Bearer "+key),poll=reader(process.env);
 let cached;
 async function tick(){
 try{cached=JSON.stringify(await poll())}catch{cached=undefined;console.warn("Challenge refresh unavailable. Check read authorization or data coverage.")}
 setTimeout(tick,120000)
 }
 void tick();
 createServer((req,res)=>{
 res.setHeader("Cache-Control","no-store");
 if(req.url!=="/challenge"||req.headers.origin!==origin)return res.writeHead(404).end();
 res.setHeader("Access-Control-Allow-Origin",origin);
 if(req.method==="OPTIONS")return res.writeHead(204,{"Access-Control-Allow-Methods":"GET","Access-Control-Allow-Headers":"Authorization"}).end();
 const actual=Buffer.from(req.headers.authorization??"");
 if(req.method!=="GET"||actual.length!==expected.length||!timingSafeEqual(actual,expected))return res.writeHead(403).end();
 if(!cached)return res.writeHead(503).end();
 res.writeHead(200,{"Content-Type":"application/json"}).end(cached)
 }).listen(8787,"127.0.0.1")
}
