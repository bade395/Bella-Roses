import { assertBranchAccess, assertIdempotencyKey, createInventoryMovement, createLedgerEntry, toMinorUnits } from "./domain.mjs";

function text(value, code, max = 160) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw new Error(code);
  return value.trim();
}

function permission(staff, value) {
  if (!staff || staff.readOnly || !staff.permissions?.includes(value)) throw new Error("PERMISSION_DENIED");
}

function stockDirection(direction, adjustment) {
  if (direction === "adjustment") {
    if (!["increase", "decrease"].includes(adjustment)) throw new Error("INVALID_ADJUSTMENT_DIRECTION");
    return adjustment === "increase" ? 1 : -1;
  }
  if (direction === "in") return 1;
  if (direction === "out") return -1;
  throw new Error("INVALID_MOVEMENT_DIRECTION");
}

export function postInventoryMovement({ staff, tenantId, branchId, actorId, itemId, quantity, unit, direction, adjustment = null, reason, reference, idempotencyKey, occurredAt }) {
  assertBranchAccess(staff, tenantId, branchId);
  permission(staff, "inventory.manage");
  if (staff.id !== actorId) throw new Error("ACTOR_MISMATCH");
  assertIdempotencyKey(idempotencyKey);
  const sign = stockDirection(direction, adjustment);
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000) throw new Error("INVALID_STOCK_QUANTITY");
  const movement = createInventoryMovement({
    tenantId, branchId, actorId,
    itemId: text(itemId, "INVALID_ITEM_ID", 64),
    quantity, unit: text(unit, "INVALID_STOCK_UNIT", 24),
    direction, reason: text(reason, "STOCK_REASON_REQUIRED", 240),
    reference: reference ? text(reference, "INVALID_STOCK_REFERENCE", 80) : null,
  });
  return Object.freeze({
    ...movement,
    adjustment: direction === "adjustment" ? adjustment : null,
    stockDelta: sign * quantity,
    occurredAt: occurredAt ?? movement.occurredAt,
    idempotencyKey,
  });
}

export function calculateStockBalance(movements) {
  if (!Array.isArray(movements)) throw new Error("INVALID_MOVEMENT_HISTORY");
  const totals = new Map();
  for (const movement of movements) {
    if (!movement || typeof movement.itemId !== "string" || typeof movement.unit !== "string" ||
        !Number.isFinite(movement.quantity) || movement.quantity <= 0) throw new Error("INVALID_MOVEMENT_HISTORY");
    const current = totals.get(movement.itemId);
    if (current && current.unit !== movement.unit) throw new Error("INCONSISTENT_STOCK_UNIT");
    const sign = stockDirection(movement.direction, movement.adjustment);
    const next = (current?.quantity ?? 0) + sign * movement.quantity;
    if (next < -1e-9) throw new Error("INSUFFICIENT_STOCK");
    totals.set(movement.itemId, { itemId: movement.itemId, unit: movement.unit, quantity: next });
  }
  return [...totals.values()].map((entry) => Object.freeze(entry));
}

export function postFinanceEntry({ staff, tenantId, branchId, actorId, reference, kind, amount, direction, reason, idempotencyKey, occurredAt }) {
  assertBranchAccess(staff, tenantId, branchId);
  permission(staff, "finance.manage");
  if (staff.id !== actorId) throw new Error("ACTOR_MISMATCH");
  assertIdempotencyKey(idempotencyKey);
  const entry = createLedgerEntry({
    tenantId, branchId, actorId,
    reference: text(reference, "INVALID_FINANCE_REFERENCE", 80),
    kind: text(kind, "INVALID_FINANCE_KIND", 48),
    amountMinor: toMinorUnits(amount),
    direction,
    occurredAt: occurredAt ?? new Date().toISOString(),
  });
  return Object.freeze({ ...entry, reason: text(reason, "FINANCE_REASON_REQUIRED", 240), idempotencyKey });
}

export function summarizeLedger(entries) {
  if (!Array.isArray(entries)) throw new Error("INVALID_LEDGER");
  return entries.reduce((sum, entry) => {
    if (!Number.isSafeInteger(entry.amountMinor) || entry.amountMinor <= 0 ||
        !["debit", "credit"].includes(entry.direction)) throw new Error("INVALID_LEDGER");
    return sum + (entry.direction === "credit" ? entry.amountMinor : -entry.amountMinor);
  }, 0);
}
