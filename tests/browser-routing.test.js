import test from 'node:test';
import assert from 'node:assert/strict';
import {accountUsesPersonal} from '../lib/browser-routing.js';
test('local filling can use personal Chrome history without changing the form browser',()=>{
 assert.equal(accountUsesPersonal({browserMode:'dedicated',justjoinBrowserMode:'personal'}),true);
 assert.equal(accountUsesPersonal({browserMode:'personal',justjoinBrowserMode:'dedicated'}),false);
 assert.equal(accountUsesPersonal({browserMode:'personal'}),true);
 assert.equal(accountUsesPersonal({browserMode:'dedicated'}),false);
});
