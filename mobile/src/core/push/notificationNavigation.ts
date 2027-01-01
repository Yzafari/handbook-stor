export type NotificationNavTarget = {
  targetType?: string | null;
  targetId?: string | null;
  type?: string | null;
  metadata?: any;
};

export function resolveNotificationTargetType(target: NotificationNavTarget): string {
  if (target?.targetType) return String(target.targetType);
  const type = String(target?.type || '').toUpperCase();
  if (type.includes('CHAT') || type === 'PUBLIC_CHAT_MESSAGE' || type === 'CHAT_MESSAGE') return 'PUBLIC_CHAT';
  if (type.includes('TICKET')) return 'TICKET';
  if (type.includes('ORDER')) return 'MARKET_ORDER';
  if (type.includes('SAFETY')) return 'SAFETY_VIDEO';
  if (type.includes('PAYMENT')) return 'PAYMENT';
  if (type === 'TARGETED_ALERT' || type === 'ADMIN_BROADCAST') return 'TARGETED_ALERT';
  return 'GENERAL';
}

export function navigateToNotificationTarget(router: any, target: NotificationNavTarget): void {
  const targetType = resolveNotificationTargetType(target);
  const targetId = target?.targetId ? String(target.targetId) : null;
  const metadata = target?.metadata || {};
  const go = (path: string, params?: any) => {
    try {
      (router as any).push(params ? { pathname: path, params } : path);
    } catch {
      /* ignore */
    }
  };
  switch (targetType) {
    case 'PUBLIC_CHAT':
      go('/chat', targetId ? { highlightMessageId: targetId } : {});
      break;
    case 'PRIVATE_CHAT':
      go(metadata?.projectId ? '/project/' + metadata.projectId : '/projects', targetId ? { highlightMessageId: targetId } : {});
      break;
    case 'TICKET':
      go(targetId ? '/tickets/' + targetId : '/tickets');
      break;
    case 'MARKET_ORDER':
      go(targetId ? '/user/orders/' + targetId : '/market/orders');
      break;
    case 'SAFETY_VIDEO':
      go('/safety');
      break;
    case 'PAYMENT':
      go('/profile');
      break;
    case 'AD_REQUEST':
      go('/opportunities');
      break;
    case 'TARGETED_ALERT':
    default:
      go('/notifications');
      break;
  }
}
