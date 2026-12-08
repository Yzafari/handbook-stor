import axios from 'axios';
import { AppError } from '../../utils/response.util.js';
import prisma from '../../config/database.js';

const GATEWAY_TIMEOUT_MS = 15000;

function getGatewayConfig() {
  const sandbox = (process.env.ZARINPAL_SANDBOX ?? 'true') !== 'false';

  return {
    merchantId: process.env.ZARINPAL_MERCHANT_ID,
    apiBase: sandbox
      ? 'https://sandbox.zarinpal.com/pg/v4/payment'
      : 'https://api.zarinpal.com/pg/v4/payment',
    startPayBase: sandbox
      ? 'https://sandbox.zarinpal.com/pg/StartPay'
      : 'https://www.zarinpal.com/pg/StartPay',
  };
}

export async function requestZarinpalPayment(orderId, amount, description, callbackUrl) {
  const { merchantId, apiBase, startPayBase } = getGatewayConfig();

  let response;
  try {
    response = await axios.post(
      `${apiBase}/request.json`,
      {
        merchant_id: merchantId,
        amount,
        callback_url: callbackUrl,
        description,
      },
      {
        headers: { accept: 'application/json' },
        timeout: GATEWAY_TIMEOUT_MS,
      },
    );
  } catch {
    throw new AppError(502, 'PAYMENT_GATEWAY_UNAVAILABLE', 'ارتباط با درگاه پرداخت برقرار نشد');
  }

  const body = response.data ?? {};
  const authority = body.data?.authority;

  if (body.data?.code !== 100 || !authority) {
    throw new AppError(
      502,
      'PAYMENT_REQUEST_FAILED',
      'ایجاد درخواست پرداخت ناموفق بود',
      { gatewayCode: body.errors?.code ?? body.data?.code ?? null },
    );
  }

  return `${startPayBase}/${authority}`;
}

export async function verifyZarinpalPayment(authority, amount) {
  const { merchantId, apiBase } = getGatewayConfig();

  let response;
  try {
    response = await axios.post(
      `${apiBase}/verify.json`,
      {
        merchant_id: merchantId,
        amount,
        authority,
      },
      {
        headers: { accept: 'application/json' },
        timeout: GATEWAY_TIMEOUT_MS,
      },
    );
  } catch {
    throw new AppError(502, 'PAYMENT_GATEWAY_UNAVAILABLE', 'ارتباط با درگاه پرداخت برقرار نشد');
  }

  const body = response.data ?? {};

  if (body.data?.code === 100) {
    return { success: true, refId: body.data.ref_id };
  }

  const gatewayCode = body.errors?.code;
  if (gatewayCode === -50 || gatewayCode === -51) {
    return { success: false, alreadyVerified: true };
  }

  throw new AppError(
    502,
    'PAYMENT_VERIFY_FAILED',
    'تأیید پرداخت ناموفق بود',
    { gatewayCode: gatewayCode ?? body.data?.code ?? null },
  );
}
