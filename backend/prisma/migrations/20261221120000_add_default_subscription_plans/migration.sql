-- Add the six-month and one-year plans when they are missing.
-- Existing plans keep their current name, price and active state.
INSERT INTO "Plan" ("id", "name", "description", "price", "durationDays", "features", "isActive", "createdAt", "updatedAt")
VALUES
  ('default-plan-2', 'اشتراک شش‌ماهه', 'دسترسی شش ماهه', 500000, 180, ARRAY[]::TEXT[], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('default-plan-3', 'اشتراک سالانه', 'دسترسی یک ساله', 900000, 365, ARRAY[]::TEXT[], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
