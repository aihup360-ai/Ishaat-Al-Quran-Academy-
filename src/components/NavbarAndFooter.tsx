import React, { useState } from 'react';
import { Menu, Moon, Sun, X } from 'lucide-react';
import type { AuthUser } from '../shared/types';
import { buildWhatsAppHref } from '../shared/teacherProfileStats';
import { PWAInstallButton } from './PWAInstallButton';

export type PublicRoute =
  | 'home'
  | 'about'
  | 'teachers'
  | 'courses'
  | 'quran'
  | 'how-it-works'
  | 'contact'
  | 'faq'
  | 'booking'
  | 'login'
  | 'register-student'
  | 'register-teacher'
  | 'privacy'
  | 'terms'
  | 'refund-policy'
  | 'fee-policy'
  | 'dashboard'
  | 'reading-classroom'
  | 'live-classroom';

interface NavbarProps {
  route: PublicRoute;
  onNavigate: (r: PublicRoute) => void;
  user: AuthUser | null;
  dark: boolean;
  onToggleDark: () => void;
  academyName: string;
}

export const Navbar: React.FC<NavbarProps> = ({
  route,
  onNavigate,
  user,
  dark,
  onToggleDark,
  academyName,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: { id: PublicRoute; label: string }[] = [
    { id: 'teachers', label: 'Teachers' },
    { id: 'courses', label: 'Courses' },
    { id: 'quran', label: 'Quran Reader' },
    { id: 'how-it-works', label: 'How It Works' },
    { id: 'booking', label: 'Book Trial' },
  ];

  const handleNav = (id: PublicRoute) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-stone-200/80 bg-[#FAF8F4]/95 backdrop-blur-sm dark:border-emerald-950/70 dark:bg-[#0B1210]/95 no-print pt-safe">
      <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-3 px-3 py-2.5 sm:gap-6 sm:px-6 sm:py-3.5">
        {/* Zone 1: Single clean wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="min-w-0 text-left font-display text-base sm:text-lg font-bold tracking-tight text-emerald-950 dark:text-emerald-100 truncate hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors"
        >
          {academyName}
        </button>

        {/* Zone 2: 5 concise single-line nav links */}
        <nav
          aria-label="Main navigation"
          className="hidden md:flex items-center gap-5 lg:gap-6 text-sm font-medium text-stone-700 dark:text-stone-300"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-emerald-800 dark:hover:text-emerald-300 ${
                route === item.id
                  ? 'text-emerald-900 dark:text-emerald-300 font-semibold underline decoration-emerald-700/60 underline-offset-8'
                  : ''
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: 1 primary action + accessible theme toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleDark}
            aria-label="Toggle color theme"
            className="inline-flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-100 dark:border-emerald-900/60 dark:text-stone-300 dark:hover:bg-emerald-950/60 transition-colors"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => handleNav(user ? 'dashboard' : 'login')}
            className="hidden sm:inline-flex items-center justify-center rounded-lg bg-emerald-800 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-900 dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0"
          >
            {user ? 'Open Dashboard' : 'Portal Login'}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
            className="inline-flex md:hidden h-9 w-9 items-center justify-center rounded-lg border border-stone-200 text-stone-700 dark:border-emerald-900/60 dark:text-stone-200"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-stone-200 bg-[#FAF8F4] px-3 py-3 dark:border-emerald-950 dark:bg-[#0B1210]">
          <div className="flex flex-col gap-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className="w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-stone-800 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-emerald-950/50"
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleNav(user ? 'dashboard' : 'login')}
              className="mt-2 w-full rounded-lg bg-emerald-800 px-4 py-2.5 text-center text-sm font-semibold text-white"
            >
              {user ? 'Open Dashboard' : 'Portal Login'}
            </button>
          </div>
        </div>
      )}
    </header>
  );
};

interface PortalAppBarProps {
  academyName: string;
  user: AuthUser | null;
  dark: boolean;
  onToggleDark: () => void;
  onNavigate: (r: PublicRoute) => void;
}

export const PortalAppBar: React.FC<PortalAppBarProps> = ({
  academyName,
  user,
  dark,
  onToggleDark,
  onNavigate,
}) => {
  const [infoOpen, setInfoOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-stone-200/90 bg-[#FAF8F4]/95 backdrop-blur-sm dark:border-emerald-950/80 dark:bg-[#0B1210]/95 no-print pt-safe">
      <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-2 px-3 py-2 sm:px-6 sm:py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="min-w-0 text-left font-display text-sm sm:text-base font-bold text-emerald-950 dark:text-emerald-100 truncate"
          >
            {academyName}
          </button>
          {user && (
            <span className="hidden sm:inline-block rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300 shrink-0">
              {user.activeMode}
            </span>
          )}
        </div>

        <nav aria-label="Main navigation" className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('quran')}
            className="inline-flex h-9 items-center rounded-lg border border-stone-200 bg-white px-2.5 sm:px-3 text-xs font-semibold text-emerald-900 hover:bg-stone-50 dark:border-emerald-900 dark:bg-[#101C18] dark:text-emerald-300"
          >
            Quran Reader
          </button>

          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="hidden sm:inline-flex h-9 items-center rounded-lg border border-stone-200 px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-emerald-900 dark:text-stone-300 dark:hover:bg-emerald-950/60"
          >
            Public Site
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setInfoOpen((v) => !v)}
              aria-expanded={infoOpen}
              title="Help, Support and Legal links"
              className="inline-flex h-9 items-center rounded-lg border border-stone-200 px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-emerald-900 dark:text-stone-300 dark:hover:bg-emerald-950/60"
            >
              Info & Legal
            </button>
            {infoOpen && (
              <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-stone-200 bg-white p-1.5 shadow-xl dark:border-emerald-900 dark:bg-[#101C18] z-50">
                {(
                  [
                    ['home', 'Academy Home'],
                    ['about', 'About Us'],
                    ['contact', 'Contact & Support'],
                    ['faq', 'FAQ'],
                    ['fee-policy', 'Fee & Payment Policy'],
                    ['refund-policy', 'Refund Policy'],
                    ['privacy', 'Privacy Policy'],
                    ['terms', 'Terms & Conditions'],
                  ] as [PublicRoute, string][]
                ).map(([r, label]) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setInfoOpen(false);
                      onNavigate(r);
                    }}
                    className="w-full rounded-lg px-3 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-emerald-950/60"
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleDark}
            aria-label="Toggle color theme"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-100 dark:border-emerald-900/60 dark:text-stone-300 dark:hover:bg-emerald-950/60 transition-colors"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </nav>
      </div>
    </header>
  );
};

interface FooterProps {
  onNavigate: (r: PublicRoute) => void;
  academyName: string;
  tagline: string;
  whatsapp: string;
  supportEmail: string;
  quranSource: string;
}

export const Footer: React.FC<FooterProps> = ({
  onNavigate,
  academyName,
  tagline,
  whatsapp,
  supportEmail,
  quranSource,
}) => {
  return (
    <footer className="border-t border-stone-200 bg-white dark:border-emerald-950/80 dark:bg-[#080E0C] no-print">
      <div className="mx-auto max-w-[1280px] px-4 py-12 sm:px-6">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          <div className="md:col-span-1">
            <p className="font-display text-lg font-bold text-emerald-950 dark:text-emerald-100">
              {academyName}
            </p>
            <p className="mt-1 text-sm text-amber-700 dark:text-amber-400 font-medium">
              {tagline}
            </p>
            <p className="mt-3 text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
              One-on-one online Quran education with transparent teacher hourly pricing and verified attendance.
            </p>
            <PWAInstallButton />
          </div>

          <div>
            <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Academy
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-stone-600 dark:text-stone-400">
              <li>
                <button type="button" onClick={() => onNavigate('about')} className="hover:text-emerald-800 dark:hover:text-emerald-300">
                  About Us
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('teachers')} className="hover:text-emerald-800 dark:hover:text-emerald-300">
                  Find a Quran Teacher
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('courses')} className="hover:text-emerald-800 dark:hover:text-emerald-300">
                  Courses & Subjects
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('quran')} className="hover:text-emerald-800 dark:hover:text-emerald-300">
                  Holy Quran Reader
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('faq')} className="hover:text-emerald-800 dark:hover:text-emerald-300">
                  FAQ
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Policies
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-stone-600 dark:text-stone-400">
              <li>
                <button type="button" onClick={() => onNavigate('fee-policy')} className="hover:text-emerald-800 dark:hover:text-emerald-300">
                  Fee & Payment Policy
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('refund-policy')} className="hover:text-emerald-800 dark:hover:text-emerald-300">
                  Refund & Cancellation Policy
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('privacy')} className="hover:text-emerald-800 dark:hover:text-emerald-300">
                  Privacy Policy
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('terms')} className="hover:text-emerald-800 dark:hover:text-emerald-300">
                  Terms & Conditions
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Contact & Attribution
            </h3>
            <div className="mt-3 space-y-2 text-sm text-stone-600 dark:text-stone-400">
              <p>
                WhatsApp:{' '}
                <a
                  href={buildWhatsAppHref(whatsapp)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-emerald-800 dark:text-emerald-300 hover:underline"
                >
                  {whatsapp}
                </a>
              </p>
              <p>
                Email:{' '}
                <a
                  href={`mailto:${supportEmail}`}
                  className="font-medium text-emerald-800 dark:text-emerald-300 hover:underline break-all"
                >
                  {supportEmail}
                </a>
              </p>
              <button
                type="button"
                onClick={() => onNavigate('contact')}
                className="text-emerald-800 dark:text-emerald-300 font-medium hover:underline"
              >
                Send a Support Message
              </button>
              <p className="pt-2 text-xs text-stone-500 dark:text-stone-500">
                Quran Source: {quranSource}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-10 border-t border-stone-200 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-stone-500 dark:border-emerald-950 dark:text-stone-400">
          <p>© {new Date().getFullYear()} {academyName}. All rights reserved.</p>
          <p>Student & Teacher Registration Open · Admin Access Controlled</p>
        </div>
      </div>
    </footer>
  );
};
