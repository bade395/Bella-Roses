import test from "node:test";
import assert from "node:assert/strict";
import { postInventoryMovement, calculateStockBalance, postFinanceEntry, summarizeLedger } from "../src/features/erp/stock-finance.mjs";

const manager = {
  id: "manager-1", tenantId: "tenant-1", branchIds: ["branch-1"], readOnly: false,
  permissions: ["inventory.manage", "finance.manage"],
};

test("inventory movements require branch scope, permission, actor and idempotency", () => {
  const movement = postInventoryMovement({
    staff: manager, tenantId: "tenant-1", branchId: "branch-1", actorId: "manager-1",
    itemId: "coffee-beans", quantity: 5, unit: "kg", direction: "in",
    reason: "Opening stock", idempotencyKey: "stock_request_000001",
  });
  assert.equal(movement.quantity, 5);
  assert.equal(movement.stockDelta, 5);
  assert.throws(() => postInventoryMovement({
    staff: { ...manager, permissions: [] }, tenantId: "tenant-1", branchId: "branch-1", actorId: "manager-1",
    itemId: "coffee-beans", quantity: 1, unit: "kg", direction: "in",
    reason: "Restock", idempotencyKey: "stock_request_000002",
  }), /PERMISSION_DENIED/);
  assert.throws(() => postInventoryMovement({
    staff: manager, tenantId: "tenant-1", branchId: "branch-1", actorId: "manager-1",
    itemId: "coffee-beans", quantity: 1, unit: "kg", direction: "adjustment",
    reason: "Correction", idempotencyKey: "stock_request_000003",
  }), /INVALID_ADJUSTMENT_DIRECTION/);
});

test("stock balance is derived from append-only movements and blocks negative stock", () => {
  const balance = calculateStockBalance([
    { itemId: "milk", unit: "l", quantity: 20, direction: "in" },
    { itemId: "milk", unit: "l", quantity: 3, direction: "out" },
    { itemId: "milk", unit: "l", quantity: 2, direction: "adjustment", adjustment: "decrease" },
    { itemId: "milk", unit: "l", quantity: 1, direction: "adjustment", adjustment: "increase" },
  ]);
  assert.equal(balance[0].quantity, 16);
  assert.throws(() => calculateStockBalance([
    { itemId: "milk", unit: "l", quantity: 2, direction: "out" },
  ]), /INSUFFICIENT_STOCK/);
  assert.throws(() => calculateStockBalance([
    { itemId: "milk", unit: "l", quantity: 2, direction: "in" },
    { itemId: "milk", unit: "kg", quantity: 1, direction: "in" },
  ]), /INCONSISTENT_STOCK_UNIT/);
});

test("finance postings are permission-scoped and summarized without mutable balances", () => {
  const sale = postFinanceEntry({
    staff: manager, tenantId: "tenant-1", branchId: "branch-1", actorId: "manager-1",
    reference: "INV-1", kind: "sale", amount: 120, direction: "credit",
    reason: "POS sale", idempotencyKey: "finance_request_0001",
  });
  const expense = postFinanceEntry({
    staff: manager, tenantId: "tenant-1", branchId: "branch-1", actorId: "manager-1",
    reference: "EXP-1", kind: "expense", amount: 20, direction: "debit",
    reason: "Supplies", idempotencyKey: "finance_request_0002",
  });
  assert.equal(summarizeLedger([sale, expense]), 10000);
  assert.throws(() => postFinanceEntry({
    staff: { ...manager, permissions: ["inventory.manage"] }, tenantId: "tenant-1", branchId: "branch-1", actorId: "manager-1",
    reference: "EXP-2", kind: "expense", amount: 1, direction: "debit",
    reason: "Not authorized", idempotencyKey: "finance_request_0003",
  }), /PERMISSION_DENIED/);
});
