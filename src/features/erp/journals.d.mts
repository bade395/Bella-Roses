export type JournalLineInput = { accountId: string; direction: "debit" | "credit"; amountMinor: number; description?: string };
export type BalancedJournal = Readonly<{ tenantId:string; branchId:string; actorId:string; sourceType:string; sourceId:string; description:string; idempotencyKey:string; totalDebitMinor:number; totalCreditMinor:number; lines:readonly JournalLineInput[] }>;
export function buildBalancedJournal(input:{tenantId:string;branchId:string;actorId:string;sourceType:string;sourceId:string;description?:string;idempotencyKey:string;lines:JournalLineInput[]}):BalancedJournal;
export function accountBalanceFromJournalLines(lines:readonly JournalLineInput[],accountId:string,openingBalanceMinor?:number):number;
