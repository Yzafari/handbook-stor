import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import SellerProducts from './SellerProducts.jsx';
import { ToastProvider } from '../context/ToastContext.jsx';
import * as sellerProductsService from '../services/market-seller-products.service.js';

vi.mock('../services/market-seller-products.service.js', () => ({
  fetchSellerProducts: vi.fn(),
  fetchSellerCategories: vi.fn(),
  createSellerProduct: vi.fn(),
  updateSellerProduct: vi.fn(),
  deleteSellerProduct: vi.fn(),
}));

function renderPage() {
  return render(
    <ToastProvider>
      <SellerProducts />
    </ToastProvider>,
  );
}

const existingProduct = {
  id: 'listing-1',
  productId: 'prod-1',
  code: 'SEL-1',
  name: 'کابل مسی',
  price: { amount: '150000', currency: 'IRR', verified: true },
  priceAmount: '150000',
  inventoryQuantity: 5,
  minOrderQuantity: 2,
  status: 'ACTIVE',
  availability: 'IN_STOCK',
  category: { id: 'cat-1', name: 'کابل' },
  categoryId: 'cat-1',
  images: [],
  isActive: true,
  deletedAt: null,
};

describe('SellerProducts page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sellerProductsService.fetchSellerProducts.mockResolvedValue({
      items: [existingProduct],
      meta: { page: 1, limit: 20, total: 1, hasMore: false },
    });
    sellerProductsService.fetchSellerCategories.mockResolvedValue([{ id: 'cat-1', name: 'کابل' }]);
    sellerProductsService.createSellerProduct.mockResolvedValue({ id: 'listing-2' });
  });

  it('renders the products table', async () => {
    renderPage();
    expect(await screen.findByText('کابل مسی')).toBeInTheDocument();
    expect(screen.getByText('فعال')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'نام' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'قیمت' })).toBeInTheDocument();
  });

  it('opens the create form and calls the create service', async () => {
    renderPage();
    await screen.findByText('کابل مسی');

    fireEvent.click(screen.getByRole('button', { name: /افزودن محصول/ }));
    expect(await screen.findByLabelText('نام محصول')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('نام محصول'), { target: { value: 'ترانس تست' } });
    fireEvent.change(screen.getByLabelText('قیمت (تومان)'), { target: { value: '250000' } });
    await waitFor(() => {
      expect(screen.getByLabelText('دسته‌بندی').value).toBe('cat-1');
    });
    fireEvent.change(screen.getByLabelText('موجودی'), { target: { value: '7' } });

    fireEvent.click(screen.getByRole('button', { name: 'ایجاد محصول' }));

    await waitFor(() => {
      expect(sellerProductsService.createSellerProduct).toHaveBeenCalledTimes(1);
    });
    expect(sellerProductsService.createSellerProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'ترانس تست',
        price: 250000,
        categoryId: 'cat-1',
        availability: 'IN_STOCK',
        inventoryQuantity: 7,
        minOrderQuantity: 1,
      }),
    );
  });

  it('asks for confirmation and calls the soft-delete service', async () => {
    renderPage();
    await screen.findByText('کابل مسی');

    fireEvent.click(screen.getByRole('button', { name: /حذف/ }));
    expect(await screen.findByRole('heading', { name: 'حذف محصول' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'حذف محصول' }));

    await waitFor(() => {
      expect(sellerProductsService.deleteSellerProduct).toHaveBeenCalledWith('listing-1');
    });
  });
});
