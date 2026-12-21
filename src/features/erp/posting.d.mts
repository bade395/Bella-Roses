export type SourcePosting = Readonly<{sourceType:string;sourceId:string;description:string;amountMinor:number;lines:readonly {accountId:string;direction:"debit"|"credit";amountMinor:number}[]}>;
export function buildSourcePosting(input:{sourceType:"pos_sale"|"purchase_receipt"|"payroll_accrual";sourceId:string;amountMinor:number;paymentAccountId?:string;revenueAccountId?:string;inventoryAccountId?:string;payableAccountId?:string;payrollExpenseAccountId?:string;payrollPayableAccountId?:string}):SourcePosting;

export function buildPayrollPosting(input:{sourceId:string;grossMinor:number;netMinor:number;deductionsMinor:number;payrollExpenseAccountId:string;payrollPayableAccountId:string;deductionsPayableAccountId?:string}):SourcePosting;
