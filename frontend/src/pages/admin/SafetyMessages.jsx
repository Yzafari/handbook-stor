import { useCallback, useEffect, useRef, useState } from 'react';
import { api, unwrap } from '../../utils/api.js';

// baseURL already ends in /api, so this resolves to /api/v1/safety-messages.
const ENDPOINT = '/v1/safety-messages';

const STATUS_STYLES = {
  PENDING: 'border-amber-800/60 bg-amber-950/40 text-amber-300',
  APPROVED: 'border-emerald-800/60 bg-emerald-950/40 text-emerald-300',
  REJECTED: 'border-red-800/60 bg-red-950/40 text-red-300',
};

function StatusBadge({ status }) {
  const label = (status || 'PENDING').toUpperCase();
  const tone = STATUS_STYLES[label] || 'border-slate-700 bg-slate-800/60 text-slate-300';
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide ${tone}`}
    >
      {label}
    </span>
  );
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('fa-IR');
}

export default function SafetyMessages() {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [pendingId, setPendingId] = useState(null);
  const mountedRef = useRef(true);
  const loadedRef = useRef(false);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const data = await unwrap(api.get(ENDPOINT));
      if (!mountedRef.current) return;
      setMessages(Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : []);
      loadedRef.current = true;
    } catch (err) {
      if (!mountedRef.current) return;
      if (!loadedRef.current) setMessages([]);
      setError(err);
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    load();
    return () => {
      mountedRef.current = false;
    };
  }, [load]);

  async function review(id, action) {
    if (!id || pendingId) return;
    setPendingId(id);
    setActionError(null);
    try {
      await unwrap(api.patch(`${ENDPOINT}/${encodeURIComponent(id)}/${action}`));
      await load({ silent: true });
    } catch (err) {
      if (mountedRef.current) setActionError(err);
    } finally {
      if (mountedRef.current) setPendingId(null);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 p-6 text-slate-200">
        <div className="mx-auto max-w-5xl rounded-xl border border-slate-800 bg-slate-900/60 p-10 text-center text-sm text-slate-400">
          Loading safety messages…
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-slate-950 p-6 text-slate-200">
        <div
          role="alert"
          className="mx-auto max-w-5xl rounded-xl border border-red-800/60 bg-red-950/40 p-5 text-sm text-red-300"
        >
          Failed to load safety messages.
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 p-6 text-slate-200">
      <div className="mx-auto max-w-5xl">
        <header className="mb-6">
          <h1 className="text-xl font-semibold text-slate-50">Safety Messages</h1>
          <p className="mt-1 text-sm text-slate-400">
            {messages.length} message{messages.length === 1 ? '' : 's'} loaded.
          </p>
        </header>

        {actionError ? (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-800/60 bg-red-950/40 p-4 text-sm text-red-300"
          >
            Failed to update that message. Please try again.
          </div>
        ) : null}

        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60 shadow-lg shadow-black/20">
          {messages.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">No safety messages yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60">
                    <th
                      scope="col"
                      className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-slate-400"
                    >
                      Text
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-slate-400"
                    >
                      Status
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-slate-400"
                    >
                      Created At
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-slate-400"
                    >
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {messages.map((message) => (
                    <tr
                      key={message.id}
                      className="border-b border-slate-800/60 last:border-b-0 hover:bg-slate-800/40"
                    >
                      <td className="max-w-md px-4 py-3 align-top">
                        <p className="whitespace-pre-wrap break-words leading-6 text-slate-200">
                          {message.text || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <StatusBadge status={message.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-top text-slate-400">
                        {formatDate(message.createdAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-top">
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => review(message.id, 'approve')}
                            disabled={pendingId === message.id}
                            className="rounded-lg border border-emerald-800 bg-emerald-950/60 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-900/70 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => review(message.id, 'reject')}
                            disabled={pendingId === message.id}
                            className="rounded-lg border border-red-800 bg-red-950/60 px-3 py-1.5 text-xs font-semibold text-red-300 transition-colors hover:bg-red-900/70 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Reject
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
