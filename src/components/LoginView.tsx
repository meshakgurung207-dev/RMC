import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, LogIn, User } from 'lucide-react';
import { ShopSettings } from '../types';

interface LoginViewProps {
  settings: ShopSettings;
  onLogin: (
    username: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 30_000;

export const LoginView: React.FC<LoginViewProps> = ({
  settings,
  onLogin,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState<number>(0);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (lockedUntil <= Date.now()) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [lockedUntil]);

  const remainingLockSec = Math.max(0, Math.ceil((lockedUntil - now) / 1000));
  const isLocked = remainingLockSec > 0;

  const shopInitials = (settings.shopName || 'EF')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked || submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const result = await onLogin(username, password);
      if (!result.ok) {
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
      } else {
        setFailedAttempts(0);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6f8] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-lg overflow-hidden">
        {/* Shop Cover Banner */}
        <div className="relative h-28 bg-gradient-to-r from-slate-800 via-slate-700 to-blue-900">
          {settings.coverPhoto && (
            <img
              src={settings.coverPhoto}
              alt="Shop cover"
              className="w-full h-full object-cover"
            />
          )}
        </div>

        {/* Shop Identity */}
        <div className="px-7 pb-7">
          <div className="flex flex-col items-center -mt-10 mb-5 text-center">
            <div className="w-20 h-20 rounded-2xl border-4 border-white bg-slate-900 shadow-md overflow-hidden flex items-center justify-center">
              {settings.profilePhoto ? (
                <img
                  src={settings.profilePhoto}
                  alt="Shop profile"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xl font-bold text-white tracking-tight">
                  {shopInitials || 'EF'}
                </span>
              )}
            </div>
            <h1 className="mt-3 text-xl font-bold tracking-tight text-slate-900">
              {settings.shopName || 'ElectroFix Pro'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Sign in with your Owner or Staff role account
            </p>
          </div>

          {/* Account Login Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Role ID / Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  required
                  disabled={isLocked}
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="admin, owner, or assigned Role ID"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 disabled:bg-slate-50"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  disabled={isLocked}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Enter password or Owner PIN"
                  className="w-full pl-9 pr-10 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 disabled:bg-slate-50"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="p-1.5 text-slate-400 hover:text-slate-600 absolute right-2 top-1/2 -translate-y-1/2 rounded"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <p role="alert" className="text-xs text-red-600 font-medium">
                {error}
                {isLocked ? ` (${remainingLockSec}s remaining)` : ''}
              </p>
            )}

            <button
              type="submit"
              disabled={isLocked || submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
            >
              <LogIn className="w-4 h-4" />
              {isLocked
                ? `Locked (${remainingLockSec}s)`
                : submitting
                  ? 'Verifying...'
                  : 'Sign In'}
            </button>
          </form>

          <p className="mt-5 text-[11px] text-center text-slate-500 leading-relaxed">
            Owner uses <span className="font-mono text-slate-700">admin</span> or{' '}
            <span className="font-mono text-slate-700">owner</span> with Owner PIN. Staff sign in with the Role ID and password assigned by Admin.
          </p>
        </div>
      </div>
    </div>
  );
};
