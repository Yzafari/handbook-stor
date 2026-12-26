import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Home from './Home.jsx';

const mockUseAuth = vi.fn();
const mockUseSubscriptionStatus = vi.fn();

vi.mock('../hooks/useAuth', () => ({ useAuth: () => mockUseAuth() }));
vi.mock('../hooks/useSubscriptionStatus.js', () => ({
  useSubscriptionStatus: () => mockUseSubscriptionStatus(),
}));
vi.mock('../hooks/useNotificationsEnabled.js', () => ({
  useNotificationsEnabled: () => [true],
}));
vi.mock('../features/opportunities/OpportunitiesSection.jsx', () => ({
  OpportunitiesSection: () => null,
}));

function status(overrides = {}) {
  return {
    status: 'trial',
    planType: 'trial',
    daysRemaining: 7,
    isTrial: true,
    isExpired: false,
    isExpiring: false,
    isActive: false,
    showCountdown: true,
    countdownText: '۷ روز مانده به پایان اشتراک',
    loading: false,
    refresh: async () => null,
    ...overrides,
  };
}

function renderHome() {
  return render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  );
}

describe('Home subscription UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: { id: 'u-1', name: 'مریم رضایی', fullName: 'مریم رضایی', jobRole: 'کارشناس' },
      isAuthenticated: true,
    });
  });

  it('shows the trial badge next to the dynamic greeting name during trial', () => {
    mockUseSubscriptionStatus.mockReturnValue(status());
    renderHome();
    expect(screen.getByText(/سلام مریم رضایی/)).toBeInTheDocument();
    expect(screen.getByText('نسخه آزمایشی')).toBeInTheDocument();
    expect(screen.queryByText(/حسین/)).not.toBeInTheDocument();
    expect(screen.getByTestId('subscription-countdown')).toHaveTextContent('۷ روز مانده به پایان اشتراک');
  });

  it('does not show the trial badge or countdown for an active paid subscription', () => {
    mockUseSubscriptionStatus.mockReturnValue(status({
      status: 'active',
      planType: 'paid',
      daysRemaining: 25,
      isTrial: false,
      isActive: true,
      showCountdown: false,
      countdownText: '',
    }));
    renderHome();
    expect(screen.queryByText('نسخه آزمایشی')).not.toBeInTheDocument();
    expect(screen.queryByTestId('subscription-countdown')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /محاسبات فنی/ })).toHaveAttribute('href', '/tools');
  });

  it('renders the countdown text for every day from 10 down to 1', () => {
    const persian = '۰۱۲۳۴۵۶۷۸۹';
    for (let day = 10; day >= 1; day -= 1) {
      const label = `${String(day).replace(/\d/g, (d) => persian[Number(d)])} روز مانده به پایان اشتراک`;
      mockUseSubscriptionStatus.mockReturnValue(status({ daysRemaining: day, countdownText: label }));
      const { unmount } = renderHome();
      expect(screen.getByTestId('subscription-countdown')).toHaveTextContent(label);
      unmount();
    }
  });

  it('hides the countdown when more than 10 days remain', () => {
    mockUseSubscriptionStatus.mockReturnValue(status({
      status: 'active',
      planType: 'paid',
      daysRemaining: 15,
      isTrial: false,
      isActive: true,
      showCountdown: false,
      countdownText: '',
    }));
    renderHome();
    expect(screen.queryByTestId('subscription-countdown')).not.toBeInTheDocument();
  });

  it('shows the expired state, store button and locked module cards when expired', () => {
    mockUseSubscriptionStatus.mockReturnValue(status({
      status: 'expired',
      planType: 'expired',
      daysRemaining: 0,
      isTrial: false,
      isExpired: true,
      showCountdown: false,
      countdownText: '',
    }));
    renderHome();
    expect(screen.getAllByText('اشتراک منقضی شده است').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'رفتن به فروشگاه' })).toHaveAttribute('href', '/pricing');
    const toolsCard = screen.getByRole('link', { name: /محاسبات فنی/ });
    expect(toolsCard).toHaveAttribute('href', '/pricing');
    expect(toolsCard).toHaveAttribute('data-locked', 'true');
  });
});
