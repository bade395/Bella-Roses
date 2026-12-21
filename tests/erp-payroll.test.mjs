import test from "node:test";
import assert from "node:assert/strict";
import { calculatePayrollLine, summarizePayroll, isPayrollPeriod } from "../src/features/erp/payroll.mjs";

test("calculates gross and net payroll in integer halalas", () => {
  assert.deepEqual(calculatePayrollLine({ baseSalaryMinor: 500000, allowancesMinor: 25000, overtimeMinor: 10000, deductionsMinor: 5000 }), {
    baseSalaryMinor: 500000, allowancesMinor: 25000, overtimeMinor: 10000, deductionsMinor: 5000, grossMinor: 535000, netMinor: 530000,
  });
});

test("rejects invalid, fractional and negative payroll amounts", () => {
  for (const amount of [-1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => calculatePayrollLine({ baseSalaryMinor: amount }), /INVALID_PAYROLL_AMOUNT/);
  }
});

test("rejects deductions above earnings", () => {
  assert.throws(() => calculatePayrollLine({ baseSalaryMinor: 100, deductionsMinor: 101 }), /DEDUCTIONS_EXCEED_EARNINGS/);
});

test("summarizes all payroll lines without floating point arithmetic", () => {
  assert.deepEqual(summarizePayroll([
    { grossMinor: 1100, deductionsMinor: 100, netMinor: 1000 },
    { grossMinor: 2200, deductionsMinor: 200, netMinor: 2000 },
  ]), { grossMinor: 3300, deductionsMinor: 300, netMinor: 3000 });
});

test("validates month keys strictly", () => {
  assert.equal(isPayrollPeriod("2026-12"), true);
  for (const period of ["2026-13", "2026-00", "26-12", "2026-2", "2026-02-extra"]) assert.equal(isPayrollPeriod(period), false);
});
