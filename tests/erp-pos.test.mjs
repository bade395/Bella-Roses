import test from "node:test";
import assert from "node:assert/strict";
import { createPosSale, openCashShift, closeCashShift, createCashRefund } from "../src/features/erp/pos.mjs";

const owner = { id: "u1", tenantId: "t1", branchIds: ["b1"], readOnly: false, permissions: ["pos.use", "pos.close_shift", "pos.void"] };

test("POS sale derives invoice, payment and ledger totals from the same immutable snapshot", () => {
  const sale = createPosSale({
    staff: owner, tenantId: "t1", branchId: "b1", actorId: "u1",
    invoiceNo: "BR-1001", paymentMethod: "cash", idempotencyKey: "sale_request_123456",
    lines: [{ productId: "p1", name: "Latte", quantity: 2, unitPrice: 15.5 }],
    occurredAt: "2026-12-21T10:00:00.000Z",
  });
  assert.equal(sale.invoice.totalMinor, 3100);
  assert.equal(sale.payment.amountMinor, sale.ledger.amountMinor);
  assert.equal(sale.payment.status, "recorded");
  assert.ok(Object.isFrozen(sale));
  assert.throws(() => createPosSale({
    staff: owner, tenantId: "t2", branchId: "b1", actorId: "u1", invoiceNo: "x",
    paymentMethod: "cash", idempotencyKey: "sale_request_123456",
    lines: [{ name: "Tea", quantity: 1, unitPrice: 2 }],
  }), /BRANCH_SCOPE_DENIED/);
});

test("cash shift close reconciles opening float, cash sales and refunds", () => {
  const shift = openCashShift({ staff: owner, tenantId: "t1", branchId: "b1", actorId: "u1", openingFloat: 100, shiftId: "shift-1" });
  const closed = closeCashShift({ staff: owner, shift, countedCash: 145, cashSalesMinor: 7000, cashRefundsMinor: 2500 });
  assert.equal(closed.state, "closed");
  assert.equal(closed.expectedCashMinor, 14500);
  assert.equal(closed.varianceMinor, 0);
  assert.throws(() => closeCashShift({ staff: owner, shift: closed, countedCash: 145, cashSalesMinor: 7000 }), /SHIFT_NOT_OPEN/);
});

test("shift close exposes cash shortage or overage without silently adjusting it", () => {
  const shift = openCashShift({ staff: owner, tenantId: "t1", branchId: "b1", actorId: "u1", openingFloat: 50, shiftId: "shift-2" });
  const closed = closeCashShift({ staff: owner, shift, countedCash: 60, cashSalesMinor: 2000 });
  assert.equal(closed.expectedCashMinor, 7000);
  assert.equal(closed.varianceMinor, -1000);
});

test("refunds require permission, reason, idempotency and remaining invoice balance", () => {
  const refund = createCashRefund({
    staff: owner, tenantId: "t1", branchId: "b1", actorId: "u1",
    invoiceNo: "BR-1001", amount: 5, originalInvoiceTotalMinor: 1000, alreadyRefundedMinor: 250,
    reason: "Wrong item", idempotencyKey: "refund_request_12345",
  });
  assert.equal(refund.amountMinor, 500);
  assert.equal(refund.direction, "debit");
  assert.throws(() => createCashRefund({
    staff: owner, tenantId: "t1", branchId: "b1", actorId: "u1",
    invoiceNo: "BR-1001", amount: 8, originalInvoiceTotalMinor: 1000, alreadyRefundedMinor: 250,
    reason: "Over refund", idempotencyKey: "refund_request_123456",
  }), /REFUND_EXCEEDS_REMAINING_BALANCE/);
  assert.throws(() => createCashRefund({
    staff: { ...owner, permissions: ["pos.use"] }, tenantId: "t1", branchId: "b1", actorId: "u1",
    invoiceNo: "BR-1001", amount: 5, originalInvoiceTotalMinor: 1000,
    reason: "Wrong item", idempotencyKey: "refund_request_123456",
  }), /REFUND_FORBIDDEN/);
});
