import React, { useState } from 'react';
import { apiRequest, setSessionToken } from '../api';
import type { AuthUser, SubjectRecord } from '../shared/types';
import { StudentSignupWizard } from './StudentSignupWizard';
import { TeacherSignupWizard } from './TeacherSignupWizard';

interface AuthPagesProps {
  mode: 'login' | 'register-student' | 'register-teacher';
  subjects: SubjectRecord[];
  onSwitchMode: (m: 'login' | 'register-student' | 'register-teacher') => void;
  onSuccess: (user: AuthUser, welcomeMessage?: string) => void;
}

export const AuthPages: React.FC<AuthPagesProps> = ({
  mode,
  subjects: _subjects,
  onSwitchMode,
  onSuccess,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotMsg, setForgotMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ user: AuthUser; sessionToken?: string }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        }
      );
      setSessionToken(res.sessionToken ?? null);
      onSuccess(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoFill(demoEmail: string, demoPw: string) {
    setError(null);
    setEmail(demoEmail);
    setPassword(demoPw);
    setLoading(true);
    try {
      const res = await apiRequest<{ user: AuthUser; sessionToken?: string }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email: demoEmail, password: demoPw }),
        }
      );
      setSessionToken(res.sessionToken ?? null);
      onSuccess(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    setForgotMsg(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setForgotMsg(res.message);
    } catch (err) {
      setForgotMsg((err as Error).message);
    }
  }

  return (
    <section
      className={`mx-auto w-full min-w-0 px-3 py-6 sm:px-6 sm:py-10 ${
        mode === 'register-student' || mode === 'register-teacher'
          ? 'max-w-[780px]'
          : 'max-w-[680px]'
      }`}
    >
      <div className="mb-5 sm:mb-6 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex max-w-full overflow-x-auto no-scrollbar items-center gap-1 rounded-lg bg-stone-100 p-1 dark:bg-emerald-950/60">
          <button
            type="button"
            onClick={() => onSwitchMode('login')}
            className={`shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold ${
              mode === 'login'
                ? 'bg-white text-emerald-900 shadow-sm dark:bg-emerald-800 dark:text-white'
                : 'text-stone-600 dark:text-stone-300'
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode('register-student')}
            className={`shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold ${
              mode === 'register-student'
                ? 'bg-white text-emerald-900 shadow-sm dark:bg-emerald-800 dark:text-white'
                : 'text-stone-600 dark:text-stone-300'
            }`}
          >
            Student Sign Up
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode('register-teacher')}
            className={`shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold ${
              mode === 'register-teacher'
                ? 'bg-white text-emerald-900 shadow-sm dark:bg-emerald-800 dark:text-white'
                : 'text-stone-600 dark:text-stone-300'
            }`}
          >
            Teacher Sign Up
          </button>
        </div>
        <span className="text-xs text-stone-500">
          Student & Teacher registration only
        </span>
      </div>

      <div className="rounded-xl border border-stone-200 bg-white p-4 sm:p-8 dark:border-emerald-950 dark:bg-[#101C18]">
        {error && mode !== 'register-student' && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        {mode === 'login' ? (
          <>
            <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50">
              Portal Login
            </h1>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
              Sign in as a Student, Teacher, or authorized Administrator.
            </p>

            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
                />
              </div>

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setForgotOpen((v) => !v)}
                  className="text-xs font-medium text-emerald-800 dark:text-emerald-300 hover:underline"
                >
                  Forgot password?
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                >
                  {loading ? 'Signing in...' : 'Sign In'}
                </button>
              </div>
            </form>

            {forgotOpen && (
              <form
                onSubmit={handleForgot}
                className="mt-4 rounded-lg border border-stone-200 bg-stone-50 p-4 dark:border-emerald-900 dark:bg-[#0B1210]"
              >
                <p className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                  Reset Password
                </p>
                <div className="mt-2 flex gap-2">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Account email"
                    className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-emerald-800 px-3 py-2 text-xs font-semibold text-white"
                  >
                    Send Reset
                  </button>
                </div>
                {forgotMsg && (
                  <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-300">
                    {forgotMsg}
                  </p>
                )}
              </form>
            )}

            {/* Clearly separated Sandbox Demo Accounts for immediate verification */}
            <div className="mt-8 border-t border-stone-200 pt-5 dark:border-emerald-950">
              <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Sandbox Demo Accounts (for evaluating workflows)
              </p>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() =>
                    handleDemoFill('student@ishaatalquran.academy', 'Student123!')
                  }
                  className="rounded-lg border border-stone-200 px-3 py-2 text-left text-xs hover:bg-stone-50 dark:border-emerald-900 dark:hover:bg-emerald-950/60"
                >
                  <p className="font-semibold text-emerald-900 dark:text-emerald-300">
                    Student Demo
                  </p>
                  <p className="text-[11px] text-stone-500">Zainab Fatima ($5/hr)</p>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleDemoFill('tariq@ishaatalquran.academy', 'Teacher123!')
                  }
                  className="rounded-lg border border-stone-200 px-3 py-2 text-left text-xs hover:bg-stone-50 dark:border-emerald-900 dark:hover:bg-emerald-950/60"
                >
                  <p className="font-semibold text-emerald-900 dark:text-emerald-300">
                    Teacher Demo
                  </p>
                  <p className="text-[11px] text-stone-500">Qari Tariq Mahmood</p>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleDemoFill('admin@ishaatalquran.academy', 'Admin123!')
                  }
                  className="rounded-lg border border-stone-200 px-3 py-2 text-left text-xs hover:bg-stone-50 dark:border-emerald-900 dark:hover:bg-emerald-950/60"
                >
                  <p className="font-semibold text-emerald-900 dark:text-emerald-300">
                    Admin Demo
                  </p>
                  <p className="text-[11px] text-stone-500">Academy Principal</p>
                </button>
              </div>
            </div>
          </>
        ) : mode === 'register-student' ? (
          <StudentSignupWizard
            onSuccess={onSuccess}
            onSwitchToLogin={() => onSwitchMode('login')}
          />
        ) : (
          <TeacherSignupWizard
            onSuccess={onSuccess}
            onSwitchToLogin={() => onSwitchMode('login')}
          />
        )}
      </div>
    </section>
  );
};
