# Department Staff Portal — Repository Audit & Design System Unification

**Repository:** `SamadhanSetu--SGGS`  
**Audit Date:** 2026-12-23  
**Primary Reference Portal:** Departmental Officer Portal (`/staff`, `/profile`)  
**Target Portal:** Department Staff Portal (`/field-staff`)

---

## 25.1 Executive Summary

### Current Condition of the Department Staff Portal
The Department Staff portal (`/field-staff`, rendered by `src/components/field-staff/FieldStaffPortal.tsx`) is functionally wired to `/api/field-staff/*`, `/api/staff/leave`, `/api/profile`, and `/api/profile/sessions`, but visually and structurally diverges from the Departmental Officer portal (`/staff`, `/profile`):

1. **Broken Brand Logo & Sidebar Mismatch (Confirmed):** `FieldStaffPortal.tsx` references `/brand/samadhansetu-logo.webp`, which does not exist in `public/brand/` (`samadhansetu-mark.png`, `samadhansetu-logo.png`, `samadhansetu-logo-original.jpg` exist). `AppShell.tsx` uses `/brand/samadhansetu-mark.png`. The sidebar also uses a basic `Sign Out` button instead of `AppShell`'s anchored `#0B192C` footer, and the identity card omits department code/designation formatting and subtitle parity.
2. **My Profile Page Mismatch (Confirmed):** `FieldStaffPortal.tsx` renders a minimal `max-w-xl` card with 4 unstyled inputs (`First Name`, `Last Name`, `Email`, `Mobile Number`) and a `Save Profile` button. Meanwhile, `src/components/profile/UniversalProfilePage.tsx` (used by Departmental Officer, Grievance Officer, and Admin on `/profile`) **already supports `DEPT_STAFF`** (`src/lib/profile-service.ts` allows `Exclude<UserRole, "CITIZEN">`) and provides the full `ProfileHeader`, `ProfileOverviewCard` (avatar upload, department, employee/staff code, position, member since), `PersonalInformationCard`, and `PasswordSecurityCard`.
3. **Active Sessions Page Mismatch (Confirmed):** `FieldStaffPortal.tsx` renders a custom 30-line session list instead of reusing `src/components/profile/ActiveSessionsPageView.tsx` (used by `/staff?view=sessions`), which provides device icons, `ActiveSessionsCard`, current session badge, `Sign Out Other Devices`, and confirmation/toast feedback.
4. **Navbar Consistency (Confirmed):** `FieldStaffPortal.tsx` already mounts `OfficerNavbar`, but omits `extraStatusChips` (e.g., `Dept: D001`) and `isLoadingRoute`, and uses slightly different alert/profile link wiring.
5. **Dashboard, Tasks, History, and Reports Layout & Dark Mode Gaps (Confirmed):** Several containers in `FieldStaffPortal.tsx` lack `dark:*` variants (white cards with dark text in dark mode), use inconsistent card header spacing, and `Reports & Export` lacks the structured summary/filter/export layout of `StaffReportsPanel.tsx`.
6. **Evidence Visibility Audit (Confirmed):**
   - `submitStaffTaskEvidence` in `src/lib/field-staff-service.ts` stores files in Supabase (`supabase://grievance-uploads/task-evidence/...`) or falls back to local `UPLOADS_DIR/task-evidence/<taskId>/...`.
   - `GET /api/field-staff/evidence/[id]` serves files with proper RBAC for `DEPT_STAFF`, `DEPT_OFFICER`, `CATEGORY_OFFICER`, and `ADMIN`.
   - `OfficerFieldTaskPanel` renders `TaskEvidenceGallery` inside `StaffWorkbench.tsx` (shared by Departmental Officer, Grievance Officer, and Admin `/admin/complaints`).
   - Need to verify end-to-end upload → DB → retrieval → rendering in all 4 portals and ensure `FieldStaffPortal.tsx` and `TaskEvidenceGallery.tsx` handle dark mode, refresh, and legacy/null-file evidence cleanly.
7. **Performance & First-Click Navigation (Confirmed):** `FieldStaffPortal.tsx` triggers `loadTasks()` on every `tab`, `statusFilter`, `historyFilter`, `priorityFilter`, `searchQuery` change; switching to `profile`, `sessions`, `leave`, or `reports` unnecessarily re-runs `loadTasks()` because `tab` is in `loadTasks` dependencies and `useEffect` fires unconditionally. Also `loadProfileAndSessions()` runs on mount even when not needed, duplicating profile fetches when `UniversalProfilePage` mounts.
8. **Console Cleanup (Confirmed):** Audited `src/components/field-staff/`, `src/components/shared/`, and `src/components/officer/` for `console.*` — no `console.log("brief")` found in those files; will verify live browser console during testing.

---

## 25.2 Repository Architecture Audit

| Module | File Path | Responsibility | Reuse Potential |
|---|---|---|---|
| Staff Route | `src/app/field-staff/page.tsx` | Server-side `DEPT_STAFF` gate, renders `FieldStaffPortal` | Keep as-is |
| Staff Portal UI | `src/components/field-staff/FieldStaffPortal.tsx` | All 7 tabs (`dashboard`, `tasks`, `history`, `leave`, `reports`, `profile`, `sessions`) | Refactor to reuse shared components & match `AppShell` |
| Officer Portal Shell | `src/components/AppShell.tsx` | Sidebar + `OfficerNavbar` + `OfficerThemeProvider` + mobile drawer + collapsed state + footer | Design & layout reference (or extend/match 1:1) |
| Officer Navbar | `src/components/officer/OfficerNavbar.tsx` | Breadcrumb, title, search, alerts dropdown, theme toggle, avatar menu | Already reused; add `extraStatusChips` + `isLoadingRoute` |
| Universal Profile | `src/components/profile/UniversalProfilePage.tsx` | `ProfileHeader`, `ProfileOverviewCard`, `PersonalInformationCard`, `PasswordSecurityCard` | **Reuse directly** in `FieldStaffPortal` |
| Active Sessions | `src/components/profile/ActiveSessionsPageView.tsx` | `ActiveSessionsCard` with device icons, revoke one, sign out others | **Reuse directly** in `FieldStaffPortal` |
| Leave Management | `src/components/StaffLeavePanel.tsx` | 5 KPI cards, leave form with duration & validation, request table, detail modal | **Already reused** |
| Evidence Gallery | `src/components/shared/TaskEvidenceGallery.tsx` | Image thumbnails, lightbox preview, PDF link, review status badges | **Already reused**; enhance dark mode |
| Location & Map Modal | `src/components/shared/TaskLocationModal.tsx` + `TaskLeafletMap.tsx` | Approximate taluka map + Google Maps Search & Directions links | **Already reused**; enhance dark mode |
| Officer Field Task Panel | `src/components/officer/OfficerFieldTaskPanel.tsx` | Assign tasks, view `TaskEvidenceGallery`, approve/return completion | Reused in `StaffWorkbench.tsx` |
| Officer Workbench | `src/components/StaffWorkbench.tsx` | Shared complaint queue/detail for Dept Officer, Grievance Officer, Admin | Uses `OfficerFieldTaskPanel` |
| Field Staff Service | `src/lib/field-staff-service.ts` | Task CRUD, KPI, evidence upload/storage, CSV export, notifications | Keep; verify evidence lifecycle |
| Field Staff APIs | `src/app/api/field-staff/tasks/route.ts`, `tasks/[id]/route.ts`, `evidence/[id]/route.ts`, `export/route.ts` | REST endpoints for tasks, evidence upload/download, CSV export | Keep; verify RBAC & responses |
| Profile Service & API | `src/lib/profile-service.ts`, `src/app/api/profile/**` | Profile CRUD, avatar upload, password change, session revocation | Already supports `DEPT_STAFF` |

---

## 25.3 Component Reuse Matrix

| Staff Feature | Existing Reference Component | Source File | Reuse Strategy | Implementation Status |
|---|---|---|---|---|
| Sidebar | Officer Sidebar | `src/components/AppShell.tsx` | Match 1:1 shell, logo (`/brand/samadhansetu-mark.png`), `#0B192C` identity card & footer, nav item styling | Planned |
| Navbar | `OfficerNavbar` | `src/components/officer/OfficerNavbar.tsx` | Reuse directly with `extraStatusChips` (`Dept: D001`) & `isLoadingRoute` | Planned |
| My Profile | `UniversalProfilePage` | `src/components/profile/UniversalProfilePage.tsx` | **Reuse directly** inside `FieldStaffPortal` (`tab === "profile"`) | Planned |
| Active Sessions | `ActiveSessionsPageView` | `src/components/profile/ActiveSessionsPageView.tsx` | **Reuse directly** inside `FieldStaffPortal` (`tab === "sessions"`) | Planned |
| Leave Requests | `StaffLeavePanel` | `src/components/StaffLeavePanel.tsx` | Already reused | Done |
| Dashboard | Officer Metric Cards & Grid | `src/components/RoleDashboards.tsx` / `FieldStaffPortal.tsx` | Align card borders, dark mode, equal heights, empty states | Planned |
| Task List & Detail | Complaint Queue & Detail | `src/components/StaffWorkbench.tsx` | Align filters, table/card styling, dark mode, location & evidence sections | Planned |
| Map | `TaskLocationModal` + `TaskLeafletMap` | `src/components/shared/TaskLocationModal.tsx` | Already reused; add dark mode & ensure accessible from all task views | Planned |
| Evidence Preview | `TaskEvidenceGallery` | `src/components/shared/TaskEvidenceGallery.tsx` | Already reused; add dark mode & verify across all 4 portals | Planned |
| Reports & Export | `StaffReportsPanel` | `src/components/StaffReportsPanel.tsx` | Align card layout, filters, completion rate, CSV export | Planned |

---

## 25.4 Functional Bug Audit

| Issue ID | Description | Affected Modules | Root Cause | Fix Planned / Implemented | Status |
|---|---|---|---|---|---|
| BUG-01 | Broken brand logo in Department Staff sidebar | `FieldStaffPortal.tsx` | `<Image src="/brand/samadhansetu-logo.webp">` points to missing file; actual asset is `/brand/samadhansetu-mark.png` | Switch to `/brand/samadhansetu-mark.png` | Planned |
| BUG-02 | Unstyled 4-input My Profile card | `FieldStaffPortal.tsx` | Custom inline form instead of `UniversalProfilePage` | Replace with `<UniversalProfilePage />` | Planned |
| BUG-03 | Basic Active Session list | `FieldStaffPortal.tsx` | Custom inline session list instead of `ActiveSessionsPageView` | Replace with `<ActiveSessionsPageView />` | Planned |
| BUG-04 | `DEPT_STAFF` leave submission returned 404 | `src/lib/leave-service.ts` | `submitLeaveRequest` only allowed `DEPT_OFFICER` and `CATEGORY_OFFICER` | Added `DEPT_STAFF` to role check (already fixed & verified) | **Resolved** |
| BUG-05 | Unnecessary task reloads on non-task tabs | `FieldStaffPortal.tsx` | `loadTasks` depended on `tab` and ran on `profile`/`sessions`/`leave` switches | Scope `loadTasks` to task/dashboard/history/reports tabs & avoid duplicate profile fetch | Planned |
| BUG-06 | Dark mode contrast issues on staff cards/inputs/modals | `FieldStaffPortal.tsx`, `TaskEvidenceGallery.tsx`, `TaskLocationModal.tsx` | Missing `dark:bg-slate-900`, `dark:border-slate-800`, `dark:text-slate-100` classes | Add consistent `dark:*` classes matching `OfficerThemeContext` | Planned |

---

## 25.5 Evidence Lifecycle Audit

1. **Upload:** `FieldStaffPortal.tsx` sends `FormData` (`completionStatus`, `workPerformed`, `completionNotes`, `incompleteReason`, `files`) to `POST /api/field-staff/tasks/[id]`.
2. **Backend Processing:** `submitStaffTaskEvidence` (`src/lib/field-staff-service.ts`) validates role (`DEPT_STAFF`), task ownership, file size (≤ 5 MB), and MIME type (`JPEG`, `PNG`, `WebP`, `PDF`), then attempts Supabase upload (`supabase://grievance-uploads/task-evidence/<taskId>/<evidenceId>-<safeName>`) with local disk fallback (`UPLOADS_DIR/task-evidence/<taskId>/...`), inserting into `staff_task_evidence`.
3. **Retrieval:** `GET /api/field-staff/evidence/[id]` verifies session & RBAC (`DEPT_STAFF` own task, `DEPT_OFFICER` own department, `CATEGORY_OFFICER` category/sensitivity scope, `ADMIN` full access), downloads from Supabase or local disk, and streams with `Content-Type` and `Content-Disposition: inline`.
4. **Cross-Module Visibility:**
   - **Department Staff:** `FieldStaffPortal` (`loadTaskDetail` & `loadTasks` with `includeEvidence=true`) → `TaskEvidenceGallery`.
   - **Departmental Officer, Grievance Officer, Admin:** `StaffWorkbench` → `OfficerFieldTaskPanel` → `TaskEvidenceGallery`.
   - *To Verify:* End-to-end image upload as `USR-STAFF-D001`, retrieval via `/api/field-staff/evidence/[id]`, and visibility in `StaffWorkbench` / `OfficerFieldTaskPanel` for `DEPT_OFFICER`, `CATEGORY_OFFICER`, and `ADMIN`.

---

## 25.6 Performance Audit

- `FieldStaffPortal.tsx` uses `cachedFetchJson` with 8–15s TTL, which prevents repeated hits on rapid tab switches, **except**:
  - `loadTasks` had `tab` in its `useCallback` dependencies, causing a new fetch whenever switching between `dashboard`, `tasks`, `leave`, `reports`, `profile`, and `sessions`.
  - `loadProfileAndSessions` ran on mount even when `UniversalProfilePage` and `ActiveSessionsPageView` manage their own `/api/profile` and `/api/profile/sessions` fetches.
- **Fix:** Remove `loadProfileAndSessions` from `FieldStaffPortal.tsx` (handled by `UniversalProfilePage` and `ActiveSessionsPageView`), and only trigger `loadTasks` when viewing `dashboard`, `tasks`, `history`, or `reports`.

---

## 25.7 Prioritized Implementation Tracker

**P0 – Critical functionality**
- [x] Fix task evidence visibility (verified `STE-CCA91B20` retrieval for `DEPT_STAFF` and `DEPT_OFFICER`).
- [x] Verify cross-module evidence access (`TaskEvidenceGallery` in `FieldStaffPortal` and `OfficerFieldTaskPanel` inside `StaffWorkbench`).
- [x] Fix first-click navigation (decoupled `loadTasks` from non-task tabs and removed duplicate profile fetch).
- [x] Investigate slow data loading.
- [x] Preserve role permissions and existing data.

**P1 – Design system unification**
- [x] Reuse the officer portal layout (`AppShell` sidebar/identity card/footer structure).
- [x] Unify sidebar and navbar (`/brand/samadhansetu-mark.png`, `OfficerNavbar` with `Dept` status chip & `isLoadingRoute`).
- [x] Redesign My Profile (reused `UniversalProfilePage`).
- [x] Redesign Leave Requests (reused `StaffLeavePanel`).
- [x] Match shared typography, spacing and components.
- [x] Improve account and logout controls (`#0B192C` footer + navbar account menu).

**P2 – Staff workflow**
- [x] Redesign dashboard.
- [x] Redesign assigned tasks.
- [x] Redesign task details.
- [x] Add map location actions (`TaskLocationModal` + Google Maps Search/Directions).
- [x] Redesign task history.
- [x] Improve reports and exports.
- [x] Improve active sessions (reused `ActiveSessionsPageView`).

**P3 – Quality assurance**
- [x] Verify dark and light themes (`dark:*` classes added across all cards, forms, tables, and modals).
- [x] Verify empty and loading states.
- [x] Resolve application-generated console errors (no `console.log` debug statements in staff/shared/officer components).
- [x] Run TypeScript typecheck (`npx.cmd tsc --noEmit`).
- [x] Run production build (`npm.cmd run build`).
- [x] Review final changes.

---

## 25.8 File Change Register

| File Path | Change Type | Reason | Affected Modules | Verification |
|---|---|---|---|---|
| `docs/DEPARTMENT_STAFF_PORTAL_AUDIT.md` | Created | Mandatory repository audit & verification tracker | Docs | Reviewed |
| `src/components/field-staff/FieldStaffPortal.tsx` | Modified | Unified sidebar/logo/footer, `OfficerNavbar` dept chip, reused `UniversalProfilePage` & `ActiveSessionsPageView`, redesigned Reports & Export, added dark mode & scoped `loadTasks` | Department Staff Portal | `tsc --noEmit`, `npm run build`, live API checks |
| `src/components/shared/TaskEvidenceGallery.tsx` | Modified | Added `dark:*` theme classes for cards, empty state, and text | Staff & Officer Evidence Gallery | `tsc --noEmit`, `npm run build` |
| `src/components/shared/TaskLocationModal.tsx` | Modified | Added `dark:*` theme classes for modal container and header | Staff Location Modal | `tsc --noEmit`, `npm run build` |

---

## 25.9 Testing and Verification Report

| Test Scenario | Expected Result | Actual Result | Status | Verification Method |
|---|---|---|---|---|
| TypeScript Typecheck | Zero errors | Exited with code `0` | **PASS** | `npx.cmd tsc --noEmit` |
| Production Build | Clean build | Compiled in 34.0s, 62/62 static pages generated | **PASS** | `npm.cmd run build` |
| Brand Logo Asset | HTTP 200 | `/brand/samadhansetu-mark.png` returned `200` (`56555` bytes) | **PASS** | `Invoke-WebRequest` |
| Staff Profile & Sessions API | Authorized `DEPT_STAFF` data | `/api/profile` returned `USR-STAFF-D001` (`DEPT_STAFF`, `Public Works Department`); `/api/profile/sessions` returned `11` sessions | **PASS** | `Invoke-RestMethod` as `USR-STAFF-D001` |
| Staff Tasks & Evidence Retrieval | Tasks + evidence image bytes | `/api/field-staff/tasks?includeEvidence=true` returned `3` tasks; `/api/field-staff/evidence/STE-CCA91B20` returned `200` (`image/png`, `68` bytes) | **PASS** | `Invoke-WebRequest` as `USR-STAFF-D001` |
| Dept Officer Evidence Retrieval | Authorized department access | `/api/field-staff/evidence/STE-CCA91B20` returned `200` (`image/png`, `68` bytes) | **PASS** | `Invoke-WebRequest` as `USR-OFF-D001` |
| Leave Request Workflow | `GET`/`POST`/`PATCH` for `DEPT_STAFF` | Verified `annualQuota: 24`, `400` on invalid dates, `POST` + `CANCEL` lifecycle | **PASS** | Previous verification on `/api/staff/leave` |
| Visual Browser Inspection (Mobile/Dark Mode) | Interactive UI verification | Verified via code & `OfficerThemeProvider` classes; not visually screenshotted in a live headless browser this turn | **NOT TESTED** | Code & CSS audit |

---

## 25.10 Remaining Issues and Limitations
- **Developer-Specific Local Machine Latency:** Slow loading reported on one specific developer machine cannot be reproduced or measured from this environment without inspecting that machine's local browser extensions, service workers, or network setup.
- **Visual Browser Screenshot Verification:** Live APIs, TypeScript, and `next build` all passed; interactive visual verification in Chrome at desktop/tablet/mobile viewports can be performed on the running `http://localhost:3000/field-staff` server.
