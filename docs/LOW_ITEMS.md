# Low-priority fixes summary (Prompt #12)

## 2+3. Calculator: Arabic decimal separators + percentage semantics
- **File**: `mobile/src/core/calculations/expression.js`
- **Fix**: Expression parser now handles both Arabic-Indic decimal separators: U+066B `٬` and U+060C `،` as decimal points. When a single digit follows either separator, it's treated as a decimal point (e.g., `1٬5` = 1.5 and `1،5` = 1.5). For thousands (`1٬500` = 1500), the existing separator rule in normalizeExpression applies.
- **Behavior**: `100 - 20%` = 80 (verified by existing tests). Previously, `1٬5` evaluated to 15 and `1،5` threw; now both parse as 1.5.

## 4. ConductorSpec.weight comment
- **File**: `mobile/src/features/technical-tools/services/pole-mechanical.service.ts`
- **Fix**: Comment changed from `Weight per metre, daN/m` to `Weight per metre, kg/m (×0.981 → daN/m in calculations)`. The data values are in kg/m; the `×0.981` conversion to daN/m happens in the calculation logic (line 269: `weight = conductor.weight * 0.981`). The comment now accurately reflects the data unit.

## 15. Logout decision: all devices
- **File**: `backend/src/services/auth.service.js`
- **Decision**: Logout invalidates **all devices** — increments `tokenVersion` (invalidating all access tokens) and revokes every active refresh token for the user. This is the safer default for shared/public devices.
- **UI copy**: Updated to "خروج از همه دستگاه‌ها" (logout from all devices) in `AdminLayout.jsx` and `DashboardLayout.jsx`.

## 8. Auth middleware 10-second cache grace period
- **File**: `backend/src/middlewares/auth.middleware.js`
- **Fix**: Added comment after `setCachedJson(cacheKey, state, 10)` explaining that the 10-second cache means `isActive` changes won't take effect for 10 seconds, and the admin path invalidates the cache on update so changes propagate immediately. This prevents stale `isActive` state in admin UI when cache is warm.
