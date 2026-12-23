# Department Staff Leave Requests — Repository Audit

## 1. Repository Structure Relevant to Leave Management
- **Shared Officer Leave UI**: `src/components/StaffLeavePanel.tsx` (`StaffLeavePanel`)
- **Officer Integration**: `src/components/CommsPortalPanel.tsx` renders `<StaffLeavePanel session={session} />` under the "Leave Applications" tab for both **Grievance Officer** (`CATEGORY_OFFICER`) and **Departmental Officer** (`DEPT_OFFICER`).
- **Department Staff Portal**: `src/app/field-staff/page.tsx` → `src/components/field-staff/FieldStaffPortal.tsx` (`tab === "leave"`).
- **Backend API**: `src/app/api/staff/leave/route.ts` (`GET`, `POST`, `PATCH`).
- **Business Logic & Persistence**: `src/lib/leave-service.ts` (`listLeaveAndReassignments`, `submitLeaveRequest`, `cancelLeaveRequest`, `reviewLeaveRequest`) backed by PostgreSQL table `officer_leave_requests`.

## 2. Side-by-Side Comparison (Baseline Before Redesign)
| Feature | Grievance Officer | Departmental Officer | Department Staff (Before) |
|---|---|---|---|
| Component | `StaffLeavePanel` | `StaffLeavePanel` | Custom inline form + card in `FieldStaffPortal.tsx` |
| Leave Balance & Summary | 5 KPI cards (`Leave Balance / 24d`, `Pending`, `Approved`, `Rejected`, `Upcoming Approved`) | Same 5 KPI cards | Single inline `Balance: X days` text label |
| Application Form | 4-col card (`Annual`, `Casual`, `Medical`, `Earned`, `Emergency`) + Start/End Date + Reason | Same | Basic 5-col form (`Casual`, `Sick`, `Annual`, `Emergency`) |
| Request History | 8-col full table with Status filter, Refresh, Request ID, Type, Applied, Dates, Status, Remarks, Cancel | Same | Basic div list without table, filter, refresh, or cancel |
| Empty State | Basic text | Basic text | Plain `"No leave requests submitted."` |
| API & DB | `/api/staff/leave` + `officer_leave_requests` | `/api/staff/leave` + `officer_leave_requests` | `/api/staff/leave` + `officer_leave_requests` |

## 3. Confirmed Visual & Functional Gaps
1. `FieldStaffPortal.tsx` duplicated a minimal leave form/list instead of reusing `StaffLeavePanel`.
2. `FieldStaffPortal.tsx` lacked the 5 KPI summary cards, status filter, refresh button, cancel pending request button, and table columns (`Request ID`, `Applied`, `Dates`, `Status`, `Admin Remarks`, `Actions`).
3. `StaffLeavePanel` lacked automatic leave duration calculation, dark-mode classes (`dark:*`), and a rich empty state with icon & heading.

## 4. Implementation Approach
1. Enhance `src/components/StaffLeavePanel.tsx` with:
   - Automatic inclusive leave duration calculation + inline date-range validation (`endDate < startDate`).
   - Professional empty state (`CalendarCheck` icon, `"No leave requests yet"` heading, explanatory copy).
   - Full `dark:*` theme support matching `OfficerThemeProvider`.
   - Clickable request details modal (showing Request ID, Leave Type, Duration, Reason, Reviewer, and Remarks).
2. Replace the custom `tab === "leave"` implementation in `src/components/field-staff/FieldStaffPortal.tsx` with `<StaffLeavePanel session={initialSession} />`.
3. Verify `GET/POST/PATCH /api/staff/leave` + `tsc --noEmit` + `npm run build`.

## 5. Verification Results (Updated After Implementation)
- `npx.cmd tsc --noEmit`: Passed (exit code 0, zero TypeScript errors).
- `POST/GET/PATCH /api/staff/leave` (`DEPT_STAFF`, `USR-STAFF-D001`): Passed — `GET` returned `annualQuota: 24`, `leaveBalance: 24`; `POST` with `endDate < startDate` returned HTTP `400`; `POST` with valid dates created `LVE-8E12FFC2` (`Pending`); `PATCH` `{ leaveId, action: "CANCEL" }` transitioned it to `Cancelled` (also fixed `submitLeaveRequest` in `src/lib/leave-service.ts` to accept `DEPT_STAFF`).
- `npm.cmd run build`: Passed (exit code 0, compiled and generated 62/62 static pages).
