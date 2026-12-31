import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {performanceFor} from '../src/frontend/src/lib/performance.ts';
const src=readFileSync(new URL('../src/frontend/src/lib/journalCloud.ts',import.meta.url),'utf8');
const {renderEntries}=await import('data:text/javascript,'+encodeURIComponent(stripTypeScriptTypes(src.slice(src.indexOf('export function renderEntries')))));
test('A stale display average never replaces exact partial fills',()=>{
 const order={key:'buy',kind:'order',side:'Buy',symbol:'MNQH7',qty:11,price:27771.27};
 const snapshot=(...r)=>({trades:[['py-tradovate-records/LTE123456',r]],images:{},fields:{}});
 const first=snapshot(order),exact=snapshot({...order,price:27771.272727272728,executionIds:['1','2','3'],commission:5.5},{...order,key:'sell',side:'Sell',price:27778.50});
 for(const set of [[first,exact],[exact,first],[exact,first,first]]){
 const {records}=renderEntries(set);
 const rows=[...records.values()].map(({row},i)=>({row,stamp:'2026-12-30 18:1'+(6+i)+':00'}));
 assert.equal(rows.length,2);
 assert.equal(performanceFor([{date:'2026-12-31',rows}]).trades[0].pnl,159);
 }
});
