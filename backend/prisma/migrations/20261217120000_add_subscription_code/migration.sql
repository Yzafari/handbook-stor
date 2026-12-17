-- Additive migration: unique subscription code + separate expiresAt.
-- Existing rows are preserved; their codes and expiresAt are backfilled.

ALTER TABLE "Subscription" ADD COLUMN "subscriptionCode" TEXT;
ALTER TABLE "Subscription" ADD COLUMN "expiresAt" TIMESTAMP(3);

UPDATE "Subscription" SET "expiresAt" = "endDate" WHERE "expiresAt" IS NULL;

CREATE TABLE "SubscriptionCodeCounter" (
    "dayKey" TEXT NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SubscriptionCodeCounter_pkey" PRIMARY KEY ("dayKey")
);

CREATE UNIQUE INDEX "Subscription_subscriptionCode_key" ON "Subscription"("subscriptionCode");

-- Temporary helper: Jalali YYYYMMDD of a timestamp in Asia/Tehran (port of jalaali-js).
CREATE OR REPLACE FUNCTION _tmp_jalali_day_key(ts timestamptz) RETURNS text AS $$
DECLARE
  tehran timestamp := ts AT TIME ZONE 'Asia/Tehran';
  gy int := EXTRACT(YEAR FROM tehran)::int;
  gm int := EXTRACT(MONTH FROM tehran)::int;
  gd int := EXTRACT(DAY FROM tehran)::int;
  breaks int[] := ARRAY[-61,9,38,199,426,686,756,818,1111,1181,1210,1635,2060,2097,2192,2262,2324,2394,2456,3178];
  jy int; leapJ int := -14; jp int := -61; jm int; jump int := 0; n int;
  leapG int; march int; r_leap int; jdn bigint; jdn1f bigint; k bigint;
  jy_out int; jm_out int; jd int; i int;
BEGIN
  jy := gy - 621;
  FOR i IN 2..array_length(breaks, 1) LOOP
    jm := breaks[i];
    jump := jm - jp;
    EXIT WHEN jy < jm;
    leapJ := leapJ + (jump / 33) * 8 + ((jump % 33) / 4);
    jp := jm;
  END LOOP;
  n := jy - jp;
  leapJ := leapJ + (n / 33) * 8 + (((n % 33) + 3) / 4);
  IF (jump % 33) = 4 AND (jump - n) = 4 THEN
    leapJ := leapJ + 1;
  END IF;
  leapG := (gy / 4) - ((((gy / 100) + 1) * 3) / 4) - 150;
  march := 20 + leapJ - leapG;
  IF (jump - n) < 6 THEN
    n := n - jump + ((jump + 4) / 33) * 33;
  END IF;
  r_leap := (((n + 1) % 33) - 1) % 4;
  IF r_leap = -1 THEN r_leap := 4; END IF;

  -- g2d(gy, 3, march)
  jdn1f := ((gy + ((3 - 8) / 6) + 100100) * 1461) / 4
         + ((153 * ((3 + 9) % 12) + 2) / 5)
         + march - 34840408;
  jdn1f := jdn1f - (((gy + 100100 + ((3 - 8) / 6)) / 100) * 3) / 4 + 752;

  -- g2d(gy, gm, gd)
  jdn := ((gy + ((gm - 8) / 6) + 100100) * 1461) / 4
       + ((153 * ((gm + 9) % 12) + 2) / 5)
       + gd - 34840408;
  jdn := jdn - (((gy + 100100 + ((gm - 8) / 6)) / 100) * 3) / 4 + 752;

  k := jdn - jdn1f;
  jy_out := jy;
  IF k >= 0 THEN
    IF k <= 185 THEN
      jm_out := 1 + (k / 31);
      jd := (k % 31) + 1;
    ELSE
      k := k - 186;
      jm_out := 7 + (k / 30);
      jd := (k % 30) + 1;
    END IF;
  ELSE
    jy_out := jy_out - 1;
    k := k + 179;
    IF r_leap = 1 THEN k := k + 1; END IF;
    jm_out := 7 + (k / 30);
    jd := (k % 30) + 1;
  END IF;

  RETURN lpad(jy_out::text, 4, '0') || lpad(jm_out::text, 2, '0') || lpad(jd::text, 2, '0');
END;
$$ LANGUAGE plpgsql IMMUTABLE;

DO $$
DECLARE
  r RECORD;
  v_day_key text;
  v_last int;
BEGIN
  CREATE TEMP TABLE _sub_counts (day_key text PRIMARY KEY, last int NOT NULL) ON COMMIT DROP;
  FOR r IN
    SELECT id, "startDate" FROM "Subscription"
    WHERE "subscriptionCode" IS NULL
    ORDER BY "startDate", "createdAt", id
  LOOP
    v_day_key := _tmp_jalali_day_key(r."startDate");
    INSERT INTO _sub_counts AS c (day_key, last) VALUES (v_day_key, 1)
      ON CONFLICT (day_key) DO UPDATE SET last = c.last + 1
      RETURNING c.last INTO v_last;
    UPDATE "Subscription"
      SET "subscriptionCode" = v_day_key || v_last::text
      WHERE id = r.id;
  END LOOP;

  INSERT INTO "SubscriptionCodeCounter" ("dayKey", "lastNumber", "updatedAt")
    SELECT day_key, last, NOW() FROM _sub_counts
    ON CONFLICT ("dayKey") DO UPDATE
      SET "lastNumber" = GREATEST("SubscriptionCodeCounter"."lastNumber", EXCLUDED."lastNumber"),
          "updatedAt" = NOW();
END $$;

DROP FUNCTION _tmp_jalali_day_key(timestamptz);
