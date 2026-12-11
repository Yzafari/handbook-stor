import { useCallback, useEffect, useState } from 'react';

const API_BASE_URL = import.meta.env?.VITE_API_URL ?? '';

export default function Tickets() {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);

  const loadTickets = useCallback(async (signal) => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`${API_BASE_URL}/admin/support-tickets`, {
        credentials: 'include',
        signal,
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload?.success) {
        throw new Error(payload?.message || 'Failed to load tickets');
      }

      setTickets(Array.isArray(payload.data) ? payload.data : []);
    } catch (err) {
      if (err.name === 'AbortError') return;
      setError(err.message);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    loadTickets(controller.signal);
    return () => controller.abort();
  }, [loadTickets]);

  function handleOpenModal(ticket) {
    setSelectedTicket(ticket);
    setReplyText('');
    setIsModalOpen(true);
  }

  function handleCloseModal() {
    setIsModalOpen(false);
    setSelectedTicket(null);
    setReplyText('');
  }

  async function handleReplySubmit(event) {
    event.preventDefault();
    if (!selectedTicket) return;

    const message = replyText.trim();
    if (!message) return;

    try {
      const response = await fetch(
        `${API_BASE_URL}/admin/support-tickets/${selectedTicket.id}/replies`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message }),
        }
      );
      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload?.success) {
        throw new Error(payload?.message || 'Failed to send reply');
      }

      setIsModalOpen(false);
      setSelectedTicket(null);
      setReplyText('');
      await loadTickets();
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading) return <p>Loading tickets…</p>;
  if (error) return <p role="alert">{error}</p>;

  return (
    <>
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900 shadow-lg shadow-black/40">
        <table className="min-w-full divide-y divide-slate-800 text-left text-sm text-slate-200">
          <thead className="bg-slate-950/60 text-xs uppercase tracking-wider text-slate-400">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">User</th>
              <th scope="col" className="px-4 py-3 font-semibold">Subject</th>
              <th scope="col" className="px-4 py-3 font-semibold">Status</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {tickets.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                  No tickets found.
                </td>
              </tr>
        ) : (
            tickets.map((ticket) => (
              <tr key={ticket.id} className="transition-colors hover:bg-slate-800/50">
                <td className="px-4 py-3 text-slate-200">
                  {ticket.user?.fullName ||
                    ticket.user?.name ||
                    ticket.user?.email ||
                    ticket.userId}
                </td>
                <td className="px-4 py-3 text-slate-300">{ticket.subject}</td>
                <td className="px-4 py-3">
                  <span className="inline-flex items-center rounded-full bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 ring-1 ring-inset ring-slate-700">
                    {ticket.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleOpenModal(ticket)}
                    className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
                  >
                    Reply
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl shadow-black/60">
            <form onSubmit={handleReplySubmit} className="space-y-4">
              <h2 className="text-lg font-semibold text-slate-100">
                Reply to ticket: {selectedTicket?.subject ?? selectedTicket?.id}
              </h2>
              <textarea
                value={replyText}
                onChange={(event) => setReplyText(event.target.value)}
                rows={5}
                placeholder="Write your reply…"
                className="w-full resize-y rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              />
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="rounded-lg border border-slate-700 bg-transparent px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
                >
                  Send reply
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
