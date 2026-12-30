import assert from 'node:assert/strict';
import {move,report,OUT,IN} from './report.js';
const R=(r,rv,d=300)=>({r,d,rv}),rec=o=>Array.from({length:30},(_,i)=>o[i]);
assert.equal(move(R(12),R(8)),4);
assert.equal(move(R(5),R(9)),-4);
assert.equal(move(R(50),R(0)),OUT);
assert.equal(move(R(0),R(50)),IN);
assert.equal(move(R(50),R(0,0,40)),0,'40위까지만 봤으면 50위에서 이탈했는지 모름');
assert.equal(move(undefined,R(3)),0);
const items=[
  {name:'가',goal:5,rec:rec({21:R(20,100),27:R(4,103),28:R(6,104),29:R(8,110)})},
  {name:'가',rec:rec({22:R(3,90),26:R(5),27:R(7),28:R(9),29:R(12,110)})},
  {name:'나',rec:rec({29:R(1)})}];
const d7=report(items,7),d1=report(items,1);
assert.deepEqual([d7.base,d7.end,d7.rows.length,d7.wait.length],[22,29,2,1]);
assert.equal(d7.rows[0].it,items[1]);
assert.equal(d7.rows[0].delta,-9);
assert.equal(d7.rows[1].from,27,'시작일 기록이 없으면 그 뒤 첫 기록');
assert.equal(d7.falling.length,1);
assert.deepEqual([d7.topOut.length,d7.missed.length,d7.names[0].rv],[1,1,20]);
assert.equal(d1.rows.find(x=>x.it===items[0]).delta,-2);
assert.equal(report([{name:'x',rec:rec({28:R(3),27:R(4)})}],1).rows[0].delta,1,'오늘 조회 전이면 어제가 끝 날');
assert.equal(report([],7).rows.length,0);
console.log('ok');
