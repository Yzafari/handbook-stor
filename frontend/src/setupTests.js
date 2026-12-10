import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// jsdom logs "Not implemented: window.scrollTo" and returns undefined; several
// screens call it on mount (Checkout, PaymentResult), so stub it once here.
if (typeof window !== 'undefined') {
  window.scrollTo = vi.fn();
}