import { assertBranchAccess, assertIdempotencyKey, snapshotInvoice, toMinorUnits } from "./domain.mjs";

const PAYMENT_METHODS = new Set(["cash", "card", "transfer", "other"]);
const SHIFT_STATES = Object.freeze({ open: ["closed"], closed: [] });

function requiredText(value, code, max = 120) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw new Error(code);
  return value.trim();
}

export function createPosSale({ staff, tenantId, branchId, actorId, invoiceNo, paymentMethod, lines, idempotencyKey, occurredAt }) {
  assertBranchAccess(staff, tenantId, branchId);
  assertIdempotencyKey(idempotencyKey);
  if (staff.id !== actorId) throw new Error("ACTOR_MISMATCH");
  if (!PAYMENT_METHODS.has(paymentMethod)) throw new Error("INVALID_PAYMENT_METHOD");
  const invoice = snapshotInvoice({ lines, paymentMethod, invoiceNo, tenantId, branchId, actorId, occurredAt });
  return Object.freeze({
    kind: "pos.sale",
    idempotencyKey,
    invoice,
    payment: Object.freeze({ method: paymentMethod, amountMinor: invoice.totalMinor, status: "recorded", occurredAt: invoice.occurredAt }),
    ledger: Object.freeze({ tenantId, branchId, actorId, reference: invoice.invoiceNo, kind: "pos.sale", amountMinor: invoice.totalMinor, direction: "credit", occurredAt: invoice.occurredAt }),
  });
}

export function openCashShift({ staff, tenantId, branchId, actorId, openingFloat, shiftId, occurredAt }) {
  assertBranchAccess(staff, tenantId, branchId);
  if (staff.id !== actorId) throw new Error("ACTOR_MISMATCH");
  const id = requiredText(shiftId, "INVALID_SHIFT_ID", 64);
  const amountMinor = toMinorUnits(openingFloat);
  return Object.freeze({
    id, tenantId, branchId, actorId, state: "open", openingFloatMinor: amountMinor,
    openedAt: occurredAt ?? new Date().toISOString(), closedAt: null, closingCountMinor: null, expectedCashMinor: null, varianceMinor: null,
  });
}

export function closeCashShift({ staff, shift, countedCash, cashSalesMinor, cashRefundsMinor = 0, closedAt }) {
  if (!shift || shift.state !== "open") throw new Error("SHIFT_NOT_OPEN");
  assertBranchAccess(staff, shift.tenantId, shift.branchId);
  if (staff.id !== shift.actorId && !staff.permissions?.includes("pos.close_shift")) throw new Error("SHIFT_CLOSE_FORBIDDEN");
  if (!Number.isSafeInteger(cashSalesMinor) || cashSalesMinor < 0 || !Number.isSafeInteger(cashRefundsMinor) || cashRefundsMinor < 0) throw new Error("INVALID_CASH_TOTALS");
  const closingCountMinor = toMinorUnits(countedCash);
  const expectedCashMinor = shift.openingFloatMinor + cashSalesMinor - cashRefundsMinor;
  if (expectedCashMinor < 0) throw new Error("NEGATIVE_EXPECTED_CASH");
  const nextState = SHIFT_STATES[shift.state]?.includes("closed") ? "closed" : null;
  if (!nextState) throw new Error("INVALID_SHIFT_TRANSITION");
  return Object.freeze({ ...shift, state: nextState, closedAt: closedAt ?? new Date().toISOString(), closingCountMinor, expectedCashMinor, varianceMinor: closingCountMinor - expectedCashMinor });
}

export function createCashRefund({ staff, tenantId, branchId, actorId, invoiceNo, amount, originalInvoiceTotalMinor, alreadyRefundedMinor = 0, reason, idempotencyKey, occurredAt }) {
  assertBranchAccess(staff, tenantId, branchId);
  if (staff.id !== actorId) throw new Error("ACTOR_MISMATCH");
  if (!staff.permissions?.includes("pos.void")) throw new Error("REFUND_FORBIDDEN");
  assertIdempotencyKey(idempotencyKey);
  const amountMinor = toMinorUnits(amount);
  if (amountMinor <= 0) throw new Error("INVALID_REFUND_AMOUNT");
  if (!Number.isSafeInteger(originalInvoiceTotalMinor) || originalInvoiceTotalMinor <= 0 ||
      !Number.isSafeInteger(alreadyRefundedMinor) || alreadyRefundedMinor < 0 || alreadyRefundedMinor > originalInvoiceTotalMinor) throw new Error("INVALID_REFUND_BALANCE");
  if (amountMinor > originalInvoiceTotalMinor - alreadyRefundedMinor) throw new Error("REFUND_EXCEEDS_REMAINING_BALANCE");
  return Object.freeze({
    kind: "pos.refund", idempotencyKey, tenantId, branchId, actorId,
    reference: requiredText(invoiceNo, "INVALID_INVOICE_REFERENCE", 40),
    reason: requiredText(reason, "REFUND_REASON_REQUIRED", 240),
    amountMinor, direction: "debit", occurredAt: occurredAt ?? new Date().toISOString(),
  });
}
