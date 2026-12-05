import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getPlans } from '../services/plan.service';
import { requestPayment } from '../services/payment.service';
import { getErrorMessage } from '../utils/api';
import { formatToman, formatJalaliDate } from '../utils/format';
import Modal from '../components/common/Modal';
import Loader from '../components/common/Loader';
import { useToast } from '../hooks/useToast';

const IDEMPOTENCY_PREFIX = 'gh_idem_';
// "Try again" rejections: the key must survive them, otherwise a legitimate retry
// creates a second payment.
const RETRYABLE_STATUSES = new Set([408, 409, 429]);

function storageKey(planId, amountToman) {
  return `${IDEMPOTENCY_PREFIX}${planId}_${amountToman}`;
}

// sessionStorage throws in private mode or when it is disabled. The component
// keeps its own copy of the key, so failing here is never fatal.
function readStored(key) {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key, value) {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // Ignored on purpose: the in-memory copy already holds the value.
  }
}

function removeStored(key) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Ignored on purpose: nothing to clean up without storage.
  }
}

// `crypto.randomUUID` only exists in secure contexts, so on a plain-HTTP
// deployment it is either missing or throws. The old code called it again from
// the catch block, which meant the payment button died with the same exception.
function createIdempotencyKey() {
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;

  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    try {
      return cryptoObj.randomUUID();
    } catch {
      // Not a secure context - fall through to the manual generator.
    }
  }

  // `getRandomValues` works outside secure contexts, so prefer it over Math.random.
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    try {
      const bytes = cryptoObj.getRandomValues(new Uint8Array(16));
      bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
      bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 10
      const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    } catch {
      // Fall through to the last resort below.
    }
  }

  return `idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export default function Checkout() {
  const { planId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [plan, setPlan] = useState(null);
  const [amountToman, setAmountToman] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  // The in-memory copy keeps the key stable even when sessionStorage is blocked
  // (private mode / storage quota), which used to regenerate it on every click.
  const idempotencyRef = useRef({ planId: null, amount: null, key: null });

  useEffect(() => {
    window.scrollTo(0, 0);
    let mounted = true;
    setLoading(true);
    getPlans()
      .then((plans) => {
        if (!mounted) return;
        const found = (plans || []).find((p) => p.id === planId);
        if (!found) {
          setError('پلن مورد نظر یافت نشد.');
        } else {
          setPlan(found);
          setAmountToman(String(found.priceToman));
        }
      })
      .catch(() => {
        if (mounted) setError('خطا در بارگذاری اطلاعات پلن.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [planId]);

  const computeEndDate = () => {
    if (!plan) return null;
    const d = new Date();
    d.setDate(d.getDate() + plan.durationDays);
    return d;
  };

  const idempotencyKeyFor = (targetPlanId, amount) => {
    const cached = idempotencyRef.current;
    if (cached.key && cached.planId === targetPlanId && cached.amount === amount) {
      return cached.key;
    }

    const key = storageKey(targetPlanId, amount);
    const value = readStored(key) || createIdempotencyKey();
    idempotencyRef.current = { planId: targetPlanId, amount, key: value };
    writeStored(key, value);

    return value;
  };

  const forgetIdempotencyKey = (targetPlanId, amount) => {
    idempotencyRef.current = { planId: null, amount: null, key: null };
    removeStored(storageKey(targetPlanId, amount));
  };

  const handleConfirm = async () => {
    if (submittingRef.current || !plan) return;

    const selectedAmount = Number(amountToman);
    const minimumAmount = Number(plan.priceToman);

    if (!Number.isSafeInteger(selectedAmount) || selectedAmount <= 0) {
      toast.error('لطفاً مبلغ معتبر وارد کنید.');
      return;
    }

    if (selectedAmount < minimumAmount) {
      toast.error(`حداقل مبلغ پرداخت ${formatToman(minimumAmount)} است.`);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);

    try {
      const idempotencyKey = idempotencyKeyFor(plan.id, selectedAmount);

      const result = await requestPayment({
        planId: plan.id,
        amountToman: selectedAmount,
        idempotencyKey,
      });

      if (result?.paymentUrl) {
        // The request definitely succeeded, so the key has done its job.
        forgetIdempotencyKey(plan.id, selectedAmount);
        window.location.assign(result.paymentUrl);
        return;
      }

      toast.error('خطا در ایجاد درخواست پرداخت.');
    } catch (err) {
      // A 4xx rejection proves the gateway never accepted the request, so the key
      // is spent. Network errors, 5xx and the retryable 4xx codes leave the
      // outcome unknown: keeping the key is what prevents a double charge.
      const status = err?.response?.status;
      const rejected = status >= 400 && status < 500 && !RETRYABLE_STATUSES.has(status);

      if (rejected) {
        forgetIdempotencyKey(plan.id, selectedAmount);
      }

      toast.error(getErrorMessage(err, 'خطا در ایجاد درخواست پرداخت.'));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="page-loader">
        <Loader />
      </div>
    );
  }

  if (error) {
    return (
      <div className="container section">
        <div className="alert alert--error">{error}</div>
        <button className="btn btn--outline mt-4" onClick={() => navigate('/pricing')}>
          بازگشت به پلن‌ها
        </button>
      </div>
    );
  }

  const endDate = computeEndDate();

  return (
    <div className="container section">
      <h1 className="section__title">تأیید سفارش</h1>
      <div className="checkout-summary">
        <h2>{plan.name}</h2>
        {plan.description && <p className="checkout-summary__desc">{plan.description}</p>}
        <dl className="checkout-summary__list">
          <div>
            <dt>حداقل مبلغ پلن</dt>
            <dd>{formatToman(plan.priceToman)}</dd>
          </div>
          <div>
            <dt>مبلغ پرداختی شما (تومان)</dt>
            <dd>
              <input
                type="number"
                min={plan.priceToman}
                step="1"
                value={amountToman}
                onChange={(event) => setAmountToman(event.target.value)}
                disabled={submitting}
                aria-label="مبلغ پرداختی به تومان"
              />
            </dd>
          </div>
          <div>
            <dt>مدت اشتراک</dt>
            <dd>{plan.durationDays} روز</dd>
          </div>
          {endDate && (
            <div>
              <dt>تاریخ پایان تقریبی</dt>
              <dd>{formatJalaliDate(endDate)}</dd>
            </div>
          )}
        </dl>
        <p className="checkout-summary__desc">
          اگر به نظرت این برنامه از مبلغ تعیین شده بیشتر ارزش داره با پرداخت بیشتر ما رو در بهبود برنامه یاری کنید
        </p>
        <button
          className="btn btn--primary btn--lg btn--block"
          onClick={() => setShowModal(true)}
          disabled={submitting}
        >
          ادامه و پرداخت
        </button>
      </div>

      <Modal open={showModal} onClose={() => !submitting && setShowModal(false)} title="تأیید پرداخت">
        <p>
          آیا مبلغ <strong>{formatToman(Number(amountToman))}</strong> برای پلن{' '}
          <strong>{plan.name}</strong> را تأیید می‌کنید؟
        </p>
        <div className="modal__actions">
          <button className="btn btn--outline" onClick={() => setShowModal(false)} disabled={submitting}>
            انصراف
          </button>
          <button className="btn btn--primary" onClick={handleConfirm} disabled={submitting}>
            {submitting ? 'در حال انتقال...' : 'تأیید و پرداخت'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
