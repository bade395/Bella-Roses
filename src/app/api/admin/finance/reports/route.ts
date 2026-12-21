import { NextResponse } from "next/server";
import { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID } from "@/lib/admin-auth";
import { getStaffUser } from "@/lib/staff-permissions";
export const runtime="nodejs";export const dynamic="force-dynamic";
const DB=process.env.BADE3_CORE_DATABASE_ID??process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID??"bella_roses";
type Row=Record<string,unknown>;
const q=(method:string,attribute?:string,values?:unknown[])=>JSON.stringify({method,...(attribute?{attribute}:{}),...(values?{values}:{})});
const dataOf=(r:Row):Row=>r.data&&typeof r.data==="object"?r.data as Row:r;
const fail=(message:string,status=400)=>NextResponse.json({error:message},{status,headers:{"Cache-Control":"no-store"}});
async function list(table:string,tenant:string,branch:string){
 const key=process.env.APPWRITE_API_KEY;if(!APPWRITE_ENDPOINT||!APPWRITE_PROJECT_ID||!key)throw new Error("CONFIG");
 const all:Row[]=[];let cursor:string|undefined;
 for(let page=0;page<20;page++){
  const queries=[q("equal","tenant_id",[tenant]),q("equal","branch_id",[branch]),q("orderDesc","$createdAt"),q("limit",undefined,[500]),...(cursor?[q("cursorAfter",undefined,[cursor])]:[])];
  const response=await fetch(`${APPWRITE_ENDPOINT}/tablesdb/${DB}/tables/${table}/rows?${queries.map(x=>"queries[]="+encodeURIComponent(x)).join("&")}`,{headers:{"X-Appwrite-Project":APPWRITE_PROJECT_ID,"X-Appwrite-Key":key},cache:"no-store"});
  const payload=await response.json().catch(()=>({})) as Row;if(!response.ok){const e=new Error("APPWRITE");(e as Error&{status?:number}).status=response.status;throw e;}
  const batch=Array.isArray(payload.rows)?payload.rows as Row[]:[];
  all.push(...batch);if(batch.length<500)return all;
  const next=batch[batch.length-1]?.$id;if(typeof next!=="string"||next===cursor)throw new Error("REPORT_CURSOR_INVALID");cursor=next;
 }
 throw new Error("REPORT_ROW_LIMIT_EXCEEDED");
}
const debitNormal=new Set(["cash","bank","card_clearing","receivable","inventory_asset","expense"]);
const creditNormal=new Set(["payable","equity","revenue"]);
export async function GET(request:Request){
 const staff=await getStaffUser("finance.read");if(!staff)return fail("لا تملك صلاحية عرض التقارير المالية.",403);
 const params=new URL(request.url).searchParams;const branch=params.get("branch_id")&&staff.branchIds.includes(params.get("branch_id")!)?params.get("branch_id")!:staff.branchIds[0];if(!branch)return fail("لا يوجد فرع متاح.",403);
 try{
  const [accountRows,journalRows,lineRows]=await Promise.all([list("finance_accounts",staff.tenantId,branch),list("finance_journals",staff.tenantId,branch),list("finance_journal_lines",staff.tenantId,branch)]);
  const accounts=accountRows.map(r=>({$id:String(r.$id),...dataOf(r)})).filter(a=>a.is_active!==false);
  const journals=new Map(journalRows.map(r=>[String(r.$id),dataOf(r)]));
  const totals=new Map<string,{debit:number;credit:number}>();
  for(const raw of lineRows){const l=dataOf(raw);const journal=journals.get(String(l.journal_id));if(!journal)continue;const accountId=String(l.account_id);const amount=Number(l.amount_minor);if(!Number.isSafeInteger(amount)||amount<=0||!["debit","credit"].includes(String(l.direction)))continue;const t=totals.get(accountId)??{debit:0,credit:0};t[l.direction as "debit"|"credit"]+=amount;if(!Number.isSafeInteger(t.debit)||!Number.isSafeInteger(t.credit))throw new Error("BALANCE_OVERFLOW");totals.set(accountId,t);}
  const trialBalance=accounts.map(a=>{const t=totals.get(a.$id)??{debit:0,credit:0};const normal=debitNormal.has(String(a.account_type))?"debit":creditNormal.has(String(a.account_type))?"credit":"debit";const balance=normal==="debit"?t.debit-t.credit:t.credit-t.debit;return {account_id:a.$id,name:String(a.name??""),account_type:String(a.account_type??""),debit_minor:t.debit,credit_minor:t.credit,balance_minor:balance,normal_side:normal};});
  const sum=(types:string[])=>trialBalance.filter(a=>types.includes(a.account_type)).reduce((n,a)=>n+a.balance_minor,0);
  const totalDebits=trialBalance.reduce((n,a)=>n+a.debit_minor,0),totalCredits=trialBalance.reduce((n,a)=>n+a.credit_minor,0);
  const revenue=sum(["revenue"]),expenses=sum(["expense"]),netProfit=revenue-expenses;
  const assets=sum(["cash","bank","card_clearing","receivable","inventory_asset"]),liabilities=sum(["payable"]),equity=sum(["equity"]);
  return NextResponse.json({branchId:branch,journalCount:journals.size,trialBalance,totalDebitsMinor:totalDebits,totalCreditsMinor:totalCredits,isBalanced:totalDebits===totalCredits,profitAndLoss:{revenueMinor:revenue,expensesMinor:expenses,netProfitMinor:netProfit},balanceSheet:{assetsMinor:assets,liabilitiesMinor:liabilities,equityMinor:equity,netProfitMinor:netProfit,liabilitiesAndEquityMinor:liabilities+equity+netProfit,differenceMinor:assets-liabilities-equity-netProfit},scope:"posted general-journal entries only; excludes legacy cash-flow ledger and unposted transactions"},{headers:{"Cache-Control":"no-store"}});
 }catch(error){console.error("[finance-reports]",error);return fail("تعذّر إعداد التقارير من اليومية المحاسبية.",502);}
}
