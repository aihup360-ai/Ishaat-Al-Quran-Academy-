import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Minus,
  MoreVertical,
  Plus,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  JUZ_DATA,
  MUSHAF_TOTAL_PAGES,
  clampMushafPage,
} from '../../shared/quranMetadata';
import type {
  MushafBookmarkRecord,
  MushafPagePayload,
  QuranThemeClasses,
} from './QuranTypes';

interface MushafControlsBarProps {
  theme: QuranThemeClasses;
  variant: 'mushaf' | 'full-mushaf';
  open: boolean;
  onToggleOpen: () => void;
  pageNumber: number;
  pageData: MushafPagePayload | null;
  mushafZoom: number;
  mushafBookmarks: MushafBookmarkRecord[];
  showReciteHint: boolean;
  onDismissReciteHint: () => void;
  onPrimaryAction: () => void;
  primaryActionLabel: string;
  primaryActionAriaLabel: string;
  onChangePage: (page: number) => void;
  onZoomChange: (zoom: number) => void;
  onToggleBookmarkPage: (pageNumber: number, label: string) => void;
  onOpenMenu: () => void;
}

export const MushafControlsBar: React.FC<MushafControlsBarProps> = ({
  theme,
  variant,
  open,
  onToggleOpen,
  pageNumber,
  pageData,
  mushafZoom,
  mushafBookmarks,
  showReciteHint,
  onDismissReciteHint,
  onPrimaryAction,
  primaryActionLabel,
  primaryActionAriaLabel,
  onChangePage,
  onZoomChange,
  onToggleBookmarkPage,
  onOpenMenu,
}) => {
  const [pageInput, setPageInput] = useState(String(pageNumber));

  useEffect(() => {
    setPageInput(String(pageNumber));
  }, [pageNumber]);

  const isBookmarked = mushafBookmarks.some((b) => b.page_number === pageNumber);
  const pageSurahsLabel =
    pageData?.surahs?.map((s) => s.englishName).join(' · ') || 'IndoPak 15-Line Mushaf';

  function handlePageSubmit(e: React.FormEvent) {
    e.preventDefault();
    const target = clampMushafPage(Number(pageInput) || 1);
    onChangePage(target);
  }

  return (
    <div className="mx-auto mt-1.5 max-w-[1220px]">
      {/* Expand / Collapse Arrow Bar (Consistent with Surah View) */}
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={open}
        aria-controls="quran-mushaf-controls-panel"
        aria-label={open ? 'Collapse mushaf controls panel' : 'Expand mushaf controls panel'}
        data-testid="mushaf-controls-toggle"
        data-mushaf-variant={variant}
        className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
          open
            ? `border-emerald-400 bg-emerald-500/15 ${theme.textPrimary}`
            : `${theme.cardInnerBg} hover:border-emerald-400`
        }`}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <span className="truncate">
            {open
              ? 'Hide Reading & Navigation Controls'
              : `Controls · Page ${pageNumber} / ${MUSHAF_TOTAL_PAGES} · ${pageSurahsLabel}`}
          </span>
        </span>
        <span className="inline-flex items-center gap-1 shrink-0 text-[11px]">
          <span>{open ? 'Collapse' : 'Controls'}</span>
          {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>

      {/* Collapsible Two-Row Mushaf Controls Panel */}
      {open && (
        <div
          id="quran-mushaf-controls-panel"
          data-testid="mushaf-controls-panel"
          className={`mt-2 rounded-2xl border p-2 sm:p-2.5 space-y-2 ${theme.cardBg}`}
        >
          {/* ROW 1 — Navigation: Surah/Back, Prev Page, Next Page, Page Input, Go, 3-dot Menu */}
          <div
            data-testid="mushaf-panel-row-1"
            className="flex flex-nowrap items-center gap-1 sm:gap-2"
          >
            <button
              type="button"
              onClick={onPrimaryAction}
              aria-label={primaryActionAriaLabel}
              className={`inline-flex h-8 sm:h-9 shrink-0 items-center gap-1 rounded-lg sm:rounded-xl border px-1.5 sm:px-3 text-[11px] sm:text-xs font-semibold ${theme.pillBg} hover:border-emerald-400`}
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
              <span>{primaryActionLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => onChangePage(Math.max(1, pageNumber - 1))}
              disabled={pageNumber <= 1}
              aria-label="Previous Mushaf Page"
              className={`inline-flex h-8 w-7 sm:h-9 sm:w-auto sm:px-2.5 shrink-0 items-center justify-center gap-1 rounded-lg sm:rounded-xl border text-[11px] sm:text-xs font-semibold disabled:opacity-40 ${theme.pillBg} hover:border-emerald-400`}
            >
              <ChevronLeft className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Prev</span>
            </button>

            <button
              type="button"
              onClick={() => onChangePage(Math.min(MUSHAF_TOTAL_PAGES, pageNumber + 1))}
              disabled={pageNumber >= MUSHAF_TOTAL_PAGES}
              aria-label="Next Mushaf Page"
              className={`inline-flex h-8 w-7 sm:h-9 sm:w-auto sm:px-2.5 shrink-0 items-center justify-center gap-1 rounded-lg sm:rounded-xl border text-[11px] sm:text-xs font-semibold disabled:opacity-40 ${theme.pillBg} hover:border-emerald-400`}
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" />
            </button>

            <form
              onSubmit={handlePageSubmit}
              className="min-w-0 flex-1 flex items-center sm:justify-end gap-1 sm:gap-1.5"
            >
              <input
                type="number"
                min={1}
                max={MUSHAF_TOTAL_PAGES}
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                aria-label="Go to Mushaf page number (1 to 610)"
                placeholder="1–610"
                className={`min-w-0 w-full sm:w-32 h-8 sm:h-9 rounded-lg sm:rounded-xl border px-2 text-center font-mono text-[11px] sm:text-xs font-semibold outline-none focus:ring-2 focus:ring-emerald-500 ${theme.inputBg}`}
              />
              <button
                type="submit"
                aria-label="Go to Mushaf page"
                className="h-8 sm:h-9 shrink-0 rounded-lg sm:rounded-xl bg-emerald-500 px-2 sm:px-3 text-[11px] sm:text-xs font-semibold text-white hover:bg-emerald-400"
              >
                Go
              </button>
            </form>

            <button
              type="button"
              onClick={onOpenMenu}
              aria-label="Open reader settings three-dot menu"
              className={`inline-flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg sm:rounded-xl border ${theme.pillBg} hover:border-emerald-400`}
            >
              <MoreVertical className="h-4 w-4" />
            </button>
          </div>

          {/* ROW 2 — Reading & Page Controls: Text Zoom (-/+), Bookmark Page, Juz Jump */}
          <div
            data-testid="mushaf-panel-row-2"
            className="flex flex-nowrap items-center justify-between gap-1 sm:gap-2 pt-2 border-t border-emerald-500/20"
          >
            {/* Mushaf Page Text Zoom Decrease / Current / Increase */}
            <div
              className={`inline-flex h-8 sm:h-9 shrink-0 items-center rounded-lg sm:rounded-xl border px-0.5 ${theme.cardInnerBg}`}
              title="Mushaf text zoom"
            >
              <button
                type="button"
                aria-label="Zoom out Mushaf page"
                onClick={() =>
                  onZoomChange(Math.max(0.8, Number((mushafZoom - 0.1).toFixed(1))))
                }
                className="inline-flex h-7 w-6 sm:w-7 items-center justify-center rounded-md hover:bg-emerald-500/20"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span
                data-testid="mushaf-zoom-value"
                className="px-1 font-mono text-[11px] sm:text-xs font-bold whitespace-nowrap"
              >
                {Math.round(mushafZoom * 100)}%
              </span>
              <button
                type="button"
                aria-label="Zoom in Mushaf page"
                onClick={() =>
                  onZoomChange(Math.min(1.6, Number((mushafZoom + 0.1).toFixed(1))))
                }
                className="inline-flex h-7 w-6 sm:w-7 items-center justify-center rounded-md hover:bg-emerald-500/20"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Bookmark Page Toggle */}
            <button
              type="button"
              onClick={() =>
                onToggleBookmarkPage(
                  pageNumber,
                  `Juz ${pageData?.juzNumber ?? 1} · ${pageSurahsLabel}`
                )
              }
              aria-label={isBookmarked ? 'Remove page bookmark' : 'Bookmark this Mushaf page'}
              className={`inline-flex h-8 sm:h-9 shrink-0 items-center gap-1 rounded-lg sm:rounded-xl border px-2 sm:px-3 text-[11px] sm:text-xs font-semibold transition-colors ${
                isBookmarked
                  ? 'bg-emerald-500 border-emerald-400 text-white'
                  : `${theme.pillBg} hover:border-emerald-400`
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 shrink-0 ${isBookmarked ? 'fill-current' : ''}`} />
              <span>{isBookmarked ? 'Saved' : 'Bookmark'}</span>
            </button>

            {/* Juz Jump Selector */}
            <select
              aria-label="Jump to Juz in Mushaf"
              value={pageData?.juzNumber ?? 1}
              onChange={(e) => {
                const j = JUZ_DATA.find((item) => item.juzNumber === Number(e.target.value));
                if (j) onChangePage(j.indopakPage);
              }}
              className={`h-8 sm:h-9 min-w-0 flex-1 sm:flex-none sm:w-44 rounded-lg sm:rounded-xl border px-1.5 sm:px-2.5 text-[11px] sm:text-xs font-semibold outline-none truncate ${theme.inputBg}`}
            >
              {JUZ_DATA.map((j) => (
                <option key={j.juzNumber} value={j.juzNumber}>
                  Juz {j.juzNumber} (p.{j.indopakPage})
                </option>
              ))}
            </select>
          </div>

          {/* First-Time Dismissible Instructional Message (Green + Gold Compact Callout) */}
          {showReciteHint && (
            <div
              data-testid="mushaf-recite-hint"
              role="status"
              className={`flex items-center justify-between gap-2 rounded-xl border border-amber-500/45 px-2.5 py-1.5 text-[11px] sm:text-xs ${theme.cardInnerBg}`}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <Sparkles className={`h-3.5 w-3.5 shrink-0 ${theme.goldText}`} />
                <span className={`font-medium ${theme.textPrimary}`}>
                  Tap any Ayah on the page to recite
                </span>
              </span>
              <button
                type="button"
                onClick={onDismissReciteHint}
                aria-label="Dismiss recitation hint"
                title="Dismiss"
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border ${theme.pillBg} hover:border-amber-400 transition-colors`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
