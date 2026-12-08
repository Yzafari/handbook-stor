import { useEffect, useState } from 'react';
import { useToast } from '../../hooks/useToast.js';
import { fetchAdminFinancialReports } from '../../services/market.service.js';

const persianNumberFormatter = new Intl.NumberFormat('fa-IR');

const formatNumber = (value) => persianNumberFormatter.format(Number(value) || 0);

const CARDS = [
  { key: 'totalSales', label: 'کل فروش' },
  { key: 'totalOrders', label: 'تعداد سفارشات' },
  { key: 'totalCommission', label: 'کمیسیون هندبوک' },
];

export default function MarketReports() {
  const toast = useToast();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    fetchAdminFinancialReports()
      .then((data) => {
        if (active) setStats(data ?? {});
      })
      .catch((err) => {
        if (active) toast.error(err?.message || 'خطا در دریافت گزارشهای مالی');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [toast]);

  return (
    <div dir="rtl" className="p-6">
      <h1 className="mb-6 text-2xl font-bold text-gray-800">گزارشهای مالی</h1>

      {loading ? (
        <div className="text-gray-500">در حال بارگذاری...</div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {CARDS.map((card) => (
            <div
              key={card.key}
              className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
            >
              <p className="text-sm text-gray-500">{card.label}</p>
              <p className="mt-2 text-2xl font-bold text-gray-900">
                {formatNumber(stats?.[card.key])}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
