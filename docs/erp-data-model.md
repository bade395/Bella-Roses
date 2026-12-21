# Bella Roses ERP data model and rollout contract

This document defines the target Appwrite TablesDB model. It is a migration specification, not an instruction to mutate a live database. Create tables and indexes only through a reviewed, environment-specific migration after schema compatibility has been verified.

## Shared record envelope

Every operational row must carry:
- `tenant_id`: required tenant identifier.
- `branch_id`: required branch identifier.
- `created_by` / `updated_by`: staff user IDs where applicable.
- Appwrite system timestamps and stable row IDs.
- A server-generated idempotency key for retriable commands where a duplicate would cause a financial or stock effect.

Every server query must constrain both tenant and authorized branch IDs. Client-supplied tenant IDs, branch IDs, totals, stock balances, roles, and actor IDs are never trusted.

## Target tables

| Domain | Tables | Important fields and invariants |
|---|---|---|
| POS | `pos_invoices`, `pos_invoice_items`, `pos_shifts` | Immutable invoice/item snapshots; invoice number unique within tenant+branch; amount stored as integer minor units; payment method and actor snapshot; draft/open/completed/cancelled workflow; shift opening/closing float and counted cash snapshots. |
| Finance | `finance_accounts`, `finance_ledger_entries`, `finance_categories` | Append-only debit/credit entries; no direct balance edits; references to invoice, purchase, payroll, or adjustment; corrections use reversing entries. |
| Inventory | `inventory_items`, `inventory_movements`, `inventory_batches`, `menu_recipes` | Movements are append-only; stock is derived from movement history; unit and quantity validated; batch expiry and recipe consumption tracked by branch. |
| Procurement | `suppliers`, `purchase_orders`, `purchase_order_items`, `goods_receipts` | Supplier and purchase snapshots; receipt creates inventory movements; approval and receipt are separate transitions. |
| HR | `employees`, `employee_documents`, `attendance_events`, `leave_requests`, `payroll_runs`, `payroll_items` | Employee documents private; attendance events append-only; leave approval audited; payroll runs frozen after approval and access limited to explicit payroll permission. |
| Operations | `staff_shifts`, `kitchen_events`, `manager_actions` | Branch-scoped scheduling; kitchen status transitions; corrective actions include actor, reason, before/after snapshot and timestamp. |

## POS snapshot contract

Invoice lines store product ID when available, product name, unit price, quantity, line total, and any options/modifiers at sale time. Later menu edits must not change historical invoices. Monetary values are integer minor units; formatting happens only at presentation boundaries.

## Ledger rules

- Never update or delete a posted finance ledger entry.
- Never update or delete a posted inventory movement.
- Voids, refunds, corrections, and stock adjustments are new compensating records with a reason and actor.
- Posting an invoice, stock movements, and finance entries must be atomic or use an explicit recoverable posting state.
- Idempotency keys must be unique per tenant and operation.

## Access model

Permission identifiers are declared in `src/lib/staff-permissions.ts`. Owner receives the full set; manager receives operational management permissions excluding payroll; cashier receives POS use; kitchen receives kitchen workflow. HR, payroll, and finance access must be granted deliberately through a future per-user override model before exposing sensitive screens.

## Rollout gates

1. Apply schema only to a non-production Appwrite project and verify indexes/attribute limits.
2. Add server-only repositories and APIs with tenant+branch predicates and same-origin checks for mutations.
3. Test duplicate submissions, concurrent invoice posting, cross-tenant access, read-only shares, platform support, and role denial.
4. Reconcile sample invoices and inventory movements against source ERP behavior.
5. Run lint, typecheck, tests, and production build in CI.
6. Obtain owner review before production migration, data import, or enabling new routes.

No legacy PostgreSQL owner keys, kitchen tokens, global state payloads, or session shortcuts may be reused in the multi-tenant Appwrite application.
