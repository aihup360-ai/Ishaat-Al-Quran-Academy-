import React, { useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import {
  ALL_114_SURAHS,
  MUSHAF_TOTAL_PAGES,
  type AudioHighlightState,
  type ReadingThemeMode,
  getVerseHighlightStatus,
} from '../../shared/quranMetadata';
import type { MushafPagePayload, QuranThemeClasses } from './QuranTypes';

interface QuranFullMushafViewProps {
  theme: QuranThemeClasses;
  readingTheme: ReadingThemeMode;
  pageNumber: number;
  pageData: MushafPagePayload | null;
  loading: boolean;
  error: string | null;
  mushafZoom: number;
  autoScrollHighlight: boolean;
  highlightState: AudioHighlightState;
  highlightingEnabled: boolean;
  onPlayVerseFromMushaf: (verseKey: string) => void;
}

export const QuranFullMushafView: React.FC<QuranFullMushafViewProps> = ({
  theme,
  readingTheme,
  pageNumber,
  pageData,
  loading,
  error,
  mushafZoom,
  autoScrollHighlight,
  highlightState,
  highlightingEnabled,
  onPlayVerseFromMushaf,
}) => {
  const sheetRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!autoScrollHighlight || !highlightState.activeVerseKey || !sheetRef.current) return;
    const escaped =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(highlightState.activeVerseKey)
        : highlightState.activeVerseKey.replace(/[^a-zA-Z0-9:_-]/g, '');
    const activeToken = sheetRef.current.querySelector(
      `[data-full-mushaf-verse="${escaped}"]`
    ) as HTMLElement | null;
    if (activeToken) {
      const rect = activeToken.getBoundingClientRect();
      const scrollHost = sheetRef.current.closest('.overflow-y-auto');
      const hostRect = scrollHost
        ? scrollHost.getBoundingClientRect()
        : { top: 0, bottom: window.innerHeight };
      if (rect.top < hostRect.top + 52 || rect.bottom > hostRect.bottom - 12) {
        activeToken.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }, [autoScrollHighlight, highlightState.activeVerseKey, pageNumber]);

  const pageSurahsLabel =
    pageData?.surahs?.map((s) => s.englishName).join(' · ') || 'IndoPak 15-Line Mushaf';

  const isDarkPaper = readingTheme === 'emerald-dark';
  const activeHighlightClass = isDarkPaper
    ? 'bg-sky-500/35 text-white ring-1 ring-sky-300 shadow-[0_0_0_1px_rgba(56,189,248,0.35)]'
    : 'bg-sky-200/85 text-sky-950 ring-1 ring-sky-500';
  const completedHighlightClass = isDarkPaper
    ? 'bg-emerald-500/25 text-emerald-100 ring-1 ring-emerald-400/50'
    : 'bg-emerald-200/75 text-emerald-950 ring-1 ring-emerald-500/60';

  return (
    <div
      data-testid="full-mushaf-view"
      className="mx-auto max-w-[920px] px-2 py-2 sm:px-5 sm:py-3 space-y-2"
    >
      {/* Printed 15-Line IndoPak Mushaf Book Page */}
      {loading ? (
        <div
          className={`flex flex-col items-center justify-center rounded-2xl border-2 py-24 ${theme.mushafFrameBg}`}
        >
          <Loader2 className="h-8 w-8 animate-spin text-emerald-500" />
          <p className="mt-3 text-xs sm:text-sm">
            Opening Authentic 15-Line Mushaf Page {pageNumber}...
          </p>
        </div>
      ) : error || !pageData ? (
        <div className={`rounded-2xl border p-8 text-center ${theme.cardBg}`}>
          <p className="text-sm text-amber-400">{error || 'Unable to load Mushaf page.'}</p>
        </div>
      ) : (
        <article
          ref={sheetRef}
          aria-label={`Full Mushaf Page ${pageNumber}`}
          className={`rounded-2xl border-2 p-2 sm:p-4 shadow-2xl ${theme.mushafFrameBg}`}
        >
          {/* Inner Ornamental Double-Border Mushaf Frame */}
          <div className="rounded-xl border border-[#C69C46]/55 p-2.5 sm:p-5 md:p-6">
            {/* Page Margin Header: Juz | Surah Name(s) | Page X / 610 */}
            <header
              className={`mb-2.5 sm:mb-3.5 flex items-center justify-between gap-2 border-b border-[#C69C46]/40 pb-2 text-[11px] sm:text-xs font-semibold ${theme.goldText}`}
            >
              <span className="shrink-0">Juz {pageData.juzNumber}</span>
              <span className="truncate text-center">{pageSurahsLabel}</span>
              <span className="font-mono shrink-0">
                Page {pageNumber} / {MUSHAF_TOTAL_PAGES}
              </span>
            </header>

            {/* 15 Authentic Lines of the IndoPak Mushaf Page */}
            <div
              dir="rtl"
              data-testid="full-mushaf-lines"
              className="mx-auto space-y-1 sm:space-y-2"
              style={{
                fontSize: `calc(clamp(15px, 4.1vw, 25px) * ${mushafZoom})`,
              }}
            >
              {pageData.lines.map((line) => {
                if (line.type === 'surah_name') {
                  const surahMeta = line.sura ? ALL_114_SURAHS[line.sura - 1] : null;
                  return (
                    <div
                      key={line.number}
                      className={`my-1.5 sm:my-2 flex items-center justify-between gap-2 rounded-xl border-2 border-[#C69C46]/55 px-3 py-1.5 sm:px-5 sm:py-2 ${theme.cardInnerBg}`}
                    >
                      <span className={`font-sans text-[10px] sm:text-xs font-semibold ${theme.textMuted}`}>
                        {surahMeta?.englishName}
                      </span>
                      <span className={`font-indopak text-xl sm:text-3xl font-bold ${theme.goldText}`}>
                        {surahMeta?.name || `Surah ${line.sura}`}
                      </span>
                      <span className={`font-sans text-[10px] sm:text-xs font-semibold ${theme.textMuted}`}>
                        {surahMeta?.numberOfAyahs} Ayahs
                      </span>
                    </div>
                  );
                }

                if (line.type === 'basmallah') {
                  return (
                    <div
                      key={line.number}
                      className={`py-0.5 text-center font-indopak text-xl sm:text-3xl ${theme.goldText}`}
                    >
                      بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ
                    </div>
                  );
                }

                return (
                  <div
                    key={line.number}
                    data-mushaf-line={line.number}
                    className={`font-indopak flex flex-wrap items-baseline gap-x-1 sm:gap-x-1.5 leading-[1.95] sm:leading-[2.15] border-b border-dashed border-[#C69C46]/20 pb-0.5 ${
                      line.centered ? 'justify-center' : 'justify-between'
                    }`}
                  >
                    {(line.tokens ?? []).map((tok, idx) => {
                      const hlStatus = getVerseHighlightStatus(
                        highlightState,
                        tok.ref,
                        highlightingEnabled
                      );
                      const hlClass =
                        hlStatus === 'active'
                          ? `${activeHighlightClass} rounded-md px-1`
                          : hlStatus === 'completed'
                            ? `${completedHighlightClass} rounded-md px-1`
                            : 'hover:bg-emerald-500/15 rounded-md px-0.5';

                      return (
                        <button
                          key={`${line.number}_${tok.ref}_${idx}`}
                          type="button"
                          onClick={() => onPlayVerseFromMushaf(tok.ref)}
                          data-full-mushaf-verse={tok.ref}
                          data-highlight={hlStatus}
                          title={`Recite Ayah ${tok.ref}`}
                          className={`inline cursor-pointer transition-colors ${hlClass}`}
                        >
                          {tok.text}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* Decorative Book Page Footer */}
            <footer
              className={`mt-3 sm:mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#C69C46]/40 pt-2 text-[10px] sm:text-xs ${theme.textMuted}`}
            >
              <span>From {pageData.fromVerse}</span>
              <span className={`font-semibold ${theme.goldText}`}>
                Authentic 15-Line IndoPak Mushaf
              </span>
              <span>To {pageData.toVerse}</span>
            </footer>
          </div>
        </article>
      )}
    </div>
  );
};
