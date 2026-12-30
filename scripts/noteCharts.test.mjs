import test from 'node:test';
import assert from 'node:assert/strict';
import {chartHistory,pairCharts} from '../src/frontend/src/lib/noteCharts.ts';
const date='2026-01-02', a='mnq-pass-20260102-1300-test',b='mnq-pass-20260102-1314-test';
const first='13:00 ET · Plan\nNo execution',both=first+'\n\n13:14 ET · Follow-up\nExit lesson';
test('Cumulative device snapshots and reversed gallery',()=>{
 const revisions=[{time:2,value:both,ids:[b,a]},{time:1,value:first,ids:[a]}];
 const blocks=pairCharts(both,date,[b,a],chartHistory(revisions,both));
 assert.deepEqual(blocks.map(v=>v.charts),[[a],[b]]);
 assert.deepEqual(pairCharts(both,date,[b]).map(v=>v.charts),[[],[b]]);
});
test('Do not infer ambiguous, cross-session or duplicate matches',()=>{
 assert.deepEqual(pairCharts(first,date,[a,a.replace('mnq-pass','observation')])[0].charts,[]);
 assert.deepEqual(pairCharts(first,'2026-01-03',[a])[0].charts,[]);
 assert.deepEqual(pairCharts(first+'\n'+first,date,[a]).flatMap(v=>v.charts),[]);
});
test('Local numbering survives a missing image',()=>{
 const ids=[3,1,4].map(i=>'noon-20260102-'+i+'-x');
 const blocks=pairCharts('A · Charts 1–2 · Pass\nB · Charts 3–4 · Idea',date,ids);
 assert.deepEqual(blocks.map(v=>v.charts),[[ids[1]],[ids[0],ids[2]]]);
});
test('Old observation heading still works',()=>{
 const id='pass-20260102-1300-1-test';
 assert.deepEqual(pairCharts('Jan 2 | 1:00 p.m. ET | MNQ | PASS',date,[id])[0].charts,[id]);
});
test("Consolidated snapshot links charts without device history",()=>{
const ids=["mobile-2026-01-02-1130-x","mobile-2026-01-02-1326-x","mnq-20260102-1900-2-a","mnq-20260102-1900-1-b"];
const note="Chart set · Mobile · 11:16–12:00\n11:16 ET · Entry\n\nChart set · Mobile · 13:26–13:34\n13:26 ET · Second\n\nChart set · MNQ · 19:00\nEvening";
const blocks=pairCharts(note,date,ids);
assert.deepEqual(blocks.map(b=>b.charts),[[ids[0]],[ids[1]],[ids[3],ids[2]]]);
assert.equal(blocks[2].text,"Evening");
});
