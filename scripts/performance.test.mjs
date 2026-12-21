import test from 'node:test';
import assert from 'node:assert/strict';
import {performanceFor,stats} from '../src/frontend/src/lib/performance.ts';
const day=(date,...entries)=>({date,rows:entries.map((row,i)=>({row,stamp:date+" 09:0"+i+":00"}))});
const fill=(qty,price,symbol="MNQZ6")=>({kind:'order',symbol,price,side:qty>0?"Buy":"Sell",qty:Math.abs(qty)});
test('scale in, partial exit, reversal, unmatched and unsupported',()=>{
const a=performanceFor([day('2026-01-01',fill(1,100),fill(1,110),fill(-1,115),fill(-2,120),fill(1,130),fill(1,90),fill(1,9,'XYZ'))]);
assert.deepEqual(a.trades.map(x=>[x.side,x.pnl,x.move,x.minutes]),[['Long',50,12.5,3],['Short',-20,10,1]]);
assert.equal(a.open,1);assert.equal(a.skipped,1);
});
test('cross-session fills, independent contracts, and overlapping report',()=>{
const a=performanceFor([day('2026-01-02',fill(-1,110),fill(2,97,'MESZ2026'),{kind:'pair',symbol:'MNQZ6',pnl:20}),day('2026-01-01',fill(1,100),fill(-2,100,'MESZ2026'))]);
assert.deepEqual(a.trades.map(t=>t.pnl),[20,30]);assert.equal(a.open,0);
});
test('recorded prices and excursions are optional and separate from realized results',()=>{
const a=performanceFor([day('2026-01-02',{pnl:4,entry:100,exit:102,initialStop:95,initialTarget:110,maePoints:1,mfePoints:3},{pnl:-2})]);
const [x,y]=a.trades;assert.deepEqual([x.stop,x.target,x.mae,x.mfe,x.move],[5,10,1,3,2]);assert.equal(y.mae,undefined);assert.equal(y.stop,undefined);
});
test('profit factor, expectancy, drawdown and giveback',()=>{
const s=stats([100,-20,-30,0,10]);assert.deepEqual([s.pf,s.expectancy,s.dd,s.maxLosses,s.giveback],[2.2,12,50,2,40]);assert.equal(stats([]).pf,undefined);assert.equal(stats([1]).pf,Infinity);assert.equal(stats([-40]).giveback,undefined);
});

test("Lucid incomplete previous day cannot contaminate the next session",()=>{
 const newer=day("2026-01-02",fill(3,100),fill(-2,101),fill(-1,102),fill(3,104));
 const a=performanceFor([day("2026-01-01",fill(-1,110)),{...newer,sessionFlat:true}]);
 assert.equal(a.trades.length,1);assert.equal(a.trades[0].pnl,8);assert.equal(a.open,1);assert.equal(a.skipped,1);
});
