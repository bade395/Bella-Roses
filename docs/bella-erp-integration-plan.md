# Bella ERP integration plan

## Objective

Bring the operational capabilities already implemented in `bade395/bella-erp` into Bella Roses without replacing Bella Roses' Next.js App Router, TypeScript, Appwrite, tenant/branch model, authorization layer, or visual identity.

This is an incremental product integration, not a wholesale source-tree copy. The ERP repository is a legacy HTML/JavaScript application with its own API endpoints and state assumptions; its browser code must not be copied into the production admin bundle as-is.

## Non-negotiable invariants

- Preserve the current Bella Roses public menu, brand assets, typography, color tokens, admin shell, navigation conventions, and responsive behavior.
- Keep existing menu, QR/table, order, archive, platform support, tenant and branch workflows operational.
- Keep Appwrite API keys server-only. No secrets, credentials, production records, or environment files are copied from bella-erp.
- Every new server route resolves the authenticated staff context and enforces a specific permission. Client-side navigation visibility is not authorization.
- Every tenant-owned record is scoped by tenant and branch on the server. Never trust tenant, branch, price, totals, role, or ownership values supplied by the browser.
- Preserve order and invoice snapshots; operational edits must not rewrite historical records.
- Do not create or mutate production Appwrite resources as part of code deployment. Schema changes require versioned migrations and a documented rollback.
- Do not merge into main or deploy until checks and owner review pass.

## Source inventory

The ERP source currently contains these major capabilities:

| ERP capability | Source evidence | Bella Roses destination |
| --- | --- | --- |
| Executive dashboard | `index.html` | Admin dashboard widgets, backed by scoped reporting APIs |
| Cashier and sales invoices | `cashier.html`, `api/cashier-sales.js`, `api/cashier-invoices.js` | POS workspace and sales/invoice APIs |
| Cashier menu | `api/cashier-menu.js` | Reuse existing menu read model; add POS-specific availability rules only where required |
| Finance and treasury | ERP finance sections in `index.html`, `api/data.js` | Finance ledger, cash accounts, expenses and reconciliation |
| HR and employee profiles | `employee-portal.html`, `lib/employee-portal.js`, `api/staff-files.js` | Staff profiles and employee self-service |
| Attendance | `employee-attendance.html`, `attendance-admin.html`, `api/attendance-event.js`, `api/attendance-admin.js` | Attendance events and manager review |
| Leave management | `leave-management.js` | Leave requests, balances and approval workflow |
| Payroll, advances and deductions | ERP payroll sections in `index.html`, `hr-adjustments.js` | Payroll periods, payslips, advances and adjustments |
| Purchasing and suppliers | ERP purchasing sections in `index.html` | Supplier directory, purchase orders and received invoices |
| Inventory, waste and recipes | ERP stock/recipe sections in `index.html` | Stock ledger, counts, waste and recipe consumption |
| Shift handover and closing | ERP shift sections in `index.html` | Cashier/manager shift close and handover records |
| Kitchen workflow | `kitchen.html` | Kitchen display integrated with existing order statuses |
| QR/table ordering | `table-order.html`, `table-qr.html`, `api/table-orders.js` | Reconcile with Bella Roses' existing secure QR and order APIs; do not duplicate public order creation |
| Reporting and corrective actions | ERP report/manager sections in `index.html` | Tenant/branch-scoped analytics and manager action tracking |

## Existing Bella Roses foundation to reuse

- Next.js 15 App Router and TypeScript strict mode.
- Appwrite TablesDB, Storage and Auth integration.
- `getStaffContext()`, `getStaffUser()` and `hasStaffPermission()` in `src/lib/staff-permissions.ts`.
- Existing roles: owner, manager, cashier, kitchen and service.
- Existing tenant and branch resolution in `src/lib/bade3`.
- Existing staff management at `/admin/staff`.
- Existing orders, menu, tables, archive and reports routes.
- Existing design system in `src/app/globals.css` and admin page components.

## Target module architecture

Use feature-oriented modules under `src/features` (domain types, validation, data access and reusable UI) and thin App Router pages/API handlers. Suggested domains:

- `finance`: accounts, ledger entries, expenses, sales settlement and reconciliation.
- `pos`: register sessions, sales, invoice lines, refunds/void audit and payment method records.
- `hr`: employee profiles, attendance, leave, payroll and adjustments.
- `procurement`: suppliers, purchase orders and receiving.
- `inventory`: items, units, stock movements, counts, waste and recipes.
- `shifts`: opening, handover, closing and cash variance.
- `kitchen`: kitchen tickets and preparation state, interoperating with existing orders.
- `analytics`: read-only aggregated reports and manager action plans.

Use server-side domain services for business rules. API routes should validate input, resolve staff context, enforce permission, scope tenant/branch, call the domain service and return safe DTOs. UI should compose existing Bella Roses components and style tokens rather than introducing a second ERP visual system.

## Permission expansion

Retain existing permission identifiers and add narrowly scoped permissions only when their APIs and role policy are implemented. Candidate identifiers:

- `finance.read`, `finance.manage`
- `pos.use`, `pos.void`, `pos.close_shift`
- `hr.read`, `hr.manage`, `attendance.manage`, `leave.manage`, `payroll.manage`
- `procurement.read`, `procurement.manage`
- `inventory.read`, `inventory.manage`
- `kitchen.manage`
- `shifts.manage`
- `analytics.read`, `manager_actions.manage`

Do not grant these automatically to current roles. Define and test least-privilege role mappings before enabling each module.

## Delivery sequence

1. **Foundation and audit:** branch, source inventory, route/data model mapping, permission matrix, and regression baseline.
2. **POS and shift operations:** cashier register, sales invoices, payment method recording, shift opening/closing and handover. Reuse menu/products and order identities where possible.
3. **Finance:** immutable ledger entries, expenses, cash accounts, reconciliation and finance reports. Define how POS sales post to finance before enabling writes.
4. **Inventory and procurement:** suppliers, purchase orders, receiving, stock movements, waste and recipe consumption. Define units and costing rules before stock deduction.
5. **HR:** employee profiles, attendance, leave, payroll and adjustments with restricted employee self-service.
6. **Kitchen and management analytics:** kitchen workflow integration, operational dashboards and corrective action tracking.
7. **Hardening and rollout:** automated tests, permission/tenant isolation tests, migration dry run, rollback rehearsal, accessibility and responsive QA, then staged deployment.

## Data model and migration requirements

Before implementing any write workflow, document each collection/table, field type, required indexes, uniqueness constraints, tenant/branch ownership, retention policy and audit fields. Prefer append-only ledgers for money and stock. Use idempotency keys for externally retried writes. Record actor ID and timestamps for approvals, voids, adjustments and shift closure.

Existing ERP data must not be copied automatically. If historical data migration is requested later, prepare a separate dry-run import with explicit field mapping, duplicate detection, totals reconciliation and owner sign-off.

## Acceptance gates

- Existing Bella Roses tests continue to pass.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` pass.
- Automated tests prove cross-tenant and cross-branch access is denied.
- Permission tests cover each role and sensitive action.
- Financial and inventory calculations have deterministic unit tests.
- Existing menu, QR, ordering, order status, archive and platform-support flows have regression coverage.
- No production schema, user, membership, or data changes occur without a separately approved migration.

## Current status

This document establishes the integration baseline and source-to-destination mapping. It does not claim that ERP features have already been ported. Feature implementation proceeds in the delivery sequence above, with each module committed and tested independently.
