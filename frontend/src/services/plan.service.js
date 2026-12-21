import { api } from '../utils/api';
import { withDefaultPlans } from '../features/subscription/subscriptionPlans.js';

// گرفتن لیست پلن‌ها از بک‌اند؛ پلن‌های استاندارد یک‌ماهه، شش‌ماهه و یک‌ساله همیشه اضافه می‌شوند.
export const getPlans = async () => {
  try {
    const response = await api.get('/plans');
    const raw = response?.data?.data ?? response?.data;
    return withDefaultPlans(Array.isArray(raw) ? raw : []);
  } catch (error) {
    console.error('خطا در دریافت پلن‌ها:', error);
    throw error;
  }
};
