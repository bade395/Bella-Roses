import { calculatePayrollLine, isPayrollPeriod, summarizePayroll } from "@/features/erp/payroll.mjs";
import { buildPayrollPosting } from "@/features/erp/posting.mjs";
import {NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {APPWRITE_ENDPOINT,APPWRITE_PROJECT_ID} from "@/lib/admin-auth";
import {getStaffUser} from "@/lib/staff-permissions";
export const runtime="nodejs";export const dynamic="force-dynamic";
const DB=process.env.BADE3_CORE_DATABASE_ID??process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID??"bella_roses";
const T={employees:"employees",runs:"payroll_runs",items:"payroll_items"} as const;
type Row=Record<string,unknown>;
const fail=(message:string,status=400)=>NextResponse.json({error:message},{status,headers:{"Cache-Control":"no-store"}});
const dataOf=(r:Row):Row=>r.data&&typeof r.data==="object"?r.data as Row:r;
const q=(method:string,attribute?:string,values?:unknown[])=>JSON.stringify({method,...(attribute?{attribute}:{}),...(values?{values}:{})});
async function db(path:string,init:RequestInit={}){const key=process.env.APPWRITE_API_KEY;if(!APPWRITE_ENDPOINT||!APPWRITE_PROJECT_ID||!key)throw new Error("CONFIG");const r=await fetch(`${APPWRITE_ENDPOINT}${path}`,{...init,headers:{"X-Appwrite-Project":APPWRITE_PROJECT_ID,"X-Appwrite-Key":key,"Content-Type":"application/json",...init.headers},cache:"no-store"});const p=await r.json().catch(()=>({})) as Row;if(!r.ok){const e=new Error(typeof p.message==="string"?p.message:"APPWRITE");(e as Error&{status?:number}).status=r.status;throw e;}return p;}
async function list(table:string,tenant:string,branch:string,limit=500){const qs=[q("equal","tenant_id",[tenant]),q("equal","branch_id",[branch]),q("orderDesc","$createdAt"),q("limit",undefined,[limit])];const r=await db(`/tablesdb/${DB}/tables/${table}/rows?${qs.map(x=>"queries[]="+encodeURIComponent(x)).join("&")}`);return Array.isArray(r.rows)?r.rows as Row[]:[];}
async function transact(operations:Row[]){const tx=await db("/tablesdb/transactions",{method:"POST",body:JSON.stringify({ttl:60})});const id=String(tx.$id??"");if(!id)throw new Error("TX_CREATE");try{await db(`/tablesdb/transactions/${encodeURIComponent(id)}/operations`,{method:"POST",body:JSON.stringify({operations})});await db(`/tablesdb/transactions/${encodeURIComponent(id)}`,{method:"PATCH",body:JSON.stringify({commit:true})});}catch(e){await db(`/tablesdb/transactions/${encodeURIComponent(id)}`,{method:"PATCH",body:JSON.stringify({rollback:true})}).catch(()=>null);throw e;}}
const validId=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9._-]{1,36}$/.test(v);
const originOk=(r:Request)=>{const o=r.headers.get("origin");return Boolean(o&&o===new URL(r.url).origin);};
export async function GET(request:Request){const staff=await getStaffUser("hr.read");if(!staff)return fail("لا تملك صلاحية عرض مسيرات الرواتب.",403);const requested=new URL(request.url).searchParams.get("branch_id");const branch=requested&&staff.branchIds.includes(requested)?requested:staff.branchIds[0];if(!branch)return fail("لا يوجد فرع مفعّل.",403);try{const [runs,items,employees]=await Promise.all([list(T.runs,staff.tenantId,branch),list(T.items,staff.tenantId,branch),list(T.employees,staff.tenantId,branch)]);return NextResponse.json({branchId:branch,runs:runs.map(r=>({$id:r.$id,...dataOf(r)})),items:items.map(r=>({$id:r.$id,...dataOf(r)})),employees:employees.map(r=>({$id:r.$id,...dataOf(r)}))},{headers:{"Cache-Control":"no-store"}});}catch(e){console.error("[payroll] load",e);return fail("تعذّر تحميل مسيرات الرواتب.",502);}}
export async function POST(request:Request){if(!originOk(request))return fail("مصدر الطلب غير موثوق.",403);const body=await request.json().catch(()=>null) as Row|null;if(!body||!validId(body.branch_id)||typeof body.action!=="string")return fail("بيانات العملية غير صالحة.");const staff=await getStaffUser("payroll.manage");if(!staff||staff.readOnly||!staff.branchIds.includes(body.branch_id))return fail("لا تملك صلاحية إدارة الرواتب لهذا الفرع.",403);const branch=body.branch_id;try{
 if(body.action==="create_run"){const period=typeof body.period_key==="string"?body.period_key:"";if(!isPayrollPeriod(period))return fail("حدد شهر الرواتب بصيغة صحيحة.");const [employees,runs]=await Promise.all([list(T.employees,staff.tenantId,branch),list(T.runs,staff.tenantId,branch)]);if(runs.some(r=>dataOf(r).period_key===period))return fail("يوجد مسير رواتب لهذا الشهر بالفعل.",409);const active=employees.filter(r=>dataOf(r).employment_status==="active"&&Number(dataOf(r).base_salary_minor||0)>0);if(!active.length)return fail("لا يوجد موظفون نشطون لديهم راتب أساسي مسجل.");const adjustments=Array.isArray(body.adjustments)?body.adjustments as Row[]:[];const byEmployee=new Map(adjustments.filter(a=>validId(a.employee_id)).map(a=>[String(a.employee_id),a]));const lines:Row[]=[];const payrollLines: {grossMinor:number;deductionsMinor:number;netMinor:number}[]=[];for(const emp of active){const e=dataOf(emp),adj=byEmployee.get(String(emp.$id))??{};let calculated;try{calculated=calculatePayrollLine({baseSalaryMinor:Math.round(Number(e.base_salary_minor||0)),allowancesMinor:Math.round(Number(adj.allowances_minor||0)),overtimeMinor:Math.round(Number(adj.overtime_minor||0)),deductionsMinor:Math.round(Number(adj.deductions_minor||0))});}catch(error){const code=error instanceof Error?error.message:"INVALID_PAYROLL_AMOUNT";return fail(code==="DEDUCTIONS_EXCEED_EARNINGS"?"الخصومات أكبر من مستحقات الموظف.":"توجد قيمة راتب أو علاوة أو خصم غير صحيحة.");}const {baseSalaryMinor:base,allowancesMinor:allow,overtimeMinor,deductionsMinor:deduct,netMinor:lineNet,grossMinor}=calculated;payrollLines.push({grossMinor,deductionsMinor:deduct,netMinor:lineNet});lines.push({action:"create",databaseId:DB,tableId:T.items,rowId:randomUUID(),data:{tenant_id:staff.tenantId,branch_id:branch,payroll_run_id:"__RUN_ID__",employee_id:String(emp.$id),employee_name_snapshot:String(e.full_name??"").slice(0,160),base_salary_minor:base,allowances_minor:allow,overtime_minor:overtimeMinor,deductions_minor:deduct,net_pay_minor:lineNet,notes:String(adj.notes??"").slice(0,1000)}});}let totals;try{totals=summarizePayroll(payrollLines);}catch{return fail("تعذّر احتساب إجمالي مسير الرواتب.");}const {grossMinor:gross,deductionsMinor:deductions,netMinor:net}=totals;const runId=randomUUID();for(const line of lines)(line.data as Row).payroll_run_id=runId;const run={tenant_id:staff.tenantId,branch_id:branch,period_key:period,status:"draft",total_gross_minor:gross,total_deductions_minor:deductions,total_net_minor:net,currency:"SAR",notes:String(body.notes??"").slice(0,2000),created_by:staff.id};const operations:Row[]=[{action:"create",databaseId:DB,tableId:T.runs,rowId:runId,data:run},...lines];await transact(operations);return NextResponse.json({run:{$id:runId,...run},message:"تم إنشاء مسير الرواتب كمسودة. لم يتم صرف أي مبالغ."},{status:201});}
 if(body.action==="approve_run"){
 if(!validId(body.run_id))return fail("معرّف المسير غير صالح.");
 const runs=await list(T.runs,staff.tenantId,branch);
 const run=runs.find(r=>r.$id===body.run_id);
 if(!run)return fail("مسير الرواتب غير موجود.",404);
 const runData=dataOf(run);
 if(runData.status!=="draft")return fail("لا يمكن اعتماد مسير ليس في حالة مسودة.",409);
 const grossMinor=Number(runData.total_gross_minor),netMinor=Number(runData.total_net_minor),deductionsMinor=Number(runData.total_deductions_minor);
 const [itemRows,mappingRows,accountRows]=await Promise.all([
  list(T.items,staff.tenantId,branch),
  list("finance_posting_mappings",staff.tenantId,branch),
  list("finance_accounts",staff.tenantId,branch),
 ]);
 const payrollItems=itemRows.filter(row=>dataOf(row).payroll_run_id===body.run_id);
 const lineGross=payrollItems.reduce((sum,row)=>sum+Number(dataOf(row).base_salary_minor??0)+Number(dataOf(row).allowances_minor??0)+Number(dataOf(row).overtime_minor??0),0);
 const lineNet=payrollItems.reduce((sum,row)=>sum+Number(dataOf(row).net_pay_minor??0),0);
 if(!payrollItems.length||lineGross!==grossMinor||lineNet!==netMinor||grossMinor-netMinor!==deductionsMinor)return fail("تفاصيل المسير لا تتطابق مع إجمالياته؛ تم إيقاف الاعتماد للمراجعة.",409);
 const mappings=new Map(mappingRows.map(row=>{const d=dataOf(row);return [String(d.mapping_key),String(d.account_id)] as const;}));
 const expenseId=mappings.get("payroll_expense"),payableId=mappings.get("payroll_payable"),deductionsId=mappings.get("payroll_deductions_payable");
 const accounts=new Map(accountRows.map(row=>[String(row.$id),dataOf(row)]));
 const expense=expenseId?accounts.get(expenseId):undefined,payable=payableId?accounts.get(payableId):undefined,deductions=deductionsId?accounts.get(deductionsId):undefined;
 if(!expense||expense.is_active!==true||expense.account_type!=="expense"||!payable||payable.is_active!==true||payable.account_type!=="payable"||(deductionsMinor>0&&(!deductions||deductions.is_active!==true||deductions.account_type!=="payable")))return fail("لا يمكن اعتماد المسير قبل ضبط حساب مصروف الرواتب وحساب الرواتب المستحقة وحساب الاستقطاعات عند وجودها.",409);
 const posting=buildPayrollPosting({sourceId:String(body.run_id),grossMinor,netMinor,deductionsMinor,payrollExpenseAccountId:expenseId!,payrollPayableAccountId:payableId!,deductionsPayableAccountId:deductionsId});
 const journalId=randomUUID(),now=new Date().toISOString();
 const operations:Row[]=[
  {action:"update",databaseId:DB,tableId:T.runs,rowId:String(body.run_id),data:{status:"approved",approved_by:staff.id,approved_at:now}},
  {action:"create",databaseId:DB,tableId:"finance_journals",rowId:journalId,data:{tenant_id:staff.tenantId,branch_id:branch,journal_number:`GJ-${now.slice(0,10).replaceAll("-","")}-${journalId.slice(0,8).toUpperCase()}`,source_type:posting.sourceType,source_id:String(body.run_id),description:posting.description,total_debit_minor:grossMinor,total_credit_minor:grossMinor,idempotency_key:`payroll_${body.run_id}`,created_by:staff.id}},
  ...posting.lines.map(line=>({action:"create",databaseId:DB,tableId:"finance_journal_lines",rowId:randomUUID(),data:{tenant_id:staff.tenantId,branch_id:branch,journal_id:journalId,account_id:line.accountId,direction:line.direction,amount_minor:line.amountMinor,description:posting.description}})),
 ];
 await transact(operations);
 return NextResponse.json({message:"تم اعتماد المسير وترحيل قيده المحاسبي المتوازن. لم يتم تنفيذ أي تحويل أو صرف."});
}
 return fail("نوع العملية غير مدعوم.");
 }catch(e){console.error("[payroll] action",e);const status=(e as Error&{status?:number}).status;return fail("تعذّر تنفيذ عملية الرواتب.",status&&status>=400&&status<500?status:502);}}
