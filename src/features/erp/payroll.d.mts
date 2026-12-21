export type PayrollLineInput = { baseSalaryMinor: number; allowancesMinor?: number; overtimeMinor?: number; deductionsMinor?: number };
export type PayrollLine = Readonly<PayrollLineInput & { grossMinor: number; netMinor: number }>;
export function calculatePayrollLine(input: PayrollLineInput): PayrollLine;
export function summarizePayroll(lines: readonly { grossMinor: number; deductionsMinor: number; netMinor: number }[]): { grossMinor: number; deductionsMinor: number; netMinor: number };
export function isPayrollPeriod(value: unknown): value is string;
