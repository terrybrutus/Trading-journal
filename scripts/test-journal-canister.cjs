const assert=require("node:assert/strict");
const path=require("node:path");
const {PocketIc,PocketIcServer,createIdentity}=require("@dfinity/pic");
const {randomUUID}=require("node:crypto");
const idlFactory=({IDL})=>{
 const t=IDL.Text,n=IDL.Nat,b=IDL.Vec(IDL.Nat8);
 return IDL.Service({pyList:IDL.Func([],[IDL.Vec(IDL.Tuple(t,t,n))],["query"]),
 pyRead:IDL.Func([t,t,n],[b],["query"]),pyChunk:IDL.Func([t,t,n,b],[],[]),
 pyCommit:IDL.Func([t,t,t,n],[],[]),pyRemoveImage:IDL.Func([t,t],[],[])});
};
(async()=>{
 const server=await PocketIcServer.start();let pic;
 try{
 pic=await PocketIc.create(server.getUrl());
 const {actor}=await pic.setupCanister({idlFactory,wasm:path.resolve(__dirname,"../src/backend/dist/backend.wasm")});
 await assert.rejects(actor.pyList());
 const a=createIdentity("qa-owner"), b=createIdentity("qa-other");actor.setIdentity(a);
 const file="chart.image",rev=randomUUID(),bytes=Uint8Array.of(1,2,3);
 await actor.pyChunk(file,rev,0n,bytes);assert.equal((await actor.pyList()).length,0);
 await actor.pyCommit(file,rev,"",1n);
 assert.deepEqual(await actor.pyList(),[[file,rev,1n]]);
 assert.deepEqual(Array.from(await actor.pyRead(file,rev,0n)),[1,2,3]);
 actor.setIdentity(b);assert.deepEqual(await actor.pyList(),[]);
 await assert.rejects(actor.pyRead(file,rev,0n));await actor.pyRemoveImage(file,rev);
 actor.setIdentity(a);assert.equal((await actor.pyList()).length,1);
 await actor.pyRemoveImage(file,rev);assert.deepEqual(await actor.pyList(),[]);
 if(process.argv.includes("--bridge")){
   console.log("READY");
   const lines=require("node:readline").createInterface({input:process.stdin});
   for await(const line of lines){
     const {id,op,args:[name,version,index,data]}=JSON.parse(line);
     try{
       let value;
       if(op==="list")value=(await actor.pyList()).map(([n,v,c])=>[n,v,Number(c)]);
       else if(op==="read")value=Buffer.from(await actor.pyRead(name,version,BigInt(index))).toString("base64");
       else if(op==="chunk")await actor.pyChunk(name,version,BigInt(index),Buffer.from(data,"base64"));
       else if(op==="commit")await actor.pyCommit(name,version,index,BigInt(data));
       else if(op==="remove")await actor.pyRemoveImage(name,version);
       else throw Error("Unknown operation");
       console.log(JSON.stringify({id,value}));
     }catch(e){console.log(JSON.stringify({id,error:String(e)}));}
   }
 }
 console.log("PASS · compiled canister, private user storage, atomic commit, screenshot removal");
 }finally{if(pic)await pic.tearDown();await server.stop();}
})().catch(e=>{console.error(e);process.exitCode=1;});
