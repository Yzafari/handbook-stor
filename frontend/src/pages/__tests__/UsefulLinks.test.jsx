import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import UsefulLinks from '../UsefulLinks.jsx';
import { trackServiceUse } from '../../services/services.service.js';

const CATEGORIES = [
  { key: 'government', label: 'خدمات دولت، هویت و حقوقی' },
  { key: 'tenders', label: 'مناقصات و معاملات' },
  { key: 'postal', label: 'خدمات پستی' },
];

const SERVICES = [
  { id: 's1', title: 'دولت هوشمند', category: 'government', url: 'https://my.gov.ir', endpoint: null, isActive: true },
  { id: 's2', title: 'سامانه تدارکات', category: 'tenders', url: 'https://setadiran.ir', endpoint: null, isActive: true },
  { id: 's3', title: 'پست من', category: 'postal', url: null, endpoint: 'https://my.post.ir', isActive: true },
  { id: 's4', title: 'سرویس غیرفعال', category: 'government', url: 'https://example.com', endpoint: null, isActive: false },
];

vi.mock('../../services/services.service.js', () => ({
  listUsefulServices: vi.fn(async () => SERVICES),
  listServiceCategories: vi.fn(async () => CATEGORIES),
  trackServiceUse: vi.fn(async () => {}),
}));

function renderPage(props = {}) {
  return render(<UsefulLinks {...props} />);
}

describe('UsefulLinks RTL', () => {
  it('selects the first category on the first render with data and never shows an empty state', async () => {
    const { container } = renderPage();

    expect(await screen.findByText('دولت هوشمند')).toBeInTheDocument();
    expect(container.firstChild).toHaveAttribute('dir', 'rtl');

    const firstTab = screen.getByRole('button', { name: CATEGORIES[0].label });
    expect(firstTab).toHaveAttribute('aria-pressed', 'true');
    expect(firstTab.className).toContain('bg-[#10b981]');
    expect(screen.getByRole('button', { name: CATEGORIES[1].label })).toHaveAttribute('aria-pressed', 'false');

    // The first category's services show right away, including the disabled one.
    expect(screen.getByText('سرویس غیرفعال')).toBeInTheDocument();
    expect(screen.queryByText('سامانه تدارکات')).not.toBeInTheDocument();
    expect(screen.queryByText('لینکی با این عبارت پیدا نشد.')).not.toBeInTheDocument();
    expect(screen.queryByText('سرویسی در این دسته‌بندی ثبت نشده است.')).not.toBeInTheDocument();
    expect(screen.queryByText('هنوز لینکی روی سرور ثبت نشده است.')).not.toBeInTheDocument();
  });

  it('does not show the removed sections and keeps the tab strip scrollable in one line', async () => {
    renderPage();
    await screen.findByText('دولت هوشمند');

    for (const removed of ['همه دسته‌ها', 'سرویس‌های پرکاربرد', 'علاقه‌مندی‌ها', 'بروزرسانی']) {
      expect(screen.queryByText(removed)).not.toBeInTheDocument();
    }

    const strip = screen.getByRole('button', { name: CATEGORIES[0].label }).parentElement;
    expect(strip.className).toContain('overflow-x-auto');
    expect(strip.className).toContain('flex-nowrap');
    expect(strip.className).toContain('[scrollbar-width:none]');

    const tab = screen.getByRole('button', { name: CATEGORIES[0].label });
    expect(tab.className).toContain('flex-none');
    expect(tab.className).toContain('whitespace-nowrap');
    expect(tab.className).toContain('font-extrabold');
  });

  it('switches category on tab press, clears the search, and searches all categories', async () => {
    renderPage();
    await screen.findByText('دولت هوشمند');

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'پست' } });
    expect(await screen.findByText('پست من')).toBeInTheDocument();
    expect(screen.queryByText('دولت هوشمند')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: CATEGORIES[1].label }));
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(await screen.findByText('سامانه تدارکات')).toBeInTheDocument();
    expect(screen.queryByText('پست من')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: CATEGORIES[1].label })).toHaveAttribute('aria-pressed', 'true');
  });

  it('opens the real link, tracks the use, and shows the active badge and run button', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    renderPage();
    await screen.findByText('دولت هوشمند');

    expect(screen.getAllByText('فعال').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'اجرای دولت هوشمند' }));
    expect(openSpy).toHaveBeenCalledWith('https://my.gov.ir', '_blank', 'noopener,noreferrer');
    expect(trackServiceUse).toHaveBeenCalledWith('s1');

    const disabled = screen.getByRole('button', { name: 'اجرای سرویس غیرفعال' });
    expect(disabled).toBeDisabled();
  });

  it('shows the shared empty message when a category has no services', async () => {
    renderPage();
    await screen.findByText('دولت هوشمند');

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ناموجود' } });
    expect(await screen.findByText('لینکی با این عبارت پیدا نشد.')).toBeInTheDocument();
  });
});

describe('UsefulLinks LTR', () => {
  it('renders left to right with the first tab still active and logical spacing classes', async () => {
    const { container } = renderPage({ dir: 'ltr' });

    expect(await screen.findByText('دولت هوشمند')).toBeInTheDocument();
    expect(container.firstChild).toHaveAttribute('dir', 'ltr');

    const strip = screen.getByRole('button', { name: CATEGORIES[0].label }).parentElement;
    const tabs = Array.from(strip.querySelectorAll('button'));
    expect(tabs[0]).toHaveTextContent(CATEGORIES[0].label);
    expect(tabs[0]).toHaveAttribute('aria-pressed', 'true');
    expect(tabs[1]).toHaveAttribute('aria-pressed', 'false');

    const icon = container.querySelector('svg');
    expect(icon.getAttribute('class')).toContain('end-3.5');
    expect(screen.getByRole('searchbox').className).toContain('pe-11');
    expect(strip.className).toContain('overflow-x-auto');
    expect(strip.className).toContain('flex-nowrap');
  });

  it('keeps search, tab switch and card actions working in LTR', async () => {
    renderPage({ dir: 'ltr' });
    await screen.findByText('دولت هوشمند');

    expect(screen.queryByText('سامانه تدارکات')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: CATEGORIES[1].label }));
    expect(await screen.findByText('سامانه تدارکات')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'پست' } });
    expect(await screen.findByText('پست من')).toBeInTheDocument();
  });
});
