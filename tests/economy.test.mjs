import test from 'node:test';
import assert from 'node:assert/strict';
import { pickTradeValue, rookieContractTerms } from '../dist/economy.js';

test('rookie deals and first-round trade values distinguish early and late picks', () => {
  const first = rookieContractTerms(1,0,36);
  const last = rookieContractTerms(1,35,36);
  assert.equal(first.salary,14.3);
  assert(first.salary>last.salary);
  assert(last.salary>rookieContractTerms(2,0,36).salary);
  assert(rookieContractTerms(7,35,36).salary>=.89);

  const slots = new Map([['early',0],['late',1]]);
  const early = { originalTeamId:'early', round:1, season:2 };
  const late = { ...early, originalTeamId:'late' };
  assert(pickTradeValue(early,1,slots)>pickTradeValue(late,1,slots));
  assert(pickTradeValue(early,1,slots)>pickTradeValue({...early,season:3},1,slots));
});
