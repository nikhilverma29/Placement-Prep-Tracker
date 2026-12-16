import React, { useEffect, useRef, useState } from 'react';
import { Lock, X } from 'lucide-react';

export default function PinModal({ member, onClose, onVerify }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    setPin('');
    setError('');
    setTimeout(() => inputRef.current?.focus(), 20);
  }, [member?.id]);

  if (!member) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin)) {
      setError('Enter the 4-digit numeric PIN');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onVerify(member.id, pin);
      onClose();
    } catch (err) {
      setError(err.message || 'Incorrect PIN');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="soft-panel w-full max-w-sm rounded-3xl p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-full text-white"
              style={{ backgroundColor: member.avatarColor }}
            >
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold tracking-tight">Unlock {member.name}</h3>
              <p className="text-[0.8125rem] text-[var(--text-secondary)]">
                Enter your 4-digit PIN to edit on this device
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-soft)]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <input
              ref={inputRef}
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pin}
              onChange={(e) => {
                setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                setError('');
              }}
              placeholder="••••"
              className="clean-input font-mono-num w-full rounded-2xl px-4 py-3 text-center text-2xl tracking-[0.55em]"
            />
            {error && <p className="mt-2 text-[0.8125rem] font-medium text-rose-500">{error}</p>}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-4 py-2 text-[0.8125rem] font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--bg-soft)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || pin.length !== 4}
              className="rounded-full bg-[var(--text-primary)] px-5 py-2 text-[0.8125rem] font-semibold text-[var(--bg-app)] transition hover:opacity-90"
            >
              {submitting ? 'Checking...' : 'Unlock'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
