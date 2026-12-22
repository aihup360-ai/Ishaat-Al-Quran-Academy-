import React, { useMemo, useState } from 'react';
import { BookMarked, BookOpen, Clock, Compass, Search, X } from 'lucide-react';
import {
  ALL_114_SURAHS,
  JUZ_DATA,
  type SurahMeta,
  parseSurahAyahJump,
} from '../../shared/quranMetadata';
import type {
  BookmarkRecord,
  MushafBookmarkRecord,
  QuranThemeClasses,
  RecentReadRecord,
} from './QuranTypes';

interface QuranDrawerProps {
  open: boolean;
  onClose: () => void;
  theme: QuranThemeClasses;
  surahs: SurahMeta[];
  activeSurahNumber: number;
  activeSurahAyahCount: number;
  bookmarks: BookmarkRecord[];
  mushafBookmarks: MushafBookmarkRecord[];
  recentReads: RecentReadRecord[];
  onSelectSurahAyah: (surahNumber: number, ayahNumber?: number) => void;
  onSelectMushafPage: (pageNumber: number) => void;
}

type DrawerTab = 'surahs' | 'juz' | 'saved' | 'recent';

export const QuranDrawer: React.FC<QuranDrawerProps> = ({
  open,
  onClose,
  theme,
  surahs,
  activeSurahNumber,
  activeSurahAyahCount,
  bookmarks,
  mushafBookmarks,
  recentReads,
  onSelectSurahAyah,
  onSelectMushafPage,
}) => {
  const [tab, setTab] = useState<DrawerTab>('surahs');
  const [searchQuery, setSearchQuery] = useState('');
  const [jumpInput, setJumpInput] = useState('');
  const [jumpError, setJumpError] = useState<string | null>(null);

  const list = surahs.length === 114 ? surahs : ALL_114_SURAHS;

  const filteredSurahs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        String(s.number) === q ||
        s.englishName.toLowerCase().includes(q) ||
        s.englishNameTranslation.toLowerCase().includes(q) ||
        s.name.includes(searchQuery.trim())
    );
  }, [list, searchQuery]);

  if (!open) return null;

  function handleJumpSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseSurahAyahJump(jumpInput, activeSurahNumber, activeSurahAyahCount);
    if (!parsed) {
      setJumpError('Enter e.g. 2:255 or Ayah 5');
      return;
    }
    setJumpError(null);
    onSelectSurahAyah(parsed.surahNumber, parsed.ayahNumber);
    setJumpInput('');
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label="Quran Navigation Drawer"
    >
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        className={`relative z-10 flex h-[100dvh] w-full max-w-[min(360px,92vw)] flex-col border-r pt-safe pb-safe ${theme.cardBorder} ${theme.shellBg} shadow-2xl`}
      >
        {/* Drawer Header */}
        <div className={`flex items-center justify-between border-b px-4 py-3.5 ${theme.cardBorder}`}>
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <BookOpen className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-sm font-bold">Quran Navigation</h2>
              <p className={`text-[11px] ${theme.textMuted}`}>114 Surahs · 30 Juz · 610 Pages</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Quran Navigation Drawer"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${theme.pillBg}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search Surah & Quick Jump Surah:Ayah */}
        <div className={`space-y-2.5 border-b px-4 py-3 ${theme.cardBorder}`}>
          <div className="relative">
            <Search className={`pointer-events-none absolute left-3 top-2.5 h-4 w-4 ${theme.textMuted}`} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (tab !== 'surahs') setTab('surahs');
              }}
              aria-label="Search Surah by name or number"
              placeholder="Search Surah (name or 1–114)..."
              className={`w-full rounded-xl border py-2 pl-9 pr-3 text-xs outline-none focus:ring-2 focus:ring-emerald-500 ${theme.inputBg}`}
            />
          </div>

          <form onSubmit={handleJumpSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={jumpInput}
              onChange={(e) => {
                setJumpInput(e.target.value);
                if (jumpError) setJumpError(null);
              }}
              aria-label="Jump to Surah and Ayah"
              placeholder="Jump Surah:Ayah (e.g. 2:255 or 5)"
              className={`flex-1 rounded-xl border px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-emerald-500 ${theme.inputBg}`}
            />
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Jump
            </button>
          </form>
          {jumpError && <p className="text-[11px] text-amber-400">{jumpError}</p>}
        </div>

        {/* 4 Navigation Tabs */}
        <div className={`grid grid-cols-4 gap-1 border-b px-3 py-2 ${theme.cardBorder}`}>
          {(
            [
              { id: 'surahs', label: 'Surahs', icon: BookOpen },
              { id: 'juz', label: '30 Juz', icon: Compass },
              { id: 'saved', label: 'Saved', icon: BookMarked },
              { id: 'recent', label: 'Recent', icon: Clock },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'bg-emerald-600 text-white'
                    : `${theme.textMuted} hover:bg-emerald-500/10`
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Drawer Tab Content */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1.5">
          {tab === 'surahs' && (
            <>
              {filteredSurahs.length === 0 ? (
                <p className={`py-8 text-center text-xs ${theme.textMuted}`}>
                  No Surahs match "{searchQuery}".
                </p>
              ) : (
                filteredSurahs.map((s) => {
                  const isCurrent = s.number === activeSurahNumber;
                  return (
                    <button
                      key={s.number}
                      type="button"
                      onClick={() => {
                        onSelectSurahAyah(s.number, 1);
                        onClose();
                      }}
                      className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                        isCurrent
                          ? 'border-emerald-500 bg-emerald-600/20'
                          : `${theme.cardInnerBg} hover:border-emerald-500/60`
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600/20 font-mono text-[11px] font-bold text-emerald-400">
                          {s.number}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{s.englishName}</div>
                          <div className={`text-[11px] truncate ${theme.textMuted}`}>
                            {s.englishNameTranslation} · {s.numberOfAyahs} ayahs · {s.revelationType}
                          </div>
                        </div>
                      </div>
                      <span className={`font-indopak text-base shrink-0 ${theme.goldText}`}>
                        {s.name}
                      </span>
                    </button>
                  );
                })
              )}
            </>
          )}

          {tab === 'juz' && (
            <div className="grid grid-cols-1 gap-1.5">
              {JUZ_DATA.map((j) => (
                <div
                  key={j.juzNumber}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2.5 ${theme.cardInnerBg}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSurahAyah(j.surahNumber, j.ayahNumber);
                      onClose();
                    }}
                    className="flex-1 text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-emerald-600/20 px-2 py-0.5 text-[11px] font-bold text-emerald-400">
                        Juz {j.juzNumber}
                      </span>
                      <span className="text-xs font-semibold">{j.surahName}</span>
                    </div>
                    <div className={`mt-0.5 text-[11px] ${theme.textMuted}`}>
                      Starts {j.surahNumber}:{j.ayahNumber} · IndoPak Page {j.indopakPage}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectMushafPage(j.indopakPage);
                      onClose();
                    }}
                    className={`rounded-lg border px-2 py-1 text-[10px] font-semibold ${theme.pillBg} hover:border-emerald-400`}
                    title={`Open Juz ${j.juzNumber} in 15-line Mushaf (Page ${j.indopakPage})`}
                  >
                    p.{j.indopakPage}
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'saved' && (
            <div className="space-y-3">
              <div>
                <h3 className={`px-1 text-[11px] font-bold uppercase tracking-wider ${theme.goldText}`}>
                  Bookmarked Ayahs ({bookmarks.length})
                </h3>
                {bookmarks.length === 0 ? (
                  <p className={`mt-2 rounded-xl border p-3 text-xs ${theme.cardInnerBg} ${theme.textMuted}`}>
                    No bookmarked Ayahs yet. Tap the bookmark icon on any Ayah while reading.
                  </p>
                ) : (
                  <div className="mt-1.5 space-y-1.5">
                    {bookmarks.map((bm) => (
                      <button
                        key={bm.id}
                        type="button"
                        onClick={() => {
                          onSelectSurahAyah(bm.surah_number, bm.ayah_number);
                          onClose();
                        }}
                        className={`w-full rounded-xl border px-3 py-2 text-left ${theme.cardInnerBg} hover:border-emerald-500`}
                      >
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span>
                            {bm.surah_name} · {bm.surah_number}:{bm.ayah_number}
                          </span>
                          <span className={`text-[10px] ${theme.goldText}`}>
                            {bm.collection_name || 'Unfiled'}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className={`px-1 text-[11px] font-bold uppercase tracking-wider ${theme.goldText}`}>
                  Mushaf Page Bookmarks ({mushafBookmarks.length})
                </h3>
                {mushafBookmarks.length === 0 ? (
                  <p className={`mt-2 rounded-xl border p-3 text-xs ${theme.cardInnerBg} ${theme.textMuted}`}>
                    No Mushaf page bookmarks yet.
                  </p>
                ) : (
                  <div className="mt-1.5 space-y-1.5">
                    {mushafBookmarks.map((pb) => (
                      <button
                        key={pb.id}
                        type="button"
                        onClick={() => {
                          onSelectMushafPage(pb.page_number);
                          onClose();
                        }}
                        className={`w-full rounded-xl border px-3 py-2 text-left ${theme.cardInnerBg} hover:border-emerald-500`}
                      >
                        <div className="text-xs font-semibold">IndoPak Mushaf · Page {pb.page_number}</div>
                        <div className={`text-[11px] ${theme.textMuted}`}>{pb.label}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'recent' && (
            <div className="space-y-1.5">
              {recentReads.length === 0 ? (
                <p className={`rounded-xl border p-3 text-xs ${theme.cardInnerBg} ${theme.textMuted}`}>
                  No recently read Surahs yet. Open any Surah to start building your history.
                </p>
              ) : (
                recentReads.map((item) => (
                  <button
                    key={item.surah_number}
                    type="button"
                    onClick={() => {
                      onSelectSurahAyah(item.surah_number, item.ayah_number || 1);
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between rounded-xl border px-3 py-2.5 text-left ${theme.cardInnerBg} hover:border-emerald-500`}
                  >
                    <div>
                      <div className="text-xs font-semibold">
                        {item.surah_number}. {item.surah_name}
                      </div>
                      <div className={`text-[11px] ${theme.textMuted}`}>
                        Last ayah: {item.ayah_number}
                      </div>
                    </div>
                    <span className={`font-indopak text-base ${theme.goldText}`}>
                      {item.surah_arabic_name}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
