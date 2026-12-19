import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Checkout from '../Checkout';
import * as planService from '../../services/plan.service';
import * as paymentService from '../../services/payment.service';

const mockToast = { error: vi.fn(), success: vi.fn(), info: vi.fn() };
vi.mock('../../hooks/useToast', () => ({ useToast: () => mockToast }));
vi.mock('../../services/plan.service', () => ({ getPlans: vi.fn() }));
vi.mock('../../services/payment.service', () => ({ requestPayment: vi.fn() }));

const plan = {
  id: 'plan-1',
  name: 'حرفه‌ای',
  description: 'پلن تست',
  priceToman: 250000,
  durationDays: 90,
  features: ['الف'],
};

const STORAGE_KEY = 'gh_idem_plan-1_250000';

function renderCheckout() {
  return render(
    <MemoryRouter initialEntries={['/checkout/plan-1']}>
      <Routes>
        <Route path="/checkout/:planId" element={<Checkout />} />
        <Route path="/pricing" element={<div>Pricing Page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function clickConfirm() {
  await act(async () => {
    fireEvent.click(screen.getByText('تأیید و پرداخت'));
  });
}

async function openModalAndSubmit() {
  await waitFor(() => expect(screen.getByText('حرفه‌ای')).toBeInTheDocument());
  fireEvent.click(screen.getByText('ادامه و پرداخت'));
  await waitFor(() => expect(screen.getByText('تأیید و پرداخت')).toBeInTheDocument());
  await clickConfirm();
}

describe('Checkout idempotency key lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    planService.getPlans.mockResolvedValue([plan]);
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it('keeps the key after a network error so a retry cannot double charge', async () => {
    paymentService.requestPayment.mockRejectedValue(
      Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }),
    );

    renderCheckout();
    await openModalAndSubmit();
    await waitFor(() => expect(paymentService.requestPayment).toHaveBeenCalledTimes(1));

    // The outcome is unknown (the gateway may have received it), so the button
    // must stay usable with the same key.
    await waitFor(() => expect(mockToast.error).toHaveBeenCalled());
    await clickConfirm();
    await waitFor(() => expect(paymentService.requestPayment).toHaveBeenCalledTimes(2));

    await waitFor(() => expect(screen.getByRole('button', { name: 'تأیید و پرداخت' })).toBeEnabled());

    const firstKey = paymentService.requestPayment.mock.calls[0][0].idempotencyKey;
    const secondKey = paymentService.requestPayment.mock.calls[1][0].idempotencyKey;

    expect(firstKey).toBeTruthy();
    expect(secondKey).toBe(firstKey);
    expect(sessionStorage.getItem(STORAGE_KEY)).toBe(firstKey);
  });

  it('keeps the key on a 5xx response as well', async () => {
    paymentService.requestPayment.mockRejectedValue({ response: { status: 502 } });

    renderCheckout();
    await openModalAndSubmit();
    await waitFor(() => expect(paymentService.requestPayment).toHaveBeenCalledTimes(1));
    await clickConfirm();
    await waitFor(() => expect(paymentService.requestPayment).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('button', { name: 'تأیید و پرداخت' })).toBeEnabled());

    expect(paymentService.requestPayment.mock.calls[1][0].idempotencyKey).toBe(
      paymentService.requestPayment.mock.calls[0][0].idempotencyKey,
    );
  });

  it('clears the key when the server rejects the request with 4xx', async () => {
    paymentService.requestPayment.mockRejectedValue({
      response: { status: 400, data: { error: { message: 'درخواست نامعتبر' } } },
    });
    const originalCrypto = globalThis.crypto;

    renderCheckout();
    await openModalAndSubmit();
    await waitFor(() => expect(paymentService.requestPayment).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull());

    await clickConfirm();
    await waitFor(() => expect(paymentService.requestPayment).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('button', { name: 'تأیید و پرداخت' })).toBeEnabled());

    expect(paymentService.requestPayment.mock.calls[1][0].idempotencyKey).not.toBe(
      paymentService.requestPayment.mock.calls[0][0].idempotencyKey,
    );
    expect(globalThis.crypto).toBe(originalCrypto);
  });

  it('still generates a key when crypto.randomUUID is unavailable (plain HTTP)', async () => {
    // Non-secure contexts expose neither randomUUID nor a working getRandomValues
    // wrapper; the old code threw here and killed the pay button.
    vi.stubGlobal('crypto', {});
    paymentService.requestPayment.mockResolvedValue({
      paymentId: 'pay-1',
      paymentUrl: 'https://gateway.example/pay/1',
    });

    const assignMock = vi.fn();
    const originalLocation = window.location;
    delete window.location;
    window.location = { assign: assignMock };

    try {
      renderCheckout();
      await openModalAndSubmit();
      await waitFor(() => expect(paymentService.requestPayment).toHaveBeenCalledTimes(1));

      const key = paymentService.requestPayment.mock.calls[0][0].idempotencyKey;
      expect(typeof key).toBe('string');
      expect(key.length).toBeGreaterThanOrEqual(8);
      await waitFor(() => expect(assignMock).toHaveBeenCalledWith('https://gateway.example/pay/1'));
      await waitFor(() => expect(screen.getByRole('button', { name: 'تأیید و پرداخت' })).toBeEnabled());
    } finally {
      window.location = originalLocation;
    }
  });
});
