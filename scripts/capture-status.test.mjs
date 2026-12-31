import test from 'node:test';
import assert from 'node:assert/strict';
import {captureStatus} from '../src/frontend/src/lib/captureStatus.ts';
test('A successful file refresh cannot advance the saved order time',()=>{
 const day={rows:[{row:{kind:'order'},stamp:'2024-01-30 19:12:34'},{row:{kind:'note'},stamp:'2024-01-31 11:09:00'}],note:'VWAP | Mobile · Pending reconciliation\ntext\n'.repeat(3)};
 assert.equal(captureStatus([day]),'Last saved order · 2024-01-30 19:12:34 ET · 3 pending trade notes. P&L may be incomplete.');
 assert.equal(captureStatus([{rows:[{row:{kind:'order'},stamp:'2024-01-31 11:08:00'}],note:''},{...day,note:''}]),'Last saved order · 2024-01-31 11:08:00 ET');
 assert.equal(captureStatus([]),'No timestamped orders saved');
});
