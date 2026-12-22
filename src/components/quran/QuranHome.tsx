import React, { useMemo, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  Clock,
  FolderPlus,
  Library,
  NotebookPen,
  Play,
  ScrollText,
  Search,
  Trash2,
} from 'lucide-react';
import {
  ALL_114_SURAHS,
  JUZ_DATA,
  type SurahMeta,
} from '../../shared/quranMetadata';
import type {
  BookmarkRecord,
  CollectionRecord,
  MushafBookmarkRecord,
  NoteRecord,
  QuranBookItem,
  QuranThemeClasses,
  ReadingHistoryRecord,
  RecentReadRecord,
} from './QuranTypes';

interface QuranHomeProps {
  theme: QuranThemeClasses;
  surahs: SurahMeta[];
  history: ReadingHistoryRecord | null;
  recentReads: RecentReadRecord[];
  bookmarks: BookmarkRecord[];
  collections: CollectionRecord[];
  mushafBookmarks: MushafBookmarkRecord[];
  notes: NoteRecord[];
  books: QuranBookItem[];
  onResumeRecitation: (surahNumber: number, ayahNumber: number) => void;
  onOpenSurah: (surahNumber: number, ayahNumber?: number) => void;
  onOpenMushaf: (pageNumber: number) => void;
  onOpenStudyNotes: () => void;
  onOpenBooksModal: () => void;
  onCreateCollection: (name: string) => Promise<boolean>;
  onDeleteCollection: (id: number) => void;
  onDeleteBookmark: (id: number) => void;
  onDeleteMushafBookmark: (pageNumber: number) => void;
}

export const QuranHome: React.FC<QuranHomeProps> = ({
  theme,
  surahs,
  history,
  recentReads,
  bookmarks,
  collections,
  mushafBookmarks,
  notes,
  books,
  onResumeRecitation,
  onOpenSurah,
  onOpenMushaf,
  onOpenStudyNotes,
  onOpenBooksModal,
  onCreateCollection,
  onDeleteCollection,
  onDeleteBookmark,
  onDeleteMushafBookmark,
}) => {
  const [collectionFilter, setCollectionFilter] = useState<string>('All');
  const [newCollectionName, setNewCollectionName] = useState('');
  const [collectionMsg, setCollectionMsg] = useState<string | null>(null);
  const [showAllSurahsPanel, setShowAllSurahsPanel] = useState(false);
  const [surahQuery, setSurahQuery] = useState('');

  const allSurahs = surahs.length === 114 ? surahs : ALL_114_SURAHS;
  const resumeSurahNum = history?.surah_number || 1;
  const resumeAyahNum = history?.ayah_number || 1;
  const resumeSurahMeta =
    allSurahs.find((s) => s.number === resumeSurahNum) || allSurahs[0];
  const lastMushafPage = history?.last_mushaf_page || history?.page_number || 1;

  const filteredSurahs = useMemo(() => {
    const q = surahQuery.trim().toLowerCase();
    if (!q) return allSurahs;
    return allSurahs.filter(
      (s) =>
        String(s.number) === q ||
        s.englishName.toLowerCase().includes(q) ||
        s.englishNameTranslation.toLowerCase().includes(q) ||
        s.name.includes(surahQuery.trim())
    );
  }, [allSurahs, surahQuery]);

  const unfiledCount = useMemo(
    () => bookmarks.filter((b) => !b.collection_name || b.collection_name === 'Unfiled').length,
    [bookmarks]
  );

  const visibleBookmarks = useMemo(() => {
    if (collectionFilter === 'All') return bookmarks;
    if (collectionFilter === 'Unfiled') {
      return bookmarks.filter((b) => !b.collection_name || b.collection_name === 'Unfiled');
    }
    return bookmarks.filter((b) => b.collection_name === collectionFilter);
  }, [bookmarks, collectionFilter]);

  async function handleAddCollection(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newCollectionName.trim();
    if (!cleaned) return;
    const ok = await onCreateCollection(cleaned);
    if (ok) {
      setNewCollectionName('');
      setCollectionFilter(cleaned);
      setCollectionMsg(`Added collection "${cleaned}"`);
      setTimeout(() => setCollectionMsg(null), 2500);
    }
  }

  return (
    <div className="mx-auto max-w-[1160px] px-3 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-5">
      {/* Hero Eyebrow & Heading */}
      <div className="space-y-1.5">
        <p className={`text-[11px] font-bold uppercase tracking-[0.18em] ${theme.goldText}`}>
          HOLY QURAN
        </p>
        <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight">
          Continue your recitation
        </h1>
        <p className={`text-xs sm:text-sm max-w-2xl ${theme.textMuted}`}>
          Pick a surah or Juz from the library, or resume right where you stopped.
        </p>
      </div>

      {/* Continue Your Recitation Primary Card */}
      <section
        aria-label="Continue your recitation"
        className={`rounded-2xl border p-4 sm:p-6 ${theme.cardBg}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
          <div className="space-y-1 min-w-0">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${theme.goldText}`}>
              {history ? 'Last Reading Position' : 'Begin Recitation'}
            </span>
            <div className="flex flex-wrap items-baseline gap-2.5 sm:gap-3">
              <h2 className="font-display text-lg sm:text-xl font-bold">
                {resumeSurahMeta.number}. {resumeSurahMeta.englishName}
              </h2>
              <span className={`font-indopak text-lg sm:text-xl ${theme.goldText}`}>
                {resumeSurahMeta.name}
              </span>
            </div>
            <p className={`text-xs ${theme.textMuted}`}>
              {history
                ? `Stopped at Ayah ${resumeAyahNum} · IndoPak Mushaf Page ${lastMushafPage}`
                : 'Al-Faatiha (The Opening) · 7 Ayahs · Ready with translation & audio'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onResumeRecitation(resumeSurahNum, resumeAyahNum)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-500 px-4 sm:px-5 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-emerald-400 transition-colors"
            >
              <Play className="h-4 w-4 fill-current" />
              {history ? `Resume ${resumeSurahMeta.englishName} (${resumeSurahNum}:${resumeAyahNum})` : 'Start Reading Al-Faatiha'}
            </button>
            <button
              type="button"
              onClick={() => onOpenMushaf(lastMushafPage)}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold ${theme.pillBg} hover:border-emerald-400`}
            >
              <ScrollText className="h-4 w-4" />
              Mushaf p.{lastMushafPage}
            </button>
          </div>
        </div>
      </section>

      {/* Primary Feature Cards Grid (NO Hifz Tracker on Quran Home!) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 sm:gap-4">
        {/* Card 1: All 114 Surahs (replaces Hifz tracker on Quran Home per instructions) */}
        <button
          type="button"
          onClick={() => setShowAllSurahsPanel((v) => !v)}
          className={`flex items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-colors hover:border-emerald-500/70 ${theme.cardBg}`}
        >
          <div className="space-y-1 min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold">All 114 Surahs</h2>
            <p className={`text-xs ${theme.textMuted}`}>
              Browse every Surah with Arabic script, English/Urdu translations & audio
            </p>
          </div>
          <BookOpen className={`h-6 w-6 shrink-0 ${theme.goldText}`} />
        </button>

        {/* Card 2: Study Notes */}
        <button
          type="button"
          onClick={onOpenStudyNotes}
          className={`flex items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-colors hover:border-emerald-500/70 ${theme.cardBg}`}
        >
          <div className="space-y-1 min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold">
              Study notes{notes.length > 0 ? ` (${notes.length})` : ''}
            </h2>
            <p className={`text-xs ${theme.textMuted}`}>
              Personal notes linked to surahs and ayahs, with search
            </p>
          </div>
          <NotebookPen className={`h-6 w-6 shrink-0 ${theme.goldText}`} />
        </button>

        {/* Card 3: Mushaf Reader */}
        <button
          type="button"
          onClick={() => onOpenMushaf(lastMushafPage)}
          className={`flex items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-colors hover:border-emerald-500/70 ${theme.cardBg}`}
        >
          <div className="space-y-1 min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold">Mushaf reader</h2>
            <p className={`text-xs ${theme.textMuted}`}>
              IndoPak 15-line, 610 pages, bookmarks & page ({lastMushafPage})
            </p>
          </div>
          <ScrollText className={`h-6 w-6 shrink-0 ${theme.goldText}`} />
        </button>

        {/* Card 4: Books and PDFs */}
        <button
          type="button"
          onClick={onOpenBooksModal}
          className={`flex items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-colors hover:border-emerald-500/70 ${theme.cardBg}`}
        >
          <div className="space-y-1 min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold">
              Books and PDFs{books.length > 0 ? ` (${books.length})` : ''}
            </h2>
            <p className={`text-xs ${theme.textMuted}`}>
              Read uploaded Quran & Tajweed PDF books and guides
            </p>
          </div>
          <Library className={`h-6 w-6 shrink-0 ${theme.goldText}`} />
        </button>
      </div>

      {/* Expandable Full 114 Surahs Directory */}
      {showAllSurahsPanel && (
        <section
          aria-label="All 114 Surahs directory"
          className={`rounded-2xl border p-5 space-y-4 ${theme.cardBg}`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold">Complete Index of 114 Surahs</h2>
              <p className={`text-xs ${theme.textMuted}`}>
                Click any Surah to open it in the Quran Reader
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className={`pointer-events-none absolute left-3 top-2.5 h-4 w-4 ${theme.textMuted}`} />
              <input
                type="text"
                value={surahQuery}
                onChange={(e) => setSurahQuery(e.target.value)}
                aria-label="Filter 114 Surahs"
                placeholder="Search Surah name or number..."
                className={`w-full rounded-xl border py-2 pl-9 pr-3 text-xs outline-none focus:ring-2 focus:ring-emerald-500 ${theme.inputBg}`}
              />
            </div>
          </div>

          <div className="grid max-h-[380px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
            {filteredSurahs.map((s) => (
              <button
                key={s.number}
                type="button"
                onClick={() => onOpenSurah(s.number, 1)}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors hover:border-emerald-500 ${theme.cardInnerBg}`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600/20 font-mono text-xs font-bold text-emerald-400">
                    {s.number}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{s.englishName}</div>
                    <div className={`text-[11px] truncate ${theme.textMuted}`}>
                      {s.englishNameTranslation} · {s.numberOfAyahs} Ayahs
                    </div>
                  </div>
                </div>
                <span className={`font-indopak text-base shrink-0 ${theme.goldText}`}>{s.name}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Browse by Juz (All 30 Juz 2-column grid matching Screenshot 2 & 3) */}
      <section aria-label="Browse by Juz" className={`rounded-2xl border p-5 space-y-4 ${theme.cardBg}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold">Browse by Juz</h2>
            <p className={`text-xs sm:text-sm ${theme.textMuted}`}>
              Each Juz opens at its first ayah — or jump straight to its IndoPak Mushaf page.
            </p>
          </div>
          <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${theme.pillBg}`}>
            30 Juz · 610 Pages
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6">
          {JUZ_DATA.map((j) => (
            <button
              key={j.juzNumber}
              type="button"
              onClick={() => onOpenSurah(j.surahNumber, j.ayahNumber)}
              className={`group rounded-xl border p-3 text-left transition-colors hover:border-emerald-500 ${theme.cardInnerBg}`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-display text-sm font-bold">Juz {j.juzNumber}</span>
                <span className={`text-[10px] font-mono ${theme.goldText}`}>p.{j.indopakPage}</span>
              </div>
              <div className={`mt-0.5 text-xs truncate ${theme.textMuted}`}>{j.surahName}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Recently Read & Saved Ayahs / Bookmarks */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Recently Read */}
        <section aria-label="Recently read" className={`rounded-2xl border p-5 space-y-3 ${theme.cardBg}`}>
          <div className="flex items-center gap-2">
            <Clock className={`h-5 w-5 ${theme.goldText}`} />
            <h2 className="font-display text-lg font-bold">Recently read</h2>
          </div>

          {recentReads.length === 0 ? (
            <p className={`text-sm py-3 ${theme.textMuted}`}>
              No reading history yet. Open any Surah or Juz to track your recent reading.
            </p>
          ) : (
            <div className="space-y-2">
              {recentReads.slice(0, 6).map((r) => (
                <button
                  key={r.surah_number}
                  type="button"
                  onClick={() => onOpenSurah(r.surah_number, r.ayah_number || 1)}
                  className={`w-full flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors hover:border-emerald-500 ${theme.cardInnerBg}`}
                >
                  <div>
                    <div className="text-sm font-semibold">
                      {r.surah_number}. {r.surah_name}
                    </div>
                    <div className={`text-xs ${theme.textMuted}`}>
                      Resume at Ayah {r.ayah_number || 1}
                    </div>
                  </div>
                  <span className={`font-indopak text-lg ${theme.goldText}`}>
                    {r.surah_arabic_name}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Saved Ayahs / Bookmarks + Collections (Screenshot 3 match) */}
        <section aria-label="Saved ayahs" className={`rounded-2xl border p-5 space-y-3.5 ${theme.cardBg}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookMarked className={`h-5 w-5 ${theme.goldText}`} />
              <h2 className="font-display text-lg font-bold">Saved ayahs</h2>
            </div>
            {mushafBookmarks.length > 0 && (
              <span className={`text-xs font-semibold ${theme.goldText}`}>
                + {mushafBookmarks.length} Mushaf pages
              </span>
            )}
          </div>

          {/* Collection Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCollectionFilter('All')}
              className={`rounded-full border px-3.5 py-1 text-xs font-semibold transition-colors ${
                collectionFilter === 'All'
                  ? 'bg-emerald-500 border-emerald-400 text-white'
                  : theme.pillBg
              }`}
            >
              All ({bookmarks.length})
            </button>
            <button
              type="button"
              onClick={() => setCollectionFilter('Unfiled')}
              className={`rounded-full border px-3.5 py-1 text-xs font-semibold transition-colors ${
                collectionFilter === 'Unfiled'
                  ? 'bg-emerald-500 border-emerald-400 text-white'
                  : theme.pillBg
              }`}
            >
              Unfiled ({unfiledCount})
            </button>
            {collections.map((c) => {
              const count = bookmarks.filter((b) => b.collection_name === c.name).length;
              return (
                <div key={c.id} className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setCollectionFilter(c.name)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                      collectionFilter === c.name
                        ? 'bg-emerald-500 border-emerald-400 text-white'
                        : theme.pillBg
                    }`}
                  >
                    {c.name} ({count})
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteCollection(c.id)}
                    aria-label={`Delete collection ${c.name}`}
                    className="rounded p-1 text-stone-400 hover:text-red-400"
                    title="Delete collection"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Add New Collection Form */}
          <form onSubmit={handleAddCollection} className="flex items-center gap-2">
            <input
              type="text"
              value={newCollectionName}
              onChange={(e) => setNewCollectionName(e.target.value)}
              aria-label="New bookmark collection name"
              placeholder="New collection, e.g. Al-Mulk"
              className={`min-w-0 flex-1 rounded-xl border px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-emerald-500 ${theme.inputBg}`}
            />
            <button
              type="submit"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              <FolderPlus className="h-3.5 w-3.5" /> Add
            </button>
          </form>
          {collectionMsg && <p className="text-xs text-emerald-400">{collectionMsg}</p>}

          {/* Bookmarks List */}
          {visibleBookmarks.length === 0 ? (
            <p className={`text-sm py-2 ${theme.textMuted}`}>
              Bookmark an ayah while reading and it will appear here.
            </p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {visibleBookmarks.map((bm) => (
                <div
                  key={bm.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${theme.cardInnerBg}`}
                >
                  <button
                    type="button"
                    onClick={() => onOpenSurah(bm.surah_number, bm.ayah_number)}
                    className="flex-1 text-left"
                  >
                    <div className="text-xs font-semibold">
                      {bm.surah_name} · {bm.surah_number}:{bm.ayah_number}
                    </div>
                    <div className={`text-[11px] ${theme.textMuted}`}>
                      {bm.collection_name || 'Unfiled'}
                      {bm.label ? ` · ${bm.label}` : ''}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteBookmark(bm.id)}
                    aria-label={`Remove bookmark ${bm.surah_number}:${bm.ayah_number}`}
                    className="rounded-lg p-1.5 text-stone-400 hover:bg-red-500/15 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Mushaf Page Bookmarks summary */}
          {mushafBookmarks.length > 0 && (
            <div className="pt-2 border-t border-emerald-500/20 space-y-1.5">
              <p className={`text-[11px] font-bold uppercase tracking-wider ${theme.goldText}`}>
                Saved Mushaf Pages
              </p>
              <div className="flex flex-wrap gap-1.5">
                {mushafBookmarks.map((pb) => (
                  <div
                    key={pb.id}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs ${theme.pillBg}`}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenMushaf(pb.page_number)}
                      className="font-semibold hover:underline"
                    >
                      Page {pb.page_number}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMushafBookmark(pb.page_number)}
                      aria-label={`Remove Mushaf page bookmark ${pb.page_number}`}
                      className="text-stone-400 hover:text-red-400"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
