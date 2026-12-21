const debitNormal=new Set(["cash","bank","card_clearing","receivable","inventory_asset","expense"]);
const creditNormal=new Set(["payable","equity","revenue"]);
/** @param {any} row @returns {Record<string, any>} */
const dataOf=(row)=>row?.data&&typeof row.data==="object"?row.data:row??{};
export function buildFinancialReport({accountRows,journalRows,lineRows,branchId}){
 /** @type {Array<Record<string, any> & {$id:string}>} */
 const accounts=accountRows.map(r=>({$id:String(r.$id),...dataOf(r)})).filter(a=>a.is_active!==false);
 const journals=new Map(journalRows.map(r=>[String(r.$id),dataOf(r)]));
 const totals=new Map();
 for(const raw of lineRows){
  const line=dataOf(raw);if(!journals.has(String(line.journal_id)))continue;
  const accountId=String(line.account_id),amount=Number(line.amount_minor),direction=String(line.direction);
  if(!Number.isSafeInteger(amount)||amount<=0||!["debit","credit"].includes(direction))continue;
  const total=totals.get(accountId)??{debit:0,credit:0};
  total[direction]+=amount;
  if(!Number.isSafeInteger(total.debit)||!Number.isSafeInteger(total.credit))throw new Error("BALANCE_OVERFLOW");
  totals.set(accountId,total);
 }
 const trialBalance=accounts.map(account=>{
  const total=totals.get(account.$id)??{debit:0,credit:0};
  const normal=debitNormal.has(String(account.account_type))?"debit":creditNormal.has(String(account.account_type))?"credit":"debit";
  return {account_id:account.$id,name:String(account.name??""),account_type:String(account.account_type??""),debit_minor:total.debit,credit_minor:total.credit,balance_minor:normal==="debit"?total.debit-total.credit:total.credit-total.debit,normal_side:normal};
 });
 const sum=types=>trialBalance.filter(a=>types.includes(a.account_type)).reduce((n,a)=>n+a.balance_minor,0);
 const totalDebits=trialBalance.reduce((n,a)=>n+a.debit_minor,0),totalCredits=trialBalance.reduce((n,a)=>n+a.credit_minor,0);
 const revenue=sum(["revenue"]),expenses=sum(["expense"]),netProfit=revenue-expenses;
 const assets=sum(["cash","bank","card_clearing","receivable","inventory_asset"]),liabilities=sum(["payable"]),equity=sum(["equity"]);
 return {branchId,journalCount:journals.size,trialBalance,totalDebitsMinor:totalDebits,totalCreditsMinor:totalCredits,isBalanced:totalDebits===totalCredits,profitAndLoss:{revenueMinor:revenue,expensesMinor:expenses,netProfitMinor:netProfit},balanceSheet:{assetsMinor:assets,liabilitiesMinor:liabilities,equityMinor:equity,netProfitMinor:netProfit,liabilitiesAndEquityMinor:liabilities+equity+netProfit,differenceMinor:assets-liabilities-equity-netProfit},scope:"posted general-journal entries only; excludes legacy cash-flow ledger and unposted transactions"};
}
