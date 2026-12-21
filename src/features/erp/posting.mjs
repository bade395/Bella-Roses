const positiveMinor=(value,code="INVALID_AMOUNT")=>{if(!Number.isSafeInteger(value)||value<=0)throw new Error(code);return value;};
const account=(value,code)=>{if(typeof value!=="string"||!value.trim()||value.length>36)throw new Error(code);return value.trim();};

export function buildSourcePosting({sourceType,sourceId,amountMinor,paymentAccountId,revenueAccountId,inventoryAccountId,payableAccountId,payrollExpenseAccountId,payrollPayableAccountId}){
 const id=typeof sourceId==="string"&&sourceId.trim()?sourceId.trim():"";
 if(!id||id.length>80)throw new Error("INVALID_SOURCE_ID");
 const amount=positiveMinor(amountMinor);
 let lines,description;
 if(sourceType==="pos_sale"){
  lines=[{accountId:account(paymentAccountId,"MISSING_PAYMENT_ACCOUNT"),direction:"debit",amountMinor:amount},{accountId:account(revenueAccountId,"MISSING_REVENUE_ACCOUNT"),direction:"credit",amountMinor:amount}];
  description="ترحيل مبيعات نقطة البيع";
 }else if(sourceType==="purchase_receipt"){
  lines=[{accountId:account(inventoryAccountId,"MISSING_INVENTORY_ACCOUNT"),direction:"debit",amountMinor:amount},{accountId:account(payableAccountId,"MISSING_PAYABLE_ACCOUNT"),direction:"credit",amountMinor:amount}];
  description="ترحيل استلام مشتريات";
 }else if(sourceType==="payroll_accrual"){
  lines=[{accountId:account(payrollExpenseAccountId,"MISSING_PAYROLL_EXPENSE_ACCOUNT"),direction:"debit",amountMinor:amount},{accountId:account(payrollPayableAccountId,"MISSING_PAYROLL_PAYABLE_ACCOUNT"),direction:"credit",amountMinor:amount}];
  description="إثبات استحقاق الرواتب";
 }else throw new Error("UNSUPPORTED_SOURCE_TYPE");
 if(lines[0].accountId===lines[1].accountId)throw new Error("POSTING_ACCOUNTS_MUST_DIFFER");
 return Object.freeze({sourceType,sourceId:id,description,amountMinor:amount,lines:Object.freeze(lines.map(Object.freeze))});
}
