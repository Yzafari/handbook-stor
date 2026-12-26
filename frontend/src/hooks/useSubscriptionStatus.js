import { useContext } from 'react';
import { SubscriptionContext } from '../context/SubscriptionContext.jsx';

const FALLBACK = {
  statusData: null,
  status: null,
  planType: null,
  expiresAt: null,
  serverTime: null,
  daysRemaining: 0,
  isTrial: false,
  isExpired: false,
  isExpiring: false,
  isActive: false,
  showCountdown: false,
  countdownText: '',
  loading: false,
  refresh: async () => null,
};

export function useSubscriptionStatus() {
  return useContext(SubscriptionContext) ?? FALLBACK;
}

export default useSubscriptionStatus;
