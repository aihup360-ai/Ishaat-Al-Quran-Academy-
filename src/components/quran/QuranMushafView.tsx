import React from 'react';
import { Loader2 } from 'lucide-react';
import {
  ALL_114_SURAHS,
  MUSHAF_TOTAL_PAGES,
  type AudioHighlightState,
  getVerseHighlightStatus,
} from '../../shared/quranMetadata';
import type { MushafPagePayload, QuranThemeClasses } from './QuranTypes';

interface QuranMushafViewProps {
  theme: QuranThemeClasses;
  pageNumber: number;
  pageData: MushafPagePayload | null;
  loading: boolean;
  error: string | null;
  mushafZoom: number;
  highlightState: AudioHighlightState;
  highlightingEnabled: boolean;
  onPlayVerseFromMushaf: (verseKey: string) => void;
}

export const QuranMushafView: React.FC<QuranMushafViewProps> = ({
  theme,
  pageNumber,
  pageData,
  loading,
  error,
  mushafZoom,
  highlightState,
  highlightingEnabled,
  onPlayVerseFromMushaf,
}) => {
  const pageSurahsLabel =
    pageData?.surahs?.map((s) => s.englishName).join(' · ') || 'IndoPak 15-Line Mushaf';

  return (
    <div
      data-testid="mushaf-page-view"
      className="mx-auto max-w-[960px] px-2.5 py-3 sm:px-6 sm:py-4 space-y-3 sm:space-y-4"
    >
      {/* Traditional 15-Line IndoPak Mushaf Page Frame */}
      {loading ? (
        <div
          className={`flex flex-col items-center justify-center rounded-2xl border py-24 ${theme.mushafFrameBg}`}
        >
          <Loader2 className="h-8 w-8 animate-spin text-emerald-500" />
          <p className="mt-3 text-sm">Loading IndoPak 15-Line Page {pageNumber}...</p>
        </div>
      ) : error || !pageData ? (
        <div className={`rounded-2xl border p-8 text-center ${theme.cardBg}`}>
          <p className="text-sm text-amber-400">{error || 'Unable to load Mushaf page.'}</p>
        </div>
      ) : (
        <article
          aria-label={`IndoPak Mushaf Page ${pageNumber}`}
          className={`rounded-2xl border-2 p-3 sm:p-6 md:p-8 shadow-xl ${theme.mushafFrameBg} overflow-x-auto`}
        >
          {/* Ornamental Top Page Header */}
          <div
            className={`mb-3 sm:mb-4 flex items-center justify-between gap-2 border-b pb-2 text-[11px] sm:text-xs font-semibold ${theme.cardBorder} ${theme.goldText}`}
          >
            <span className="shrink-0">Juz {pageData.juzNumber}</span>
            <span className="truncate text-center">{pageSurahsLabel}</span>
            <span className="font-mono shrink-0">
              Page {pageNumber} / {MUSHAF_TOTAL_PAGES}
            </span>
          </div>

          {/* 15 Authentic Lines Grid */}
          <div
            dir="rtl"
            data-testid="mushaf-page-lines"
            className="mx-auto space-y-1.5 sm:space-y-2.5"
            style={{
              fontSize: `calc(clamp(14.5px, 3.85vw, 24px) * ${mushafZoom})`,
            }}
          >
            {pageData.lines.map((line) => {
              if (line.type === 'surah_name') {
                const surahMeta = line.sura ? ALL_114_SURAHS[line.sura - 1] : null;
                return (
                  <div
                    key={line.number}
                    className={`my-2 flex items-center justify-between rounded-xl border-2 px-4 py-2 text-center ${theme.cardInnerBg} border-amber-500/40`}
                  >
                    <span className={`font-sans text-[11px] font-semibold ${theme.textMuted}`}>
                      {surahMeta?.englishName}
                    </span>
                    <span className={`font-indopak text-2xl sm:text-3xl font-bold ${theme.goldText}`}>
                      {surahMeta?.name || `Surah ${line.sura}`}
                    </span>
                    <span className={`font-sans text-[11px] font-semibold ${theme.textMuted}`}>
                      {surahMeta?.numberOfAyahs} Ayahs
                    </span>
                  </div>
                );
              }

              if (line.type === 'basmallah') {
                return (
                  <div
                    key={line.number}
                    className={`py-1 text-center font-indopak text-2xl sm:text-3xl ${theme.goldText}`}
                  >
                    بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ
                  </div>
                );
              }

              // Regular Ayah Line (15-line authentic IndoPak tokens)
              return (
                <div
                  key={line.number}
                  className={`font-indopak flex flex-wrap items-baseline gap-x-1 sm:gap-x-1.5 leading-[2.0] sm:leading-[2.15] border-b border-dashed border-emerald-500/15 pb-1 ${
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
                        ? 'bg-blue-500/35 text-blue-100 ring-1 ring-blue-400 rounded px-1'
                        : hlStatus === 'completed'
                          ? 'bg-emerald-500/25 text-emerald-200 rounded px-1'
                          : 'hover:bg-emerald-500/15 rounded px-0.5';

                    return (
                      <button
                        key={`${line.number}_${tok.ref}_${idx}`}
                        type="button"
                        onClick={() => onPlayVerseFromMushaf(tok.ref)}
                        data-verse-key={tok.ref}
                        data-highlight={hlStatus}
                        title={`Play Ayah ${tok.ref}`}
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

          {/* Bottom Page Footer */}
          <div
            className={`mt-4 flex items-center justify-between border-t pt-2.5 text-xs ${theme.cardBorder} ${theme.textMuted}`}
          >
            <span>From {pageData.fromVerse}</span>
            <span className="font-semibold">IndoPak 15-Line Taj/Qudratullah Layout</span>
            <span>To {pageData.toVerse}</span>
          </div>
        </article>
      )}
    </div>
  );
};
