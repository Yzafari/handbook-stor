import { useRef } from 'react';
import { Bold, Code, Italic, List, Paperclip, X } from 'lucide-react';

import {
  SENDER_ROLE_LABELS,
  TICKET_STATUS_LABELS,
  applyEditorFormat,
  formatTicketDate,
  normalizeTicketStatus,
} from '../../utils/ticket.js';

const TOOLBAR = [
  { id: 'bold', label: 'B', title: 'ضخیم', Icon: Bold },
  { id: 'italic', label: 'I', title: 'مورب', Icon: Italic },
  { id: 'code', label: '</>', title: 'کد', Icon: Code },
  { id: 'list', label: 'لیست', title: 'لیست', Icon: List },
];

export function StatusPill({ status }) {
  const normalized = normalizeTicketStatus(status);
  return (
    <span className={`ticket-status ticket-status--${normalized}`}>
      {TICKET_STATUS_LABELS[normalized] || normalized}
    </span>
  );
}

/** Conversation card body with date dividers, sender, time, text and attachment link. */
export function TicketConversation({ messages }) {
  if (!messages?.length) {
    return (
      <div className="rounded-xl border border-dashed p-6 text-center text-sm" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
        هنوز پیامی برای این تیکت ثبت نشده است
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {messages.map((message, index) => {
        const showDivider = index === 0 || message.dateDivider !== messages[index - 1]?.dateDivider;
        const isAdmin = message.senderRole !== 'user';
        return (
          <div key={message.id || index} className="space-y-2">
            {showDivider && (
              <div className="ticket-divider">
                <span>{message.dateDivider || formatTicketDate(message.createdAt)}</span>
              </div>
            )}
            <div className={`rounded-2xl p-3 ${isAdmin ? 'ticket-bubble-admin' : 'ticket-bubble-user'}`}>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-extrabold">
                  {message.senderName || SENDER_ROLE_LABELS[message.senderRole] || 'کاربر'}
                  <span className="ms-2 opacity-75">({SENDER_ROLE_LABELS[message.senderRole] || 'کاربر'})</span>
                </span>
                <span className="opacity-80">{formatTicketDate(message.createdAt, true)}</span>
              </div>
              <p className="ticket-quote text-sm leading-7">{message.text}</p>
              {message.attachmentUrl && (
                <a
                  href={message.attachmentUrl}
                  target="_blank"
                  rel="noreferrer"
                  download
                  className="ticket-link mt-2 inline-flex items-center gap-1 text-xs"
                >
                  <Paperclip className="size-3.5" />
                  دانلود فایل پیوست{message.attachmentName ? `: ${message.attachmentName}` : ''}
                </a>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Editor with B / I / </> / list toolbar and the "انتخاب فایل..." button. */
export function TicketEditor({ value, onChange, disabled, onPickFile, attachment, onRemoveAttachment, uploading, placeholder = 'پاسخ خود را بنویسید...' }) {
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);

  const applyFormat = (format) => {
    if (disabled) return;
    const el = textareaRef.current;
    const result = applyEditorFormat(value, el?.selectionStart, el?.selectionEnd, format);
    onChange(result.text);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(result.selectionStart, result.selectionEnd);
    });
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1 rounded-xl border p-1" style={{ borderColor: 'var(--border)', background: 'var(--surface-2)' }}>
        {TOOLBAR.map(({ id, label, title, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => applyFormat(id)}
            disabled={disabled}
            title={title}
            aria-label={title}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold disabled:opacity-50"
            style={{ color: 'var(--text)', background: 'var(--surface)', border: '1px solid var(--border)' }}
          >
            {label === 'B' || label === 'I' || label === '</>' ? label : (
              <>
                <Icon className="size-3.5" /> {label}
              </>
            )}
          </button>
        ))}
      </div>
      <textarea
        ref={textareaRef}
        rows={5}
        maxLength={5000}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        className="ticket-textarea"
        placeholder={placeholder}
        aria-label="متن پاسخ"
      />
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onPickFile(file);
            event.target.value = '';
          }}
        />
        <button
          type="button"
          className="ticket-btn-outline"
          disabled={disabled || uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          <Paperclip className="size-4" />
          {uploading ? 'در حال بارگذاری...' : 'انتخاب فایل...'}
        </button>
        {attachment?.url && (
          <span className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-xs font-bold" style={{ background: 'var(--surface-2)', color: 'var(--text)' }}>
            <Paperclip className="size-3.5" />
            {attachment.name || 'فایل پیوست'}
            <button type="button" onClick={onRemoveAttachment} aria-label="حذف فایل پیوست" disabled={disabled}>
              <X className="size-3.5" />
            </button>
          </span>
        )}
      </div>
    </div>
  );
}
