import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok } from '../../utils/response.util.js';
import logger from '../../utils/logger.util.js';
import { searchDocuments } from './search.service.js';

function isSearchUnavailable(error) {
  const status = error?.status ?? error?.statusCode;
  return status === 503 && String(error?.code || '').startsWith('SEARCH_');
}

export const search = asyncHandler(async (req, res) => {
  try {
    const result = await searchDocuments({ q: req.query.q, cursor: req.query.cursor, limit: Number(req.query.limit || 20), user: req.user, type: req.query.type, language: req.query.language, from: req.query.from, to: req.query.to });
    return ok(res, result.items, undefined, { nextCursor: result.nextCursor, hasMore: result.hasMore, searchEnabled: true });
  } catch (error) {
    if (!isSearchUnavailable(error)) throw error;
    // وقتی موتور جستجو در دسترس نیست، پاسخ 200 خالی می‌دهیم تا کلاینت خطای قرمز نشان ندهد،
    // اما خطا را برای مانیتورینگ ساختاریافته لاگ می‌کنیم و وضعیت degraded را در هدر اعلام می‌کنیم.
    logger.error('SEARCH_ENGINE_UNAVAILABLE', {
      code: 'SEARCH_ENGINE_UNAVAILABLE',
      requestId: req.requestId ?? res.getHeader?.('X-Request-ID') ?? null,
      userId: req.user?.id ?? null,
      query: req.query?.q ?? null,
      error: error?.message ?? 'Search engine unavailable',
      engineCode: error?.code ?? null,
      status: error?.status ?? error?.statusCode ?? 503,
    });
    // TODO(observability): increment search_engine_errors_total when a metrics backend is available.
    res.setHeader('X-Search-Status', 'degraded');
    return ok(res, [], undefined, { nextCursor: null, hasMore: false, searchEnabled: false });
  }
});
