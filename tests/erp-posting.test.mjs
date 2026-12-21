import test from "node:test";
import assert from "node:assert/strict";
import { buildSourcePosting, buildPayrollPosting } from "../src/features/erp/posting.mjs";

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

test("posts payroll gross expense, net payable and deductions payable as a balanced entry",()=>{
 const p=buildPayrollPosting({sourceId:"PAY-1",grossMinor:100000,netMinor:90000,deductionsMinor:10000,payrollExpenseAccountId:"wages",payrollPayableAccountId:"net-payable",deductionsPayableAccountId:"deductions"});
 assert.deepEqual(p.lines,[
  {accountId:"wages",direction:"debit",amountMinor:100000},
  {accountId:"net-payable",direction:"credit",amountMinor:90000},
  {accountId:"deductions",direction:"credit",amountMinor:10000},
 ]);
 assert.equal(p.lines.filter(x=>x.direction==="debit").reduce((a,x)=>a+x.amountMinor,0),p.lines.filter(x=>x.direction==="credit").reduce((a,x)=>a+x.amountMinor,0));
});
test("payroll posting permits zero deductions without a deductions account",()=>{
 const p=buildPayrollPosting({sourceId:"PAY-2",grossMinor:90000,netMinor:90000,deductionsMinor:0,payrollExpenseAccountId:"wages",payrollPayableAccountId:"payable"});
 assert.equal(p.lines.length,2);
});
test("payroll posting rejects mismatched totals and reused accounts",()=>{
 assert.throws(()=>buildPayrollPosting({sourceId:"PAY-3",grossMinor:100,netMinor:80,deductionsMinor:10,payrollExpenseAccountId:"wages",payrollPayableAccountId:"payable"}),/INVALID_PAYROLL_TOTALS/);
 assert.throws(()=>buildPayrollPosting({sourceId:"PAY-4",grossMinor:100,netMinor:80,deductionsMinor:20,payrollExpenseAccountId:"wages",payrollPayableAccountId:"wages",deductionsPayableAccountId:"deductions"}),/POSTING_ACCOUNTS_MUST_DIFFER/);
});
