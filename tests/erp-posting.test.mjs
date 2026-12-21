import test from "node:test";
import assert from "node:assert/strict";
import { buildSourcePosting } from "../src/features/erp/posting.mjs";

test("maps POS sale to cash/bank debit and revenue credit",()=>{
 const p=buildSourcePosting({sourceType:"pos_sale",sourceId:"INV-1",amountMinor:12500,paymentAccountId:"cash",revenueAccountId:"sales"});
 assert.deepEqual(p.lines,[{accountId:"cash",direction:"debit",amountMinor:12500},{accountId:"sales",direction:"credit",amountMinor:12500}]);
});
test("maps goods receipt to inventory debit and payable credit",()=>{
 const p=buildSourcePosting({sourceType:"purchase_receipt",sourceId:"GR-1",amountMinor:5000,inventoryAccountId:"stock",payableAccountId:"suppliers"});
 assert.equal(p.lines[0].direction,"debit");assert.equal(p.lines[1].direction,"credit");
});
test("maps payroll accrual to wage expense and payroll payable",()=>{
 const p=buildSourcePosting({sourceType:"payroll_accrual",sourceId:"PAY-2026-12",amountMinor:90000,payrollExpenseAccountId:"wages",payrollPayableAccountId:"payroll-due"});
 assert.equal(p.lines[0].accountId,"wages");assert.equal(p.lines[1].accountId,"payroll-due");
});
test("rejects missing mappings, invalid amounts, duplicate accounts and unknown sources",()=>{
 assert.throws(()=>buildSourcePosting({sourceType:"pos_sale",sourceId:"INV-1",amountMinor:100,revenueAccountId:"sales"}),/MISSING_PAYMENT_ACCOUNT/);
 assert.throws(()=>buildSourcePosting({sourceType:"pos_sale",sourceId:"INV-1",amountMinor:0,paymentAccountId:"cash",revenueAccountId:"sales"}),/INVALID_AMOUNT/);
 assert.throws(()=>buildSourcePosting({sourceType:"pos_sale",sourceId:"INV-1",amountMinor:100,paymentAccountId:"cash",revenueAccountId:"cash"}),/POSTING_ACCOUNTS_MUST_DIFFER/);
 assert.throws(()=>buildSourcePosting({sourceType:"mystery",sourceId:"x",amountMinor:100}),/UNSUPPORTED_SOURCE_TYPE/);
});
