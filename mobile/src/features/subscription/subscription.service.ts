import { randomUUID } from 'expo-crypto';
import { api } from '../../core/network/api';
import {
  extractSubscription,
  normalizePlans,
  withDefaultPlans,
  type MySubscription,
  type SubscriptionPlan,
} from './subscriptionPlans';

export type PaymentRequestResult = {
  paymentUrl?: string;
  authority?: string;
  payment?: unknown;
};

/** Active plans from `GET /plans`, ordered from the shortest to the longest. */
export async function fetchSubscriptionPlans(): Promise<SubscriptionPlan[]> {
  const response = await api.get('/plans');
  return withDefaultPlans(normalizePlans(response.data?.data ?? response.data));
}

/** The signed-in user's active subscription, or null when none is active. */
export async function fetchMySubscription(): Promise<MySubscription | null> {
  const response = await api.get('/subscriptions/me');
  return extractSubscription(response.data);
}

/**
 * Creates a payment request through the same endpoint as the web checkout.
 * `amountToman` is the full plan price; the backend rejects less than that.
 */
export async function requestSubscriptionPayment(input: {
  planId: string;
  amountToman: number;
  idempotencyKey: string;
}): Promise<PaymentRequestResult> {
  const response = await api.post('/payment/request', input);
  return response.data?.data ?? response.data ?? {};
}

/** UUID accepted by the backend as `idempotencyKey` (8-128 characters). */
export function createPaymentIdempotencyKey(): string {
  return randomUUID();
}
