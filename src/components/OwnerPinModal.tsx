import React, { useState, useEffect, useRef } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck, User, X } from 'lucide-react';

interface OwnerPinModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticate: (
    username: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  title?: string;
  subtitle?: string;
}

const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 30_000;

export const OwnerPinModal: React.FC<OwnerPinModalProps> = ({
  open,
  onClose,
  onAuthenticate,
  title = 'Owner Sign In',
  subtitle = 'Enter owner username (admin or owner) and password (Owner PIN) to unlock full access.',
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState<number>(0);
  const [now, setNow] = useState(Date.now());
  const usernameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setUsername('');
      setPassword('');
      setShowPassword(false);
      setError('');
      setTimeout(() => usernameRef.current?.focus(), 60);
    }
  }, [open]);

  useEffect(() => {
    if (lockedUntil <= Date.now()) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [lockedUntil]);

  if (!open) return null;

  const remainingLockSec = Math.max(0, Math.ceil((lockedUntil - now) / 1000));
  const isLocked = remainingLockSec > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked || submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const result = await onAuthenticate(username, password);
      if (result.ok) {
        setFailedAttempts(0);
        onClose();
      } else {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        setPassword('');
        if (nextAttempts >= MAX_ATTEMPTS) {
          setLockedUntil(Date.now() + LOCKOUT_MS);
          setFailedAttempts(0);
          setError('Too many failed attempts. Please wait 30 seconds before trying again.');
        } else {
          setError(result.error || 'Invalid username or password.');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="owner-pin-title"
    >
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-start justify-between px-6 pt-5 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h2 id="owner-pin-title" className="text-base font-semibold text-slate-900 leading-tight">
                {title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 pb-6 space-y-3.5">
          <p className="text-xs text-slate-600 leading-relaxed">{subtitle}</p>

          <div>
            <label htmlFor="owner-username-input" className="block text-xs font-medium text-slate-700 mb-1">
              Role ID / Username
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={usernameRef}
                id="owner-username-input"
                type="text"
                autoComplete="username"
                required
                disabled={isLocked}
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (error) setError('');
                }}
                placeholder="admin or owner"
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 disabled:bg-slate-50"
              />
            </div>
          </div>

          <div>
            <label htmlFor="owner-pin-input" className="block text-xs font-medium text-slate-700 mb-1">
              Password (Owner PIN)
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="owner-pin-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                disabled={isLocked}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Enter Owner PIN"
                className="w-full pl-9 pr-10 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 disabled:bg-slate-50"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="p-1.5 text-slate-400 hover:text-slate-600 absolute right-1.5 top-1/2 -translate-y-1/2 rounded"
              >
                {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-600 font-medium">
              {error}
              {isLocked ? ` (${remainingLockSec}s remaining)` : ''}
            </p>
          )}

          <div className="pt-1 flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLocked || submitting}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
            >
              <ShieldCheck className="w-4 h-4" />
              {isLocked ? `Wait ${remainingLockSec}s` : submitting ? 'Checking...' : 'Sign In'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
