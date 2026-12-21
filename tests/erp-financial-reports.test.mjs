import test from "node:test";
import assert from "node:assert/strict";
import {buildFinancialReport} from "../src/features/erp/financial-reports.mjs";
const row=(id,data)=>({$id:id,...data});
test("builds balanced trial balance, P&L and balance sheet from journaled rows",()=>{
 const journals=[row("j1",{}),row("j2",{})];
 const accounts=[row("cash",{name:"Cash",account_type:"cash"}),row("sales",{name:"Sales",account_type:"revenue"}),row("expense",{name:"Expense",account_type:"expense"}),row("equity",{name:"Capital",account_type:"equity"})];
 const lines=[row("l1",{journal_id:"j1",account_id:"cash",direction:"debit",amount_minor:10000}),row("l2",{journal_id:"j1",account_id:"equity",direction:"credit",amount_minor:10000}),row("l3",{journal_id:"j2",account_id:"cash",direction:"credit",amount_minor:2000}),row("l4",{journal_id:"j2",account_id:"sales",direction:"credit",amount_minor:5000}),row("l5",{journal_id:"j2",account_id:"expense",direction:"debit",amount_minor:3000})];
 const report=buildFinancialReport({accountRows:accounts,journalRows:journals,lineRows:lines,branchId:"b1"});
 assert.equal(report.totalDebitsMinor,13000);assert.equal(report.totalCreditsMinor,17000);assert.equal(report.isBalanced,false);
 assert.equal(report.profitAndLoss.netProfitMinor,2000);assert.equal(report.balanceSheet.assetsMinor,8000);assert.equal(report.balanceSheet.equityMinor,10000);assert.equal(report.balanceSheet.differenceMinor,-4000);
});
test("ignores lines without a matching journal and inactive accounts",()=>{
 const report=buildFinancialReport({branchId:"b1",accountRows:[row("cash",{name:"Cash",account_type:"cash"}),row("hidden",{name:"Hidden",account_type:"cash",is_active:false})],journalRows:[row("j1",{})],lineRows:[row("l1",{journal_id:"missing",account_id:"cash",direction:"debit",amount_minor:900}),row("l2",{journal_id:"j1",account_id:"cash",direction:"debit",amount_minor:100})]});
 assert.equal(report.trialBalance.length,1);assert.equal(report.trialBalance[0].debit_minor,100);
});
test("rejects unsafe aggregated totals",()=>{
 assert.throws(()=>buildFinancialReport({branchId:"b1",accountRows:[row("cash",{account_type:"cash"})],journalRows:[row("j1",{})],lineRows:[row("l1",{journal_id:"j1",account_id:"cash",direction:"debit",amount_minor:Number.MAX_SAFE_INTEGER}),row("l2",{journal_id:"j1",account_id:"cash",direction:"debit",amount_minor:1})]}),/BALANCE_OVERFLOW/);
});
