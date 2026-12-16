import api from '../utils/api.js';

// The backend history controller returns { success, data, pagination } directly.
export async function listCalculationHistory({ limit = 50, cursor } = {}) {
  const params = { limit };
  if (cursor) params.cursor = cursor;
  const response = await api.get('/v1/calculation-history', { params });
  const payload = response?.data ?? {};
  return {
    items: Array.isArray(payload.data) ? payload.data : [],
    pagination: payload.pagination ?? { hasMore: false, nextCursor: null },
  };
}

export async function saveCalculationHistory({ toolId, toolVersion, inputData, outputData, sources, clientId }) {
  const response = await api.post('/v1/calculation-history', {
    toolId,
    toolVersion,
    inputData,
    outputData,
    sources: sources ?? null,
    clientId,
  });
  return response?.data?.data;
}
