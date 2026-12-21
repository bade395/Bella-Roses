const round = (value) => Math.round((value + Number.EPSILON) * 100);

export function toMinorUnits(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000_000) throw new Error("INVALID_MONEY");
  return round(amount);
}

export function fromMinorUnits(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("INVALID_MINOR_UNITS");
  return value / 100;
}

export function assertBranchAccess(staff, tenantId, branchId) {
  if (!staff || staff.readOnly) throw new Error("READ_ONLY");
  if (staff.tenantId !== tenantId || !Array.isArray(staff.branchIds) || !staff.branchIds.includes(branchId)) {
    throw new Error("BRANCH_SCOPE_DENIED");
  }
  return true;
}

export function snapshotInvoice({ lines, paymentMethod, invoiceNo, tenantId, branchId, actorId, occurredAt }) {
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > 100) throw new Error("INVALID_LINES");
  if (![tenantId, branchId, actorId, invoiceNo].every((v) => typeof v === "string" && v.trim())) throw new Error("INVALID_INVOICE_CONTEXT");
  const safeLines = lines.map((line) => {
    const name = String(line?.name ?? "").trim().slice(0, 120);
    const quantity = Number(line?.quantity);
    if (!name || !Number.isFinite(quantity) || quantity <= 0 || quantity > 1000) throw new Error("INVALID_LINE");
    const unitPriceMinor = toMinorUnits(line.unitPrice);
    const lineTotalMinor = Math.round(unitPriceMinor * quantity);
    if (!Number.isSafeInteger(lineTotalMinor)) throw new Error("INVALID_LINE_TOTAL");
    return Object.freeze({
      productId: line.productId ? String(line.productId).slice(0, 64) : null,
      name,
      quantity,
      unitPriceMinor,
      lineTotalMinor,
    });
  });
  return Object.freeze({
    invoiceNo: invoiceNo.trim().slice(0, 40),
    tenantId,
    branchId,
    actorId,
    paymentMethod: String(paymentMethod ?? "").trim().slice(0, 40),
    occurredAt: occurredAt ?? new Date().toISOString(),
    lines: Object.freeze(safeLines),
    totalMinor: safeLines.reduce((sum, line) => sum + line.lineTotalMinor, 0),
  });
}

export function createLedgerEntry({ tenantId, branchId, actorId, reference, kind, amountMinor, direction, occurredAt }) {
  if (![tenantId, branchId, actorId, reference, kind].every((v) => typeof v === "string" && v.trim())) throw new Error("INVALID_LEDGER_CONTEXT");
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) throw new Error("INVALID_LEDGER_AMOUNT");
  if (!["debit", "credit"].includes(direction)) throw new Error("INVALID_LEDGER_DIRECTION");
  return Object.freeze({ tenantId, branchId, actorId, reference, kind, amountMinor, direction, occurredAt: occurredAt ?? new Date().toISOString() });
}

export function createInventoryMovement({ tenantId, branchId, actorId, itemId, quantity, unit, reason, direction, reference }) {
  if (![tenantId, branchId, actorId, itemId, unit, reason].every((v) => typeof v === "string" && v.trim())) throw new Error("INVALID_STOCK_CONTEXT");
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000) throw new Error("INVALID_STOCK_QUANTITY");
  if (!["in", "out", "adjustment"].includes(direction)) throw new Error("INVALID_STOCK_DIRECTION");
  return Object.freeze({ tenantId, branchId, actorId, itemId, quantity, unit, reason: reason.trim().slice(0, 240), direction, reference: reference ?? null, occurredAt: new Date().toISOString() });
}

export function transitionState(current, next, transitions, errorCode = "INVALID_TRANSITION") {
  if (!transitions[current]?.includes(next)) throw new Error(errorCode);
  return next;
}

export const WORKFLOW_TRANSITIONS = Object.freeze({
  invoice: Object.freeze({ draft: ["open", "cancelled"], open: ["completed", "cancelled"], completed: [], cancelled: [] }),
  shift: Object.freeze({ scheduled: ["open", "cancelled"], open: ["closed"], closed: [], cancelled: [] }),
  leave: Object.freeze({ pending: ["approved", "rejected"], approved: ["cancelled"], rejected: [], cancelled: [] }),
  kitchen: Object.freeze({ new: ["preparing", "cancelled"], preparing: ["ready", "cancelled"], ready: ["served"], served: [], cancelled: [] }),
});

export function assertIdempotencyKey(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(value)) throw new Error("INVALID_IDEMPOTENCY_KEY");
  return value;
}
