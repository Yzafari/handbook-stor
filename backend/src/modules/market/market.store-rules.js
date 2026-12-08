export const STORE_ACTIONS = {
  approve: {
    from: ['PENDING', 'UNDER_REVIEW'],
    to: 'APPROVED',
    needsReason: false,
    roles: ['ADMIN', 'SUPER_ADMIN'],
    needsCorrection: false,
  },
  reject: {
    from: ['PENDING', 'UNDER_REVIEW'],
    to: 'REJECTED',
    needsReason: true,
    roles: ['ADMIN', 'SUPER_ADMIN'],
    needsCorrection: false,
  },
  'request-correction': {
    from: ['PENDING', 'UNDER_REVIEW'],
    to: 'UNDER_REVIEW',
    needsReason: true,
    roles: ['ADMIN', 'SUPER_ADMIN'],
    needsCorrection: true,
  },
  suspend: {
    from: ['APPROVED', 'RESTRICTED'],
    to: 'SUSPENDED',
    needsReason: true,
    roles: ['ADMIN', 'SUPER_ADMIN'],
    needsCorrection: false,
  },
  restrict: {
    from: ['APPROVED'],
    to: 'RESTRICTED',
    needsReason: true,
    roles: ['ADMIN', 'SUPER_ADMIN'],
    needsCorrection: false,
  },
  reactivate: {
    from: ['SUSPENDED', 'RESTRICTED'],
    to: 'APPROVED',
    needsReason: true,
    roles: ['ADMIN', 'SUPER_ADMIN'],
    needsCorrection: false,
  },
  close: {
    from: ['APPROVED', 'SUSPENDED', 'RESTRICTED', 'REJECTED'],
    to: 'CLOSED',
    needsReason: true,
    roles: ['SUPER_ADMIN'],
    needsCorrection: false,
  },
};

export function checkStoreAction({ action, currentStatus, role, reason }) {
  const def = STORE_ACTIONS[action];

  if (!def) {
    return { ok: false, code: 'INVALID_ACTION', status: 400 };
  }

  if (!def.roles.includes(role)) {
    return { ok: false, code: 'FORBIDDEN_ROLE', status: 403 };
  }

  if (!def.from.includes(currentStatus)) {
    return { ok: false, code: 'INVALID_STATE', status: 409 };
  }

  if (def.needsReason && (typeof reason !== 'string' || reason.trim() === '')) {
    return { ok: false, code: 'REASON_REQUIRED', status: 400 };
  }

  return { ok: true, def };
}

export function storeNotification(action, storeName, reason) {
  const notifications = {
    approve: {
      title: 'فروشگاه شما تأیید شد',
      body: `فروشگاه ${storeName} توسط پشتیبانی تأیید شد و اکنون میتوانید محصولات خود را ثبت کنید.`,
    },
    reject: {
      title: 'درخواست فروشگاه شما رد شد',
      body: `درخواست فروشگاه ${storeName} رد شد. دلیل: ${reason}`,
    },
    'request-correction': {
      title: 'درخواست فروشگاه نیازمند اصلاح است',
      body: `برای فروشگاه ${storeName} اصلاحاتی لازم است: ${reason}`,
    },
    suspend: {
      title: 'فروشگاه شما تعلیق شد',
      body: `فروشگاه ${storeName} تعلیق شد. دلیل: ${reason}`,
    },
    restrict: {
      title: 'فروشگاه شما محدود شد',
      body: `فروشگاه ${storeName} محدود شد. دلیل: ${reason}`,
    },
    reactivate: {
      title: 'فروشگاه شما دوباره فعال شد',
      body: `فروشگاه ${storeName} دوباره فعال شد.`,
    },
    close: {
      title: 'فروشگاه شما بسته شد',
      body: `فروشگاه ${storeName} بسته شد. دلیل: ${reason}`,
    },
  };

  return notifications[action];
}
