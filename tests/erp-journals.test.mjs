import test from "node:test";
import assert from "node:assert/strict";
import { buildBalancedJournal, accountBalanceFromJournalLines } from "../src/features/erp/journals.mjs";

const base = { tenantId:"tenant-a", branchId:"branch-a", actorId:"user-a", sourceType:"manual", sourceId:"source-1", idempotencyKey:"123e4567-e89b-42d3-a456-426614174000" };

test("builds a balanced multi-line journal using integer halalas", () => {
 const journal=buildBalancedJournal({...base,lines:[{accountId:"cash",direction:"debit",amountMinor:12500},{accountId:"sales",direction:"credit",amountMinor:12500}]});
 assert.equal(journal.totalDebitMinor,12500); assert.equal(journal.totalCreditMinor,12500); assert.equal(journal.lines.length,2);
});

test("rejects more than 99 lines so header plus lines stay within transaction limits", () => {\n const lines=Array.from({length:100},(_,i)=>({accountId:i===0?"cash":"sales",direction:i===0?"debit":"credit",amountMinor:100}));\n assert.throws(()=>buildBalancedJournal({...base,lines}),/INVALID_JOURNAL_LINES/);\n});\n\ntest("rejects unbalanced and one-sided journals", () => {
 assert.throws(()=>buildBalancedJournal({...base,lines:[{accountId:"cash",direction:"debit",amountMinor:100},{accountId:"sales",direction:"credit",amountMinor:99}]}),/JOURNAL_NOT_BALANCED/);
 assert.throws(()=>buildBalancedJournal({...base,lines:[{accountId:"cash",direction:"debit",amountMinor:100}]}),/INVALID_JOURNAL_LINES/);
});

test("rejects duplicate zero negative fractional and unsafe amounts", () => {
 for(const amountMinor of [0,-1,1.5,Number.MAX_SAFE_INTEGER+1]) assert.throws(()=>buildBalancedJournal({...base,lines:[{accountId:"cash",direction:"debit",amountMinor},{accountId:"sales",direction:"credit",amountMinor}]}));
});

test("rejects invalid directions and missing accounts", () => {
 assert.throws(()=>buildBalancedJournal({...base,lines:[{accountId:"cash",direction:"sideways",amountMinor:10},{accountId:"sales",direction:"credit",amountMinor:10}]}),/INVALID_DIRECTION/);
 assert.throws(()=>buildBalancedJournal({...base,lines:[{accountId:"",direction:"debit",amountMinor:10},{accountId:"sales",direction:"credit",amountMinor:10}]}),/INVALID_ACCOUNT/);
});

test("calculates debit-normal account balances", () => {
 assert.equal(accountBalanceFromJournalLines([{accountId:"cash",direction:"debit",amountMinor:1000},{accountId:"cash",direction:"credit",amountMinor:250}],"cash",500),1250);
});
