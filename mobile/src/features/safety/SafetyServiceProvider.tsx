import React, { createContext, useContext, useMemo } from 'react';
import { readLocal, writeLocal } from '../common/localStore';
import { createSafetyService, type SafetyService, type SafetyStorage } from './safetyService';

/** تأخیر مصنوعی سرویس آزمایشی تا حالت‌های loading دیده شوند؛ برای حذف، 0 بگذارید. */
export const MOCK_LATENCY_MS = 250;

/** اگر true شود همهٔ نوشتن‌ها خطا می‌دهند؛ برای بررسی rollback لایک و حالت‌های خطا. */
export const MOCK_FAIL_WRITES = false;

const SafetyServiceContext = createContext<SafetyService | null>(null);

/** سرویس ایمنی را به حافظهٔ محلی کاربر فعلی (localStorage در وب) وصل می‌کند. */
export function SafetyServiceProvider({ owner, children }: { owner: string; children: React.ReactNode }) {
  const service = useMemo<SafetyService>(() => {
    const storage: SafetyStorage = {
      read: (area, fallback) => readLocal(area, owner, fallback),
      write: (area, value) => writeLocal(area, owner, value),
    };
    return createSafetyService(storage, {
      latencyMs: MOCK_LATENCY_MS,
      failWrites: MOCK_FAIL_WRITES,
    });
  }, [owner]);

  return <SafetyServiceContext.Provider value={service}>{children}</SafetyServiceContext.Provider>;
}

export function useSafetyService(): SafetyService {
  const service = useContext(SafetyServiceContext);
  if (!service) throw new Error('useSafetyService باید داخل SafetyServiceProvider استفاده شود.');
  return service;
}
