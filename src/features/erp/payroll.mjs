export function calculatePayrollLine({ baseSalaryMinor, allowancesMinor = 0, overtimeMinor = 0, deductionsMinor = 0 }) {
  const values = [baseSalaryMinor, allowancesMinor, overtimeMinor, deductionsMinor];
  if (values.some((value) => !Number.isSafeInteger(value) || value < 0)) throw new Error("INVALID_PAYROLL_AMOUNT");
  const grossMinor = baseSalaryMinor + allowancesMinor + overtimeMinor;
  const netMinor = grossMinor - deductionsMinor;
  if (!Number.isSafeInteger(grossMinor) || !Number.isSafeInteger(netMinor)) throw new Error("PAYROLL_AMOUNT_OVERFLOW");
  if (netMinor < 0) throw new Error("DEDUCTIONS_EXCEED_EARNINGS");
  return Object.freeze({ baseSalaryMinor, allowancesMinor, overtimeMinor, deductionsMinor, grossMinor, netMinor });
}

export function summarizePayroll(lines) {
  if (!Array.isArray(lines) || lines.length === 0) throw new Error("EMPTY_PAYROLL");
  return lines.reduce((totals, line) => {
    if (!line || !Number.isSafeInteger(line.grossMinor) || !Number.isSafeInteger(line.deductionsMinor) || !Number.isSafeInteger(line.netMinor)) {
      throw new Error("INVALID_PAYROLL_LINE");
    }
    totals.grossMinor += line.grossMinor;
    totals.deductionsMinor += line.deductionsMinor;
    totals.netMinor += line.netMinor;
    if (![totals.grossMinor, totals.deductionsMinor, totals.netMinor].every(Number.isSafeInteger)) throw new Error("PAYROLL_TOTAL_OVERFLOW");
    return totals;
  }, { grossMinor: 0, deductionsMinor: 0, netMinor: 0 });
}

export function isPayrollPeriod(value) {
  return typeof value === "string" && /^\\d{4}-(0[1-9]|1[0-2])$/.test(value);
}
