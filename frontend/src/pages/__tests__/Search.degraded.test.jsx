import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

import Search from '../Search.jsx';
import { ToastProvider } from '../../context/ToastContext.jsx';
import { SEARCH_UNAVAILABLE_MESSAGE } from '../../utils/search-status.js';

vi.mock('../../services/standards.service.js', () => ({
  searchDocuments: vi.fn(async () => ({
    items: [],
    meta: { searchEnabled: false, nextCursor: null, hasMore: false },
  })),
  getDocumentOpenLink: vi.fn(),
}));

describe('Search degraded response', () => {
  it('shows the clear unavailable message when searchEnabled is false', async () => {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/search?q=کابل']}>
          <Routes>
            <Route path="/search" element={<Search />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    expect(await screen.findByText(SEARCH_UNAVAILABLE_MESSAGE)).toBeInTheDocument();
  });
});
