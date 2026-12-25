import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import Services from '../Services.jsx';
import { ToastProvider } from '../../../context/ToastContext.jsx';
import {
  adminCreateService,
  adminCreateServiceCategory,
  adminDeleteService,
  adminDeleteServiceCategory,
  adminUpdateService,
  adminUpdateServiceCategory,
} from '../../../services/services.service.js';

const { mockState, initial } = vi.hoisted(() => {
  const initial = {
    categories: [
      { id: 'c1', key: 'government', label: 'خدمات دولت', sortOrder: 0, itemCount: 1 },
      { id: 'c2', key: 'tenders', label: 'مناقصات', sortOrder: 1, itemCount: 0 },
    ],
    items: [
      {
        id: 's1', kind: 'LINK', title: 'دولت هوشمند', description: null, url: 'https://my.gov.ir',
        endpoint: null, category: 'government', sortOrder: 0, isActive: true, docsUrl: null,
      },
    ],
  };
  return { mockState: structuredClone(initial), initial };
});

vi.mock('../../../services/services.service.js', () => ({
  adminListServices: vi.fn(async () => mockState.items.map((item) => ({ ...item }))),
  adminCreateService: vi.fn(async (input) => {
    const item = { id: `s${mockState.items.length + 1}`, ...input };
    mockState.items.push(item);
    return item;
  }),
  adminUpdateService: vi.fn(async (id, input) => {
    const item = mockState.items.find((row) => row.id === id);
    if (item) Object.assign(item, input);
    return item;
  }),
  adminToggleService: vi.fn(async () => {}),
  adminDeleteService: vi.fn(async (id) => {
    mockState.items = mockState.items.filter((row) => row.id !== id);
  }),
  adminListServiceCategories: vi.fn(async () => mockState.categories.map((cat) => ({ ...cat }))),
  adminCreateServiceCategory: vi.fn(async (input) => {
    const cat = {
      id: `c${mockState.categories.length + 1}`, key: `cat-${mockState.categories.length + 1}`,
      label: input.label, sortOrder: mockState.categories.length, itemCount: 0,
    };
    mockState.categories.push(cat);
    return cat;
  }),
  adminUpdateServiceCategory: vi.fn(async (id, input) => {
    const cat = mockState.categories.find((row) => row.id === id);
    if (cat) cat.label = input.label;
    return cat;
  }),
  adminDeleteServiceCategory: vi.fn(async (id) => {
    mockState.categories = mockState.categories.filter((cat) => cat.id !== id);
  }),
}));

function renderPage() {
  return render(
    <ToastProvider>
      <Services />
    </ToastProvider>,
  );
}

beforeEach(() => {
  mockState.categories = structuredClone(initial.categories);
  mockState.items = structuredClone(initial.items);
});

describe('admin Services tab management', () => {
  it('lists the tabs from the server and the links with their address', async () => {
    renderPage();
    expect(await screen.findByText('دولت هوشمند')).toBeInTheDocument();
    expect(screen.getByText('https://my.gov.ir')).toBeInTheDocument();
    const tabs = within(screen.getByRole('list'));
    expect(tabs.getByText('خدمات دولت')).toBeInTheDocument();
    expect(tabs.getByText('مناقصات')).toBeInTheDocument();
    expect(tabs.getByText('1 لینک')).toBeInTheDocument();
  });

  it('adds a new tab', async () => {
    renderPage();
    await screen.findByText('دولت هوشمند');

    fireEvent.change(screen.getByLabelText('نام تب جدید'), { target: { value: 'خدمات جدید' } });
    fireEvent.click(screen.getByRole('button', { name: 'افزودن تب' }));

    await waitFor(() => expect(adminCreateServiceCategory).toHaveBeenCalledWith({ label: 'خدمات جدید' }));
    expect(await screen.findByText('خدمات جدید', { selector: 'span' })).toBeInTheDocument();
  });

  it('renames a tab', async () => {
    renderPage();
    await screen.findByText('دولت هوشمند');

    fireEvent.click(screen.getByRole('button', { name: 'ویرایش تب مناقصات' }));
    fireEvent.change(screen.getByLabelText('نام جدید تب'), { target: { value: 'مزایدات' } });
    fireEvent.click(screen.getByRole('button', { name: 'ذخیره نام تب' }));

    await waitFor(() => expect(adminUpdateServiceCategory).toHaveBeenCalledWith('c2', { label: 'مزایدات' }));
    await waitFor(() => expect(within(screen.getByRole('list')).getByText('مزایدات')).toBeInTheDocument());
  });

  it('deletes an empty tab and blocks deleting a tab that still has links', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage();
    await screen.findByText('دولت هوشمند');

    expect(screen.getByRole('button', { name: 'حذف تب خدمات دولت' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'حذف تب مناقصات' }));

    await waitFor(() => expect(adminDeleteServiceCategory).toHaveBeenCalledWith('c2'));
    await waitFor(() => expect(within(screen.getByRole('list')).queryByText('مناقصات')).not.toBeInTheDocument());
  });
});

describe('admin Services link management', () => {
  it('adds a new link with title, address and tab', async () => {
    renderPage();
    await screen.findByText('دولت هوشمند');

    fireEvent.click(screen.getByRole('button', { name: /افزودن سرویس/ }));
    fireEvent.change(screen.getByLabelText('عنوان'), { target: { value: 'لینک جدید' } });
    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://new-link.ir' } });
    fireEvent.click(screen.getByRole('button', { name: 'ذخیره' }));

    await waitFor(() =>
      expect(adminCreateService).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'لینک جدید', url: 'https://new-link.ir', category: 'government' }),
      ),
    );
    expect(await screen.findByText('https://new-link.ir')).toBeInTheDocument();
  });

  it('edits the link name and address', async () => {
    renderPage();
    await screen.findByText('دولت هوشمند');

    fireEvent.click(screen.getByRole('button', { name: 'ویرایش دولت هوشمند' }));
    fireEvent.change(screen.getByLabelText('عنوان'), { target: { value: 'دولت هوشمند ۲' } });
    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://new.gov.ir' } });
    fireEvent.click(screen.getByRole('button', { name: 'ذخیره' }));

    await waitFor(() =>
      expect(adminUpdateService).toHaveBeenCalledWith(
        's1',
        expect.objectContaining({ title: 'دولت هوشمند ۲', url: 'https://new.gov.ir' }),
      ),
    );
    expect(await screen.findByText('دولت هوشمند ۲')).toBeInTheDocument();
    expect(screen.getByText('https://new.gov.ir')).toBeInTheDocument();
  });

  it('deletes a link after confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage();
    await screen.findByText('دولت هوشمند');

    fireEvent.click(screen.getByRole('button', { name: 'حذف دولت هوشمند' }));

    await waitFor(() => expect(adminDeleteService).toHaveBeenCalledWith('s1'));
    await waitFor(() => expect(screen.queryByText('دولت هوشمند')).not.toBeInTheDocument());
  });
});
