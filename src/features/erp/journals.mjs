const safeText = (value, code, max = 500) => {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw new Error(code);
  return value.trim();
};

export function buildBalancedJournal({ tenantId, branchId, actorId, sourceType, sourceId, description = "", idempotencyKey, lines }) {
  for (const [value, code] of [[tenantId,"INVALID_TENANT"],[branchId,"INVALID_BRANCH"],[actorId,"INVALID_ACTOR"],[sourceType,"INVALID_SOURCE_TYPE"],[sourceId,"INVALID_SOURCE_ID"],[idempotencyKey,"INVALID_IDEMPOTENCY_KEY"]]) safeText(value,code,80);
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(idempotencyKey)) throw new Error("INVALID_IDEMPOTENCY_KEY");
  if (!Array.isArray(lines) || lines.length < 2 || lines.length > 100) throw new Error("INVALID_JOURNAL_LINES");
  let debit = 0, credit = 0;
  const normalized = lines.map((line) => {
    const accountId = safeText(line?.accountId,"INVALID_ACCOUNT",36);
    const direction = line?.direction;
    const amountMinor = line?.amountMinor;
    if (!["debit","credit"].includes(direction)) throw new Error("INVALID_DIRECTION");
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) throw new Error("INVALID_AMOUNT");
    if (direction === "debit") debit += amountMinor; else credit += amountMinor;
    if (!Number.isSafeInteger(debit) || !Number.isSafeInteger(credit)) throw new Error("JOURNAL_OVERFLOW");
    return Object.freeze({ accountId, direction, amountMinor, description: typeof line.description === "string" ? line.description.trim().slice(0,500) : "" });
  });
  if (debit !== credit || debit <= 0) throw new Error("JOURNAL_NOT_BALANCED");
  return Object.freeze({
    tenantId, branchId, actorId, sourceType, sourceId,
    description: typeof description === "string" ? description.trim().slice(0,500) : "",
    idempotencyKey, totalDebitMinor: debit, totalCreditMinor: credit,
    lines: Object.freeze(normalized),
  });
}

export function accountBalanceFromJournalLines(lines, accountId, openingBalanceMinor = 0) {
  if (!Number.isSafeInteger(openingBalanceMinor)) throw new Error("INVALID_OPENING_BALANCE");
  return lines.reduce((balance, line) => {
    if (line.accountId !== accountId) return balance;
    if (!Number.isSafeInteger(line.amountMinor) || line.amountMinor <= 0 || !["debit","credit"].includes(line.direction)) throw new Error("INVALID_JOURNAL_LINE");
    return balance + (line.direction === "debit" ? line.amountMinor : -line.amountMinor);
  }, openingBalanceMinor);
}
