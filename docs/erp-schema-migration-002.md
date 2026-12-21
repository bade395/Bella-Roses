# Bella Roses ERP schema migration 002 — procurement, recipes, finance and HR

Status: specification only. This file is intentionally not an automatic production migration.
Target database: `bella_roses` (Appwrite TablesDB).
All tables use row security enabled and no public/table-level client permissions. Server API key access only.

## Shared rules
- Every tenant-owned row includes required `tenant_id` and `branch_id` (varchar 36).
- Store money as integer minor units (halalas); currency is SAR unless a future currency field is explicitly added.
- Never accept tenant, branch, actor, balance, total, or approval identity from the browser.
- Preserve posted records. Correct posted finance or stock data with compensating records.
- Do not enable the corresponding UI/API until all tables and indexes in that domain exist and have been verified.

## Procurement

### suppliers
- `tenant_id` varchar(36) required
- `branch_id` varchar(36) required
- `name` varchar(160) required
- `code` varchar(48) optional
- `phone` varchar(40) optional
- `email` varchar(254) optional
- `tax_number` varchar(40) optional
- `address` text optional
- `payment_terms` varchar(120) optional
- `notes` text optional
- `is_active` boolean required default true
- `created_by` varchar(36) required
Indexes: `tenant_branch` key [tenant_id, branch_id]; `supplier_code` key [tenant_id, branch_id, code].

### purchase_orders
- `tenant_id`, `branch_id` varchar(36) required
- `supplier_id` varchar(36) required
- `order_number` varchar(48) required
- `status` enum [draft, submitted, approved, partially_received, received, cancelled] required
- `subtotal_minor`, `tax_minor`, `total_minor` bigint required
- `notes` text optional
- `created_by` varchar(36) required
- `approved_by` varchar(36) optional
- `approved_at`, `expected_at`, `received_at` datetime optional
Indexes: [tenant_id, branch_id, order_number] unique; [tenant_id, branch_id, status].

### purchase_order_items
- `tenant_id`, `branch_id`, `purchase_order_id`, `inventory_item_id` varchar(36) required
- `item_name_snapshot` varchar(160) required
- `unit_snapshot` varchar(24) required
- `quantity_ordered`, `quantity_received` double required
- `unit_cost_minor`, `line_total_minor` bigint required
Indexes: [tenant_id, branch_id, purchase_order_id].

### goods_receipts
- `tenant_id`, `branch_id`, `purchase_order_id` varchar(36) required
- `receipt_number` varchar(48) required
- `status` enum [posted, reversed] required
- `received_by` varchar(36) required
- `received_at` datetime required
- `notes` text optional
Indexes: [tenant_id, branch_id, receipt_number] unique; [tenant_id, branch_id, purchase_order_id].

## Recipes and stock costing

### menu_recipes
- `tenant_id`, `branch_id`, `product_id`, `inventory_item_id` varchar(36) required
- `product_name_snapshot` varchar(160) required
- `ingredient_name_snapshot` varchar(160) required
- `quantity` double required
- `unit_snapshot` varchar(24) required
- `is_active` boolean required default true
- `version` integer required default 1
Indexes: [tenant_id, branch_id, product_id]; [tenant_id, branch_id, inventory_item_id].

A sale must snapshot the recipe version and create a recoverable consumption posting. Do not deduct stock until the POS-to-inventory posting workflow is idempotent and reconciled.

## Finance

### finance_accounts
- `tenant_id`, `branch_id` varchar(36) required
- `name` varchar(120) required
- `account_type` enum [cash, bank, card_clearing, receivable, payable, expense, revenue, equity] required
- `currency` varchar(3) required default SAR
- `is_active` boolean required default true
Indexes: [tenant_id, branch_id, account_type].

### finance_categories
- `tenant_id`, `branch_id` varchar(36) required
- `name` varchar(120) required
- `direction` enum [income, expense] required
- `is_active` boolean required default true
Indexes: [tenant_id, branch_id, direction].

### finance_ledger_entries
- `tenant_id`, `branch_id`, `account_id` varchar(36) required
- `entry_number` varchar(48) required
- `direction` enum [debit, credit] required
- `amount_minor` bigint required
- `currency` varchar(3) required default SAR
- `source_type` varchar(40) required
- `source_id` varchar(36) required
- `idempotency_key` varchar(80) required
- `description` varchar(500) optional
- `created_by` varchar(36) required
- `reversal_of` varchar(36) optional
Indexes: [tenant_id, branch_id, idempotency_key] unique; [tenant_id, branch_id, account_id]; [tenant_id, branch_id, source_type, source_id].

Ledger entries are append-only. A posted invoice/refund/purchase/payroll operation must produce balanced debit/credit entries in one transaction or through an explicit pending-posting state with retry and reconciliation.

## HR

### employees
- `tenant_id`, `branch_id` varchar(36) required
- `employee_number` varchar(40) required
- `name` varchar(160) required
- `email` varchar(254) optional
- `phone` varchar(40) optional
- `job_title` varchar(120) optional
- `employment_status` enum [active, on_leave, suspended, terminated] required
- `joined_at` datetime optional
- `base_salary_minor` bigint optional; accessible only with payroll permission
- `created_by` varchar(36) required
Indexes: [tenant_id, branch_id, employee_number] unique; [tenant_id, branch_id, employment_status].

### attendance_events
- `tenant_id`, `branch_id`, `employee_id` varchar(36) required
- `event_type` enum [clock_in, clock_out, correction] required
- `occurred_at` datetime required
- `source` enum [employee, manager, system] required
- `actor_id` varchar(36) required
- `reason` varchar(500) optional
Indexes: [tenant_id, branch_id, employee_id, occurred_at].

### leave_requests
- `tenant_id`, `branch_id`, `employee_id` varchar(36) required
- `leave_type` varchar(48) required
- `starts_at`, `ends_at` datetime required
- `status` enum [pending, approved, rejected, cancelled] required
- `reason` varchar(1000) optional
- `reviewed_by` varchar(36) optional
- `reviewed_at` datetime optional
Indexes: [tenant_id, branch_id, employee_id, status].

### payroll_runs
- `tenant_id`, `branch_id` varchar(36) required
- `period_start`, `period_end` datetime required
- `status` enum [draft, calculated, approved, paid, cancelled] required
- `total_minor` bigint required
- `created_by` varchar(36) required
- `approved_by` varchar(36) optional
Indexes: [tenant_id, branch_id, period_start, period_end] unique.

### payroll_items
- `tenant_id`, `branch_id`, `payroll_run_id`, `employee_id` varchar(36) required
- `base_minor`, `allowances_minor`, `deductions_minor`, `net_minor` bigint required
- `calculation_snapshot` text required
Indexes: [tenant_id, branch_id, payroll_run_id]; [tenant_id, branch_id, employee_id].

## Rollout checklist
1. Apply to a dedicated non-production Appwrite project first.
2. Verify all column types, required flags, enum values, indexes, and row-security settings against the Appwrite project.
3. Test cross-tenant and cross-branch isolation using two separate staff accounts.
4. Test duplicate submit/retry and concurrent writes.
5. Reconcile purchase receipt quantities, inventory movement totals, and balanced finance entries.
6. Grant domain permissions deliberately; payroll must never be included in manager defaults.
7. Enable each domain only after the matching schema and end-to-end tests pass.
