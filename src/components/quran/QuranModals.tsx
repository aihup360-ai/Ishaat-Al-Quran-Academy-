import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Loader2,
  NotebookPen,
  Search,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ALL_114_SURAHS } from '../../shared/quranMetadata';
import type {
  NoteRecord,
  QuranBookItem,
  QuranThemeClasses,
} from './QuranTypes';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface StudyNotesModalProps {
  open: boolean;
  onClose: () => void;
  theme: QuranThemeClasses;
  notes: NoteRecord[];
  initialDraft?: { surahNumber: number; ayahNumber: number; text: string } | null;
  onSaveNote: (surahNumber: number, ayahNumber: number, text: string) => Promise<void>;
  onDeleteNote: (id: number) => Promise<void>;
  onOpenSurahAyah: (surahNumber: number, ayahNumber: number) => void;
}

export const StudyNotesModal: React.FC<StudyNotesModalProps> = ({
  open,
  onClose,
  theme,
  notes,
  initialDraft,
  onSaveNote,
  onDeleteNote,
  onOpenSurahAyah,
}) => {
  const [search, setSearch] = useState('');
  const [surahNum, setSurahNum] = useState(1);
  const [ayahNum, setAyahNum] = useState(1);
  const [noteText, setNoteText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialDraft) {
      setSurahNum(initialDraft.surahNumber);
      setAyahNum(initialDraft.ayahNumber);
      setNoteText(initialDraft.text);
    }
  }, [initialDraft]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter((n) => {
      const sName = ALL_114_SURAHS[n.surah_number - 1]?.englishName?.toLowerCase() || '';
      return (
        n.note_text.toLowerCase().includes(q) ||
        `${n.surah_number}:${n.ayah_number}`.includes(q) ||
        sName.includes(q)
      );
    });
  }, [notes, search]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!noteText.trim()) return;
    setSaving(true);
    try {
      await onSaveNote(surahNum, ayahNum, noteText.trim());
      setNoteText('');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Study Notes">
      <div className="fixed inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div className={`relative z-10 flex max-h-[88dvh] w-full max-w-2xl flex-col rounded-2xl border shadow-2xl ${theme.cardBg}`}>
        <div className={`flex items-center justify-between border-b px-5 py-4 ${theme.cardBorder}`}>
          <div className="flex items-center gap-2">
            <NotebookPen className={`h-5 w-5 ${theme.goldText}`} />
            <h2 className="font-display text-lg font-bold">Personal Study Notes</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close study notes" className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${theme.pillBg}`}>
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <form onSubmit={handleSubmit} className={`rounded-xl border p-4 space-y-3 ${theme.cardInnerBg}`}>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-semibold">
                Surah
                <select
                  value={surahNum}
                  onChange={(e) => setSurahNum(Number(e.target.value))}
                  className={`mt-1 w-full rounded-lg border px-2.5 py-1.5 text-xs ${theme.inputBg}`}
                >
                  {ALL_114_SURAHS.map((s) => (
                    <option key={s.number} value={s.number}>
                      {s.number}. {s.englishName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold">
                Ayah Number
                <input
                  type="number"
                  min={1}
                  max={ALL_114_SURAHS[surahNum - 1]?.numberOfAyahs || 286}
                  value={ayahNum}
                  onChange={(e) => setAyahNum(Math.max(1, Number(e.target.value) || 1))}
                  className={`mt-1 w-full rounded-lg border px-2.5 py-1.5 text-xs ${theme.inputBg}`}
                />
              </label>
            </div>
            <textarea
              rows={3}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Write your reflection, Tajweed reminder, or lesson note for this Ayah..."
              className={`w-full rounded-xl border p-3 text-xs outline-none focus:ring-2 focus:ring-emerald-500 ${theme.inputBg}`}
            />
            <button
              type="submit"
              disabled={saving || !noteText.trim()}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Study Note'}
            </button>
          </form>

          <div className="relative">
            <Search className={`pointer-events-none absolute left-3 top-2.5 h-4 w-4 ${theme.textMuted}`} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search study notes..."
              className={`w-full rounded-xl border py-2 pl-9 pr-3 text-xs outline-none ${theme.inputBg}`}
            />
          </div>

          {filteredNotes.length === 0 ? (
            <p className={`py-6 text-center text-xs ${theme.textMuted}`}>
              No study notes saved yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {filteredNotes.map((n) => {
                const sName = ALL_114_SURAHS[n.surah_number - 1]?.englishName || `Surah ${n.surah_number}`;
                return (
                  <div key={n.id} className={`rounded-xl border p-3.5 ${theme.cardInnerBg}`}>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onOpenSurahAyah(n.surah_number, n.ayah_number);
                          onClose();
                        }}
                        className="text-xs font-bold text-emerald-400 hover:underline"
                      >
                        {sName} · {n.surah_number}:{n.ayah_number}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteNote(n.id)}
                        aria-label={`Delete note for ${n.surah_number}:${n.ayah_number}`}
                        className="rounded p-1 text-stone-400 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed whitespace-pre-wrap">{n.note_text}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface BooksPdfModalProps {
  open: boolean;
  onClose: () => void;
  theme: QuranThemeClasses;
  books: QuranBookItem[];
}

export const BooksPdfModal: React.FC<BooksPdfModalProps> = ({
  open,
  onClose,
  theme,
  books,
}) => {
  const [selectedBook, setSelectedBook] = useState<QuranBookItem | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const docRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  useEffect(() => {
    if (!open) {
      setSelectedBook(null);
      return;
    }
    if (books.length > 0 && !selectedBook) {
      setSelectedBook(books[0]);
    }
  }, [open, books]);

  useEffect(() => {
    if (!open || !selectedBook) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPageNumber(1);

    (async () => {
      try {
        const res = await fetch(`/api/books/${selectedBook.id}/file`, { credentials: 'include' });
        if (!res.ok) throw new Error('Unable to load book PDF.');
        const buf = await res.arrayBuffer();
        const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
        if (cancelled) return;
        docRef.current = doc;
        setTotalPages(doc.numPages || selectedBook.page_count || 1);
      } catch (err) {
        if (!cancelled) setError((err as Error).message || 'Could not load PDF.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, selectedBook?.id]);

  useEffect(() => {
    const doc = docRef.current;
    const canvas = canvasRef.current;
    if (!open || !doc || !canvas || loading) return;
    let cancelled = false;

    (async () => {
      const p = await doc.getPage(Math.min(Math.max(1, pageNumber), doc.numPages));
      if (cancelled) return;
      const base = p.getViewport({ scale: 1 });
      const scale = (680 * zoom) / base.width;
      const vp = p.getViewport({ scale });
      canvas.width = Math.ceil(vp.width);
      canvas.height = Math.ceil(vp.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      await p.render({ canvasContext: ctx, canvas, viewport: vp }).promise;
    })();

    return () => {
      cancelled = true;
    };
  }, [open, selectedBook?.id, pageNumber, zoom, loading]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Quran Books and PDFs">
      <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div className={`relative z-10 flex max-h-[90dvh] w-full max-w-4xl flex-col rounded-2xl border shadow-2xl ${theme.cardBg}`}>
        <div className={`flex items-center justify-between border-b px-5 py-3.5 ${theme.cardBorder}`}>
          <div className="flex items-center gap-2">
            <BookOpen className={`h-5 w-5 ${theme.goldText}`} />
            <h2 className="font-display text-lg font-bold">Quran Books & Study PDFs</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Books and PDFs" className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${theme.pillBg}`}>
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {books.length === 0 ? (
            <p className={`py-10 text-center text-sm ${theme.textMuted}`}>
              No published books or PDFs available yet.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {books.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBook(b)}
                    className={`rounded-xl border px-3.5 py-2 text-left text-xs font-semibold transition-colors ${
                      selectedBook?.id === b.id
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : theme.cardInnerBg
                    }`}
                  >
                    <div>{b.title}</div>
                    <div className="text-[10px] opacity-80">{b.subject_name} · {b.page_count}p</div>
                  </button>
                ))}
              </div>

              {selectedBook && (
                <div className={`rounded-xl border p-3.5 space-y-3 ${theme.cardInnerBg}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold">
                      {selectedBook.title} · Page {pageNumber} of {totalPages}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                        disabled={pageNumber <= 1}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border disabled:opacity-40 ${theme.pillBg}`}
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPageNumber((p) => Math.min(totalPages, p + 1))}
                        disabled={pageNumber >= totalPages}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border disabled:opacity-40 ${theme.pillBg}`}
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(1))))}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${theme.pillBg}`}
                      >
                        <ZoomOut className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.1).toFixed(1))))}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${theme.pillBg}`}
                      >
                        <ZoomIn className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {loading ? (
                    <div className="flex items-center justify-center py-16">
                      <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
                    </div>
                  ) : error ? (
                    <p className="py-8 text-center text-xs text-amber-400">{error}</p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl bg-white p-2 flex justify-center">
                      <canvas ref={canvasRef} className="max-w-full h-auto" />
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export const ReaderHelpModal: React.FC<{
  open: boolean;
  onClose: () => void;
  theme: QuranThemeClasses;
}> = ({ open, onClose, theme }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Quran Reader Help">
      <div className="fixed inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div className={`relative z-10 w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-4 ${theme.cardBg}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HelpCircle className={`h-5 w-5 ${theme.goldText}`} />
            <h2 className="font-display text-lg font-bold">Quran Reader Guide</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close reader guide" className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${theme.pillBg}`}>
            <X className="h-4 w-4" />
          </button>
        </div>
        <ul className={`space-y-2 text-xs leading-relaxed ${theme.textMuted}`}>
          <li>• <strong className={theme.textPrimary}>Live Audio Highlighting:</strong> The currently reciting Ayah highlights in <span className="text-blue-400 font-semibold">Blue</span>; finished Ayahs turn <span className="text-emerald-400 font-semibold">Green</span> so you never lose your spot.</li>
          <li>• <strong className={theme.textPrimary}>15-Line IndoPak Mushaf:</strong> Switch to Mushaf Page View (pages 1–610) at any time. Tap any verse inside the page to recite it immediately.</li>
          <li>• <strong className={theme.textPrimary}>Navigation Drawer:</strong> Use the upper-left drawer button to search all 114 Surahs, browse all 30 Juz, or jump directly via <code className="font-mono">Surah:Ayah</code> (e.g., <code className="font-mono">2:255</code>).</li>
          <li>• <strong className={theme.textPrimary}>Settings & Collections:</strong> Open the three-dot (<code className="font-mono">⋮</code>) menu for font sizing, zoom, card width, spacing, translation editions, repeat modes, and bookmark collections.</li>
        </ul>
      </div>
    </div>
  );
};
