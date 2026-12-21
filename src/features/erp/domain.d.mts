export type InvoiceLineInput = { productId?: string; name: string; quantity: number; unitPrice: number };
export type InvoiceSnapshot = Readonly<{
  invoiceNo: string; tenantId: string; branchId: string; actorId: string; paymentMethod: string;
  occurredAt: string; lines: readonly Readonly<{ productId: string | null; name: string; quantity: number; unitPriceMinor: number; lineTotalMinor: number }>[];
  totalMinor: number;
}>;
export function toMinorUnits(value: number | string): number;
export function fromMinorUnits(value: number): number;
export function assertBranchAccess(staff: { tenantId: string; branchIds: string[]; readOnly: boolean }, tenantId: string, branchId: string): true;
export function snapshotInvoice(input: { lines: InvoiceLineInput[]; paymentMethod: string; invoiceNo: string; tenantId: string; branchId: string; actorId: string; occurredAt?: string }): InvoiceSnapshot;
export function createLedgerEntry(input: { tenantId: string; branchId: string; actorId: string; reference: string; kind: string; amountMinor: number; direction: "debit" | "credit"; occurredAt?: string }): Readonly<Record<string, unknown>>;
export function createInventoryMovement(input: { tenantId: string; branchId: string; actorId: string; itemId: string; quantity: number; unit: string; reason: string; direction: "in" | "out" | "adjustment"; reference?: string }): Readonly<Record<string, unknown>>;
export function transitionState(current: string, next: string, transitions: Record<string, string[]>, errorCode?: string): string;
export const WORKFLOW_TRANSITIONS: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
export function assertIdempotencyKey(value: string): string;
