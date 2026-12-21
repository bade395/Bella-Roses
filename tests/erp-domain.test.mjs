import test from "node:test";
import assert from "node:assert/strict";
import {
  toMinorUnits, fromMinorUnits, assertBranchAccess, snapshotInvoice,
  createLedgerEntry, createInventoryMovement, transitionState,
  WORKFLOW_TRANSITIONS, assertIdempotencyKey,
} from "../src/features/erp/domain.mjs";

test("money is represented in integer minor units", () => {
  assert.equal(toMinorUnits("12.35"), 1235);
  assert.equal(fromMinorUnits(1235), 12.35);
  assert.throws(() => toMinorUnits(-1), /INVALID_MONEY/);
});

test("branch scope rejects cross-tenant, cross-branch and read-only staff", () => {
  const staff = { tenantId: "t1", branchIds: ["b1"], readOnly: false };
  assert.equal(assertBranchAccess(staff, "t1", "b1"), true);
  assert.throws(() => assertBranchAccess(staff, "t2", "b1"), /BRANCH_SCOPE_DENIED/);
  assert.throws(() => assertBranchAccess(staff, "t1", "b2"), /BRANCH_SCOPE_DENIED/);
  assert.throws(() => assertBranchAccess({ ...staff, readOnly: true }, "t1", "b1"), /READ_ONLY/);
});

test("invoice snapshots calculate totals from validated lines", () => {
  const invoice = snapshotInvoice({
    invoiceNo: "BR-0001", tenantId: "t1", branchId: "b1", actorId: "u1",
    paymentMethod: "cash", occurredAt: "2026-12-20T12:00:00.000Z",
    lines: [{ productId: "p1", name: "Coffee", quantity: 2, unitPrice: 8.5 }],
  });
  assert.equal(invoice.totalMinor, 1700);
  assert.equal(invoice.lines[0].lineTotalMinor, 1700);
  assert.ok(Object.isFrozen(invoice));
  assert.throws(() => snapshotInvoice({ lines: [], invoiceNo: "x", tenantId: "t", branchId: "b", actorId: "u" }), /INVALID_LINES/);
  assert.throws(() => snapshotInvoice({
    invoiceNo: "x", tenantId: "t", branchId: "b", actorId: "u",
    lines: [{ name: "bad", quantity: 0, unitPrice: 2 }],
  }), /INVALID_LINE/);
});

test("finance and inventory entries require scoped actor and positive amounts", () => {
  assert.equal(createLedgerEntry({ tenantId: "t", branchId: "b", actorId: "u", reference: "i1", kind: "sale", amountMinor: 250, direction: "credit" }).amountMinor, 250);
  assert.throws(() => createLedgerEntry({ tenantId: "t", branchId: "b", actorId: "u", reference: "i1", kind: "sale", amountMinor: 0, direction: "credit" }), /INVALID_LEDGER_AMOUNT/);
  assert.equal(createInventoryMovement({ tenantId: "t", branchId: "b", actorId: "u", itemId: "m1", quantity: 2, unit: "kg", reason: "purchase", direction: "in" }).direction, "in");
});

test("ERP workflows reject skipped or backward state transitions", () => {
  assert.equal(transitionState("open", "completed", WORKFLOW_TRANSITIONS.invoice), "completed");
  assert.throws(() => transitionState("completed", "open", WORKFLOW_TRANSITIONS.invoice), /INVALID_TRANSITION/);
  assert.equal(transitionState("preparing", "ready", WORKFLOW_TRANSITIONS.kitchen), "ready");
});

test("idempotency keys are bounded and opaque", () => {
  assert.equal(assertIdempotencyKey("request_1234567890"), "request_1234567890");
  assert.throws(() => assertIdempotencyKey("short"), /INVALID_IDEMPOTENCY_KEY/);
});
