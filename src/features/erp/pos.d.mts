import type { InvoiceSnapshot } from "./domain.mjs";

export type PosStaff = {
  id: string; tenantId: string; branchIds: string[]; readOnly: boolean; permissions?: readonly string[];
};
export type PosSale = Readonly<{
  kind: "pos.sale"; idempotencyKey: string; invoice: InvoiceSnapshot;
  payment: Readonly<{ method: string; amountMinor: number; status: "captured"; occurredAt: string }>;
  ledger: Readonly<{ tenantId: string; branchId: string; actorId: string; reference: string; kind: string; amountMinor: number; direction: "credit"; occurredAt: string }>;
}>;
export function createPosSale(input: {
  staff: PosStaff; tenantId: string; branchId: string; actorId: string; invoiceNo: string;
  paymentMethod: "cash" | "card" | "transfer" | "other"; lines: Array<{ productId?: string; name: string; quantity: number; unitPrice: number }>;
  idempotencyKey: string; occurredAt?: string;
}): PosSale;
export type CashShift = Readonly<{
  id: string; tenantId: string; branchId: string; actorId: string; state: "open" | "closed";
  openingFloatMinor: number; openedAt: string; closedAt: string | null;
  closingCountMinor: number | null; expectedCashMinor: number | null; varianceMinor: number | null;
}>;
export function openCashShift(input: {
  staff: PosStaff; tenantId: string; branchId: string; actorId: string; openingFloat: number; shiftId: string; occurredAt?: string;
}): CashShift;
export function closeCashShift(input: {
  staff: PosStaff; shift: CashShift; countedCash: number; cashSalesMinor: number; cashRefundsMinor?: number; closedAt?: string;
}): CashShift;
export function createCashRefund(input: {
  staff: PosStaff; tenantId: string; branchId: string; actorId: string; invoiceNo: string;
  amount: number; reason: string; idempotencyKey: string; occurredAt?: string;
}): Readonly<Record<string, unknown>>;
