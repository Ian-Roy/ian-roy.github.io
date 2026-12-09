import {test} from 'node:test';
import assert from 'node:assert/strict';
import {directEscape} from '../src/tools.ts';

test('safe shore at the center respects speed and the tie rule',()=>{
  assert.equal(directEscape(0,0,0,Math.PI,3).safe,true);
  assert.equal(directEscape(0,0,0,Math.PI,3.25).safe,false);
  assert.equal(directEscape(0,0,0,Math.PI,Math.PI).safe,false);
  assert.equal(directEscape(0,0,0,2,2).safe,false);
});
test('moving the boat and monster changes the direct escape estimate',()=>{
  const before=directEscape(0,0,0,Math.PI,4);
  const after=directEscape(-.24,0,0,Math.PI,4);
  assert.equal(before.safe,false);assert.equal(after.safe,true);
  assert.equal(directEscape(-.24,0,Math.PI,Math.PI,4).safe,false);
});
