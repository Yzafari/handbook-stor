import { z } from 'zod';

const emptyToUndefined = (value) => (value === '' || value === null || value === undefined ? undefined : value);

export const registerDeviceSchema = z.object({
  platform: z.enum(['WEB', 'MOBILE', 'web', 'mobile']).transform((value) => value.toUpperCase()),
  installationId: z.string().trim().min(8).max(128),
  deviceInfo: z.object({
    browser: z.string().trim().max(120).optional(),
    os: z.string().trim().max(120).optional(),
    deviceModel: z.string().trim().max(120).optional(),
    appVersion: z.string().trim().max(60).optional(),
  }).optional().default({}),
  publicKey: z.string().max(4096).nullable().optional(),
  fcmToken: z.preprocess(emptyToUndefined, z.string().trim().min(20).max(4096).nullable().optional()),
  notificationPermission: z.preprocess(emptyToUndefined, z.enum(['GRANTED', 'DENIED', 'UNKNOWN']).optional()),
});

export const deviceIdParamSchema = z.object({
  id: z.string().trim().min(1).max(128),
});
