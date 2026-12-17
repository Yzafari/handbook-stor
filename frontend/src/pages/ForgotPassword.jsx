import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordSchema } from '../utils/schemas';
import { getErrorMessage } from '../utils/api';
import {
  getPasswordRecoveryStatus,
  requestPasswordReset,
} from '../services/auth.service';
import { PRODUCT_NAME } from '../constants/product.js';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';

export default function ForgotPassword() {
  const [status, setStatus] = useState({ loading: true, error: false, emailRecoveryEnabled: false });
  const [serverError, setServerError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(forgotPasswordSchema),
    mode: 'onChange',
  });

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await getPasswordRecoveryStatus();
        if (!active) return;
        setStatus({ loading: false, error: false, emailRecoveryEnabled: Boolean(data?.emailRecoveryEnabled) });
      } catch {
        if (!active) return;
        setStatus({ loading: false, error: true, emailRecoveryEnabled: false });
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const onSubmit = async (values) => {
    setServerError('');
    try {
      const result = await requestPasswordReset(values.identifier.trim());
      // The server always gives the same answer, so it never reveals whether
      // the account or the phone number exists.
      setSuccessMessage(
        result?.message ||
          'اگر حسابی با این مشخصات وجود داشته باشد و ایمیل معتبری داشته باشد، لینک بازیابی ارسال می‌شود.',
      );
    } catch (error) {
      setServerError(getErrorMessage(error, 'ارسال درخواست بازیابی انجام نشد.'));
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-12" dir="rtl">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl ring-1 ring-gray-100">
        <Link to="/" className="text-xl font-bold text-brand-600">
          {PRODUCT_NAME}
        </Link>
        <h1 className="mt-4 text-2xl font-bold text-gray-900">بازیابی رمز عبور</h1>

        {status.loading ? (
          <p className="mt-4 text-sm text-gray-500">در حال بررسی وضعیت بازیابی رمز عبور...</p>
        ) : status.error ? (
          <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            وضعیت بازیابی رمز عبور در دسترس نیست. لطفاً بعداً دوباره تلاش کنید.
          </div>
        ) : !status.emailRecoveryEnabled ? (
          <div role="status" className="mt-4 space-y-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-800">
            <p>
              بازیابی رمز عبور با ایمیل در این سرور پیکربندی نشده است. بنابراین امکان ارسال لینک بازیابی
              خودکار وجود ندارد.
            </p>
            <p>
              برای ساخت حساب‌های بدون ایمیل (حساب‌های موبایلی)، مدیر ارشد می‌تواند یک لینک یک‌بارمصرف
              بازیابی رمز صادر کند. لطفاً با پشتیبانی تماس بگیرید.
            </p>
          </div>
        ) : successMessage ? (
          <div role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-700">
            {successMessage}
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="mt-4 space-y-4" noValidate>
            <p className="text-sm leading-6 text-gray-500">
              ایمیل یا شماره موبایل حساب خود را وارد کنید. اگر حساب ایمیل معتبر داشته باشد، یک لینک
              یک‌بارمصرف تا ۳۰ دقیقه ارسال می‌شود.
            </p>

            {serverError && (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {serverError}
              </div>
            )}

            <Input
              id="identifier"
              type="text"
              label="ایمیل یا شماره موبایل"
              placeholder="you@example.com یا 09xxxxxxxxx"
              autoComplete="username"
              error={errors.identifier?.message}
              {...register('identifier')}
            />

            <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
              ارسال لینک بازیابی
            </Button>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-gray-600">
          <Link to="/login" className="font-medium text-brand-600 hover:text-brand-700">
            بازگشت به ورود
          </Link>
        </p>
      </div>
    </div>
  );
}
