import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';

process.env.ZARINPAL_MERCHANT_ID = 'unit-test-merchant-id';
process.env.ZARINPAL_SANDBOX = 'true';

const { verifyPayment } = await import('../src/services/zarinpal.service.js');
const { isDefinitiveVerifyFailure } = await import('../src/services/payment-errors.js');

const AUTHORITY = 'S'.padEnd(36, '0');
const originalPost = axios.post;
let lastConfig;

// زرین‌پال خطا را به‌صورت شیء برمی‌گرداند (HTTP 401)، نه آرایه؛ این بدنهٔ واقعی sandbox است.
const objectErrorBody = (code, message = 'Session is not valid, session is not active paid try.') => ({
  status: 401,
  data: { data: {}, errors: { message, code, validations: [] } },
});

function stubPost(response) {
  axios.post = async (_url, _payload, config) => {
    lastConfig = config;
    return response;
  };
}

afterEach(() => {
  axios.post = originalPost;
  lastConfig = undefined;
});

test('object-shaped gateway errors are read with their code and message', async () => {
  stubPost(objectErrorBody(-51));

  await assert.rejects(
    () => verifyPayment({ amount: 1000, authority: AUTHORITY }),
    (error) => {
      assert.equal(error.code, 'PAYMENT_VERIFICATION_FAILED');
      assert.equal(error.status, 400);
      assert.equal(error.details.code, -51);
      assert.match(error.message, /session is not active paid try/i);
      return true;
    },
  );
});

test('only -50, -51 and -54 count as a definitive rejection', async () => {
  for (const code of [-50, -51, -54]) {
    stubPost(objectErrorBody(code));
    await assert.rejects(
      () => verifyPayment({ amount: 1000, authority: AUTHORITY }),
      (error) => {
        assert.equal(error.details.code, code);
        assert.equal(isDefinitiveVerifyFailure(error), true, `code ${code} must be definitive`);
        return true;
      },
    );
  }

  for (const code of [-9, -52, -53, -55]) {
    stubPost(objectErrorBody(code));
    await assert.rejects(
      () => verifyPayment({ amount: 1000, authority: AUTHORITY }),
      (error) => {
        assert.equal(error.code, 'PAYMENT_VERIFICATION_FAILED');
        assert.equal(error.details.code, code);
        assert.equal(isDefinitiveVerifyFailure(error), false, `code ${code} must not be definitive`);
        return true;
      },
    );
  }
});

test('the legacy array-shaped errors body is still parsed', async () => {
  stubPost({ status: 400, data: { data: {}, errors: [{ code: -54, message: 'Invalid authority.' }] } });

  await assert.rejects(
    () => verifyPayment({ amount: 1000, authority: AUTHORITY }),
    (error) => {
      assert.equal(error.details.code, -54);
      assert.equal(isDefinitiveVerifyFailure(error), true);
      return true;
    },
  );
});

test('4xx bodies are read but 5xx responses still count as transient', async () => {
  stubPost({ status: 200, data: { data: { code: 100, ref_id: 201, card_pan: null }, errors: [] } });
  assert.equal((await verifyPayment({ amount: 1000, authority: AUTHORITY })).refId, '201');

  assert.equal(lastConfig.validateStatus(400), true);
  assert.equal(lastConfig.validateStatus(401), true);
  assert.equal(lastConfig.validateStatus(499), true);
  assert.equal(lastConfig.validateStatus(500), false);
  assert.equal(lastConfig.validateStatus(502), false);
});

test('a network failure stays a transient gateway error, never a rejection', async () => {
  axios.post = async () => {
    const error = new Error('socket hang up');
    error.code = 'ECONNRESET';
    throw error;
  };

  await assert.rejects(
    () => verifyPayment({ amount: 1000, authority: AUTHORITY }),
    (error) => {
      assert.equal(error.code, 'PAYMENT_GATEWAY_ERROR');
      assert.equal(isDefinitiveVerifyFailure(error), false);
      return true;
    },
  );
});

test('successful verification returns the tracking id', async () => {
  stubPost({ status: 200, data: { data: { code: 100, ref_id: 201, card_pan: '502229******5995' }, errors: [] } });
  const result = await verifyPayment({ amount: 1000, authority: AUTHORITY });
  assert.equal(result.refId, '201');
  assert.equal(result.cardPan, '502229******5995');

  // 101 = the same authority was verified before and is still a success.
  stubPost({ status: 200, data: { data: { code: 101, ref_id: 201, card_pan: null }, errors: [] } });
  assert.equal((await verifyPayment({ amount: 1000, authority: AUTHORITY })).refId, '201');
});
