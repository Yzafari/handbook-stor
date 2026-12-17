import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { resetPasswordSchema } from '../utils/schemas';
import { getErrorMessage } from '../utils/api';
import { resetPassword } from '../services/auth.service';
import { PRODUCT_NAME } from '../constants/product.js';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = useMemo(() => searchParams.get('token') || '', [searchParams]);
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(resetPasswordSchema),
    mode: 'onChange',
  });

  const onSubmit = async (values) => {
    setServerError('');
    try {
      await resetPassword(token, values.newPassword);
      navigate('/login', {
        replace: true,
        state: {
          toast: {
            type: 'success',
            message: 'رمز عبور تغییر کرد. دوباره وارد شوید.',
          },
        },
      });
    } catch (error) {
      setServerError(getErrorMessage(error, 'تغییر رمز عبور انجام نشد.'));
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-12" dir="rtl">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl ring-1 ring-gray-100">
        <Link to="/" className="text-xl font-bold text-brand-600">
          {PRODUCT_NAME}
        </Link>
        <h1 className="mt-4 text-2xl font-bold text-gray-900">تعیین رمز عبور جدید</h1>

        {!token ? (
          <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700">
            لینک بازیابی نامعتبر است. لطفاً لینک کامل را از ایمیل یا پیام پشتیبانی باز کنید.
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="mt-4 space-y-4" noValidate>
            <p className="text-sm leading-6 text-gray-500">
              رمز عبور جدید باید حداقل ۸ کاراکتر باشد و شامل حرف بزرگ، حرف کوچک انگلیسی و عدد باشد. پس از
              تغییر رمز، تمام نشست‌های قبلی بسته می‌شوند.
            </p>

            {serverError && (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {serverError}
              </div>
            )}

            <div className="relative">
              <Input
                id="newPassword"
                type={showPassword ? 'text' : 'password'}
                label="رمز عبور جدید"
                placeholder="••••••••"
                autoComplete="new-password"
                error={errors.newPassword?.message}
                {...register('newPassword')}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute left-3 top-9 text-xs font-medium text-brand-600 hover:text-brand-700"
                aria-label={showPassword ? 'پنهان کردن رمز عبور' : 'نمایش رمز عبور'}
              >
                {showPassword ? 'پنهان' : 'نمایش'}
              </button>
            </div>

            <Input
              id="confirmPassword"
              type={showPassword ? 'text' : 'password'}
              label="تکرار رمز عبور جدید"
              placeholder="••••••••"
              autoComplete="new-password"
              error={errors.confirmPassword?.message}
              {...register('confirmPassword')}
            />

            <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
              تغییر رمز عبور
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
