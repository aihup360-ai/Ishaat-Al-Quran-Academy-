import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ArrowLeft,
  BookOpen,
  Download,
  Eraser,
  Highlighter,
  Maximize2,
  Mic,
  MicOff,
  MonitorUp,
  PenLine,
  PhoneOff,
  RefreshCw,
  Send,
  Square,
  Type,
  UserCheck,
  Video,
  VideoOff,
  Volume2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiRequest, getAuthHeaders } from '../api';
import type { AuthUser, ClassSessionRecord } from '../shared/types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface BookItem {
  id: number;
  subject_id: number;
  subject_name: string;
  title: string;
  description: string;
  page_count: number;
}

interface AnnotationStroke {
  tool: 'pen' | 'highlighter' | 'line' | 'rect' | 'text';
  color: string;
  width: number;
  points?: { x: number; y: number }[];
  text?: string;
  x?: number;
  y?: number;
}

interface QuranReadingClassroomProps {
  user: AuthUser;
  books: BookItem[];
  assignedStudents?: { studentId: number; fullName: string }[];
  lessons?: {
    id: number;
    lesson_title: string;
    sabaq: string;
    sabqi: string;
    manzil: string;
    teacher_notes: string;
    current_page: number;
    book_title?: string;
    subject_name?: string;
  }[];
  onBack: () => void;
  onOpenQuranReader: () => void;
}

export const QuranReadingClassroom: React.FC<QuranReadingClassroomProps> = ({
  user,
  books,
  assignedStudents = [],
  lessons = [],
  onBack,
  onOpenQuranReader,
}) => {
  const [selectedBookId, setSelectedBookId] = useState<number>(books[0]?.id ?? 1);
  const [selectedStudentId, setSelectedStudentId] = useState<number>(
    user.studentId ?? assignedStudents[0]?.studentId ?? 1
  );
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [zoom, setZoom] = useState<number>(100);
  const [sessionDate, setSessionDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );

  // Canvas annotation tools
  const [tool, setTool] = useState<'pen' | 'highlighter' | 'eraser' | 'line' | 'rect' | 'text'>('pen');
  const [color, setColor] = useState<string>('#065f46');
  const [strokes, setStrokes] = useState<AnnotationStroke[]>([]);
  const [teacherNote, setTeacherNote] = useState('');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [pdfPagesCount, setPdfPagesCount] = useState<number>(books[0]?.page_count ?? 1);
  const [pdfLoading, setPdfLoading] = useState<boolean>(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfVersion, setPdfVersion] = useState<number>(0);
  const [pendingTextPt, setPendingTextPt] = useState<{ x: number; y: number } | null>(null);
  const [pendingTextLabel, setPendingTextLabel] = useState('');

  const currentStrokeRef = useRef<AnnotationStroke | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const pdfLoadingTaskRef = useRef<pdfjsLib.PDFDocumentLoadingTask | null>(null);
  const pdfRenderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  const selectedBook = books.find((b) => b.id === selectedBookId) ?? books[0];

  useEffect(() => {
    if (!selectedBook) return;
    let cancelled = false;
    const abortController = new AbortController();

    setPdfLoading(true);
    setPdfError(null);

    async function loadPdf() {
      try {
        const res = await fetch(`/api/books/${selectedBook!.id}/file`, {
          credentials: 'include',
          headers: getAuthHeaders(),
          signal: abortController.signal,
        });
        if (!res.ok) {
          throw new Error(`Unable to load PDF (${res.status}).`);
        }
        const buffer = await res.arrayBuffer();
        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        if (pdfLoadingTaskRef.current) {
          await pdfLoadingTaskRef.current.destroy().catch(() => {});
        }
        pdfLoadingTaskRef.current = loadingTask;
        const doc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy().catch(() => {});
          return;
        }
        if (pdfDocRef.current && pdfDocRef.current !== doc) {
          await pdfDocRef.current.cleanup().catch(() => {});
        }
        pdfDocRef.current = doc;
        setPdfPagesCount(doc.numPages || selectedBook!.page_count || 1);
        setPageNumber((p) => Math.min(Math.max(1, p), doc.numPages || 1));
        setPdfVersion((v) => v + 1);
      } catch (err) {
        if (!cancelled && (err as Error).name !== 'AbortError') {
          setPdfError((err as Error).message || 'Could not render PDF.');
        }
      } finally {
        if (!cancelled) setPdfLoading(false);
      }
    }

    void loadPdf();

    return () => {
      cancelled = true;
      abortController.abort();
      if (pdfRenderTaskRef.current) {
        pdfRenderTaskRef.current.cancel();
        pdfRenderTaskRef.current = null;
      }
    };
  }, [selectedBook?.id]);

  useEffect(() => {
    return () => {
      if (pdfLoadingTaskRef.current) {
        void pdfLoadingTaskRef.current.destroy().catch(() => {});
        pdfLoadingTaskRef.current = null;
      }
      pdfDocRef.current = null;
    };
  }, []);

  useEffect(() => {
    const doc = pdfDocRef.current;
    const pdfCanvas = pdfCanvasRef.current;
    if (!doc || !pdfCanvas) return;

    let cancelled = false;

    async function renderPdfPage() {
      if (pdfRenderTaskRef.current) {
        try {
          pdfRenderTaskRef.current.cancel();
        } catch {
          // Ignore cancel error
        }
      }
      const targetPage = Math.min(Math.max(1, pageNumber), doc!.numPages || 1);
      const page = await doc!.getPage(targetPage);
      if (cancelled) return;

      const baseViewport = page.getViewport({ scale: 1 });
      const targetWidth = 900 * (zoom / 100);
      const scale = targetWidth / baseViewport.width;
      const viewport = page.getViewport({ scale });

      const ctx = pdfCanvas!.getContext('2d');
      if (!ctx) return;

      pdfCanvas!.width = Math.ceil(viewport.width);
      pdfCanvas!.height = Math.ceil(viewport.height);

      const task = page.render({
        canvasContext: ctx,
        canvas: pdfCanvas!,
        viewport,
      });
      pdfRenderTaskRef.current = task;
      try {
        await task.promise;
      } catch (err) {
        if ((err as { name?: string })?.name !== 'RenderingCancelledException') {
          setPdfError('Failed to draw PDF page.');
        }
      }
    }

    void renderPdfPage();

    return () => {
      cancelled = true;
      if (pdfRenderTaskRef.current) {
        pdfRenderTaskRef.current.cancel();
      }
    };
  }, [pdfVersion, pageNumber, zoom]);

  useEffect(() => {
    if (!selectedBook) return;
    apiRequest<{
      annotation: { annotations_json: string; teacher_review_note?: string } | null;
    }>(
      `/api/books/${selectedBook.id}/annotations?studentId=${selectedStudentId}&pageNumber=${pageNumber}&sessionDate=${sessionDate}`
    )
      .then((res) => {
        if (res.annotation?.annotations_json) {
          setStrokes(JSON.parse(res.annotation.annotations_json));
          setTeacherNote(res.annotation.teacher_review_note || '');
        } else {
          setStrokes([]);
          setTeacherNote('');
        }
      })
      .catch(() => setStrokes([]));
  }, [selectedBook?.id, selectedStudentId, pageNumber, sessionDate]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (const s of strokes) {
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (s.tool === 'highlighter') {
        ctx.globalAlpha = 0.28;
      }

      if ((s.tool === 'pen' || s.tool === 'highlighter') && s.points && s.points.length > 0) {
        ctx.beginPath();
        ctx.moveTo(s.points[0].x, s.points[0].y);
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i].x, s.points[i].y);
        }
        ctx.stroke();
      } else if (s.tool === 'line' && s.points && s.points.length >= 2) {
        const start = s.points[0];
        const end = s.points[s.points.length - 1];
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();
      } else if (s.tool === 'rect' && s.points && s.points.length >= 2) {
        const start = s.points[0];
        const end = s.points[s.points.length - 1];
        ctx.strokeRect(start.x, start.y, end.x - start.x, end.y - start.y);
      } else if (s.tool === 'text' && s.text && s.x !== undefined && s.y !== undefined) {
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText(s.text, s.x, s.y);
      }
      ctx.restore();
    }
  }, [strokes]);

  function getCanvasCoords(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const pt = getCanvasCoords(e);
    if (tool === 'eraser') {
      setStrokes((prev) =>
        prev.filter((s) => {
          if (s.x !== undefined && s.y !== undefined) {
            return Math.hypot(s.x - pt.x, s.y - pt.y) > 24;
          }
          return !s.points?.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < 18);
        })
      );
      return;
    }

    if (tool === 'text') {
      setPendingTextPt(pt);
      setPendingTextLabel('');
      return;
    }

    setDrawing(true);
    const stroke: AnnotationStroke = {
      tool,
      color,
      width: tool === 'highlighter' ? 16 : 3,
      points: [pt],
    };
    currentStrokeRef.current = stroke;
    setStrokes((prev) => [...prev, stroke]);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing || !currentStrokeRef.current) return;
    const pt = getCanvasCoords(e);
    const cur = currentStrokeRef.current;
    if (cur.tool === 'line' || cur.tool === 'rect') {
      cur.points = [cur.points![0], pt];
    } else {
      cur.points = [...(cur.points || []), pt];
    }
    setStrokes((prev) => [...prev.slice(0, -1), { ...cur }]);
  }

  function handlePointerUp() {
    setDrawing(false);
    currentStrokeRef.current = null;
  }

  async function saveAnnotations() {
    if (!selectedBook) return;
    try {
      await apiRequest(`/api/books/${selectedBook.id}/annotations`, {
        method: 'POST',
        body: JSON.stringify({
          studentId: selectedStudentId,
          subjectId: selectedBook.subject_id,
          pageNumber,
          sessionDate,
          annotationsJson: strokes,
          teacherReviewNote: teacherNote,
        }),
      });
      setSaveMessage(
        `Saved ${strokes.length} annotation(s) for Page ${pageNumber} (${sessionDate}).`
      );
    } catch (err) {
      setSaveMessage((err as Error).message);
    }
  }

  return (
    <section className="mx-auto max-w-[1400px] min-w-0 w-full px-3 py-4 sm:px-6 sm:py-5 pb-safe pt-safe space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-3.5 dark:border-emerald-950">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold hover:bg-stone-100 dark:border-emerald-800 dark:hover:bg-emerald-950"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Dashboard
          </button>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-400 truncate">
              Dedicated Reading Workspace
            </p>
            <h1 className="font-display text-lg sm:text-2xl font-bold text-stone-900 dark:text-stone-50 truncate">
              Quran & Book Reading Classroom
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenQuranReader}
          className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
        >
          <BookOpen className="h-4 w-4 shrink-0" />
          <span>Holy Quran Reader</span>
        </button>
      </div>

      {/* Controls Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-stone-200 bg-white p-4 dark:border-emerald-950 dark:bg-[#101C18] md:grid-cols-5">
        <div className="md:col-span-2">
          <label className="block text-[11px] font-semibold text-stone-500">
            Book / Subject PDF
          </label>
          <select
            value={selectedBook?.id ?? ''}
            onChange={(e) => {
              setSelectedBookId(Number(e.target.value));
              setPageNumber(1);
            }}
            className="mt-1 w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
          >
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                [{b.subject_name}] {b.title} ({b.page_count} pages)
              </option>
            ))}
          </select>
        </div>

        {assignedStudents.length > 0 && (
          <div>
            <label className="block text-[11px] font-semibold text-stone-500">
              Student Workspace
            </label>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            >
              {assignedStudents.map((st) => (
                <option key={st.studentId} value={st.studentId}>
                  {st.fullName}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-[11px] font-semibold text-stone-500">
            Page & Zoom
          </label>
          <div className="mt-1 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
              className="rounded border border-stone-200 px-2 py-1.5 text-xs dark:border-emerald-900"
            >
              Prev
            </button>
            <input
              type="number"
              min={1}
              max={pdfPagesCount}
              value={pageNumber}
              onChange={(e) =>
                setPageNumber(Math.min(pdfPagesCount, Math.max(1, Number(e.target.value))))
              }
              aria-label="Page number"
              className="w-14 rounded border border-stone-200 px-2 py-1.5 text-center text-xs font-mono-tabular dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            <button
              type="button"
              onClick={() => setPageNumber((p) => Math.min(pdfPagesCount, p + 1))}
              className="rounded border border-stone-200 px-2 py-1.5 text-xs dark:border-emerald-900"
            >
              Next
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(80, z - 15))}
              aria-label="Zoom out"
              className="rounded border border-stone-200 p-1.5 dark:border-emerald-900"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(150, z + 15))}
              aria-label="Zoom in"
              className="rounded border border-stone-200 p-1.5 dark:border-emerald-900"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-stone-500">
            Session Date
          </label>
          <input
            type="date"
            value={sessionDate}
            onChange={(e) => setSessionDate(e.target.value)}
            className="mt-1 w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
          />
        </div>
      </div>

      {/* Annotation Toolbar + PDF/Canvas Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-9 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 dark:border-emerald-950 dark:bg-[#101C18]">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'pen', label: 'Pen', icon: PenLine },
                  { id: 'highlighter', label: 'Highlighter', icon: Highlighter },
                  { id: 'line', label: 'Underline', icon: Maximize2 },
                  { id: 'rect', label: 'Box', icon: Square },
                  { id: 'text', label: 'Text', icon: Type },
                  { id: 'eraser', label: 'Eraser', icon: Eraser },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTool(item.id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                    tool === item.id
                      ? 'bg-emerald-800 text-white'
                      : 'border border-stone-200 text-stone-700 hover:bg-stone-50 dark:border-emerald-900 dark:text-stone-300'
                  }`}
                >
                  <item.icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              ))}
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                aria-label="Annotation color"
                className="h-8 w-8 cursor-pointer rounded border border-stone-200 bg-transparent p-0.5"
              />
            </div>

            <div className="flex items-center gap-2">
              {selectedBook && (
                <a
                  href={`/api/books/${selectedBook.id}/file`}
                  download
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-emerald-800 dark:text-stone-200"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download PDF
                </a>
              )}
              <button
                type="button"
                onClick={() => setStrokes([])}
                className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-emerald-800 dark:text-stone-200"
              >
                Clear Page
              </button>
              <button
                type="button"
                onClick={saveAnnotations}
                className="rounded-lg bg-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
              >
                Save Annotations
              </button>
            </div>
          </div>

          {pendingTextPt && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs dark:border-emerald-800 dark:bg-emerald-950/50">
              <input
                value={pendingTextLabel}
                onChange={(e) => setPendingTextLabel(e.target.value)}
                placeholder="Enter Tajweed/lesson annotation text..."
                className="flex-1 rounded border border-stone-300 bg-white px-2.5 py-1 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
              />
              <button
                type="button"
                onClick={() => {
                  if (pendingTextLabel.trim()) {
                    setStrokes((prev) => [
                      ...prev,
                      {
                        tool: 'text',
                        color,
                        width: 2,
                        text: pendingTextLabel.trim(),
                        x: pendingTextPt.x,
                        y: pendingTextPt.y,
                      },
                    ]);
                  }
                  setPendingTextPt(null);
                  setPendingTextLabel('');
                }}
                className="rounded bg-emerald-800 px-3 py-1 font-semibold text-white"
              >
                Place Text
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingTextPt(null);
                  setPendingTextLabel('');
                }}
                className="rounded border border-stone-300 px-2.5 py-1 font-semibold"
              >
                Cancel
              </button>
            </div>
          )}

          {saveMessage && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
              {saveMessage}
            </div>
          )}

          <div className="relative overflow-auto rounded-xl border border-stone-200 bg-stone-100 p-2 sm:p-4 dark:border-emerald-950 dark:bg-[#0B1210]">
            <div
              style={{ width: `${zoom}%` }}
              className="relative mx-auto min-h-[360px] sm:min-h-[560px] bg-white shadow-sm rounded-lg overflow-hidden"
            >
              {selectedBook ? (
                <>
                  <canvas
                    ref={pdfCanvasRef}
                    data-testid="reading-pdf-canvas"
                    className="block w-full h-auto bg-white"
                  />
                  {pdfLoading && (
                    <div className="absolute inset-0 flex items-center justify-center bg-white/80 text-xs font-medium text-stone-600">
                      Rendering PDF page {pageNumber} of {pdfPagesCount}...
                    </div>
                  )}
                  {pdfError && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white p-6 text-center text-sm text-red-700">
                      <p>{pdfError}</p>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex h-[580px] items-center justify-center text-sm text-stone-500">
                  No published PDF books found.
                </div>
              )}

              <canvas
                ref={canvasRef}
                data-testid="reading-annotation-canvas"
                width={900}
                height={1165}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
              />
            </div>
            <p className="mt-2 text-xs text-stone-500">
              Page {pageNumber} of {pdfPagesCount} · Annotations drawn on the canvas are stored per Student, Subject, Book, Page {pageNumber}, and Date ({sessionDate}).
            </p>
          </div>
        </div>

        {/* Right Panel: Teacher Review Note & Recent Lesson Context */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-emerald-950 dark:bg-[#101C18]">
            <h2 className="font-display text-sm font-bold text-stone-900 dark:text-stone-100">
              Page {pageNumber} Lesson Note
            </h2>
            <textarea
              rows={4}
              value={teacherNote}
              onChange={(e) => setTeacherNote(e.target.value)}
              readOnly={user.activeMode === 'student'}
              placeholder="Tajweed makharij note or practice reminder..."
              className="mt-2 w-full rounded-lg border border-stone-200 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            {user.activeMode !== 'student' && (
              <button
                type="button"
                onClick={saveAnnotations}
                className="mt-2 w-full rounded-lg bg-emerald-800 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
              >
                Save Note & Strokes
              </button>
            )}
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-emerald-950 dark:bg-[#101C18]">
            <h2 className="font-display text-sm font-bold text-stone-900 dark:text-stone-100">
              Recent Lesson Records
            </h2>
            <div className="mt-3 space-y-3">
              {lessons.slice(0, 4).map((l) => (
                <div
                  key={l.id}
                  className="rounded-lg border border-stone-100 bg-stone-50 p-3 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
                >
                  <p className="font-semibold text-stone-900 dark:text-stone-100">
                    {l.lesson_title}
                  </p>
                  {l.sabaq && (
                    <p className="mt-1 text-stone-600 dark:text-stone-400">
                      Sabaq: {l.sabaq}
                    </p>
                  )}
                  {l.teacher_notes && (
                    <p className="mt-1 text-stone-500">{l.teacher_notes}</p>
                  )}
                </div>
              ))}
              {lessons.length === 0 && (
                <p className="text-xs text-stone-500">No lesson logs recorded yet.</p>
              )}
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
};

interface LiveOnlineClassroomProps {
  user: AuthUser;
  classSessionId: number | null;
  availableClasses: ClassSessionRecord[];
  onSelectClass: (id: number) => void;
  onBack: () => void;
  onOpenReadingClassroom: () => void;
}

export const LiveOnlineClassroom: React.FC<LiveOnlineClassroomProps> = ({
  user,
  classSessionId,
  availableClasses,
  onSelectClass,
  onBack,
  onOpenReadingClassroom,
}) => {
  const activeId = classSessionId ?? availableClasses[0]?.id ?? null;

  const [sessionDetail, setSessionDetail] = useState<Record<string, unknown> | null>(null);
  const [turnConfigured, setTurnConfigured] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<
    'Connecting' | 'Waiting Room' | 'Ready / Connected' | 'Disconnected'
  >('Connecting');
  const [waitingAdmitted, setWaitingAdmitted] = useState(user.activeMode !== 'student');
  const [camEnabled, setCamEnabled] = useState(false);
  const [micEnabled, setMicEnabled] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [speakerVolume, setSpeakerVolume] = useState(80);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [peers, setPeers] = useState<{ userId: number; name: string; role: string }[]>([]);
  const [messages, setMessages] = useState<
    { id?: number; sender_name: string; message: string; created_at?: string }[]
  >([]);
  const [chatDraft, setChatDraft] = useState('');

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!activeId) return;
    let mounted = true;
    let heartbeatTimer: number | null = null;

    async function initRoom() {
      setConnectionStatus('Connecting');
      setMediaNotice(null);
      try {
        const data = await apiRequest<{
          session: Record<string, unknown>;
          messages: { id: number; sender_name: string; message: string; created_at: string }[];
          iceServers: RTCIceServer[];
          turnConfigured: boolean;
        }>(`/api/classroom/${activeId}`);
        if (!mounted) return;
        setSessionDetail(data.session);
        setMessages(data.messages);
        setTurnConfigured(data.turnConfigured);
        iceServersRef.current = data.iceServers;

        // Record authoritative server-side classroom join evidence (enforces +-15m schedule window)
        const presenceRes = await apiRequest<{ session: Record<string, unknown> }>(
          `/api/classroom/${activeId}/presence`,
          {
            method: 'POST',
            body: JSON.stringify({ action: 'join' }),
          }
        );
        if (!mounted) return;
        setSessionDetail((prev) => ({ ...prev, ...presenceRes.session }));

        // Heartbeat every 15s to accumulate genuine presence duration on the server
        heartbeatTimer = window.setInterval(() => {
          void apiRequest<{ session: Record<string, unknown> }>(
            `/api/classroom/${activeId}/presence`,
            {
              method: 'POST',
              body: JSON.stringify({ action: 'heartbeat' }),
            }
          )
            .then((hb) => {
              if (mounted) setSessionDetail((prev) => ({ ...prev, ...hb.session }));
            })
            .catch(() => {});
        }, 15_000);

        connectWebSocket(activeId!);
      } catch (err) {
        if (mounted) {
          setConnectionStatus('Disconnected');
          setMediaNotice((err as Error).message);
        }
      }
    }

    void initRoom();

    return () => {
      mounted = false;
      if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
      void apiRequest(`/api/classroom/${activeId}/presence`, {
        method: 'POST',
        body: JSON.stringify({ action: 'leave' }),
      }).catch(() => {});
      wsRef.current?.close();
      pcRef.current?.close();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [activeId]);

  function connectWebSocket(roomId: number) {
    wsRef.current?.close();
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/classroom`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'join',
          roomId: `class-${roomId}`,
          userId: user.id,
          name: user.fullName,
          role: user.activeMode,
        })
      );
      setConnectionStatus(user.activeMode === 'student' && !waitingAdmitted ? 'Waiting Room' : 'Ready / Connected');
    };

    ws.onmessage = async (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'peers') {
          setPeers(msg.peers || []);
        } else if (msg.type === 'admit') {
          setWaitingAdmitted(true);
          setConnectionStatus('Ready / Connected');
        } else if (msg.type === 'chat') {
          setMessages((prev) => [
            ...prev,
            { sender_name: msg.senderName, message: msg.text },
          ]);
        } else if (msg.type === 'offer' && msg.payload) {
          await ensurePeerConnection();
          await pcRef.current!.setRemoteDescription(new RTCSessionDescription(msg.payload));
          const answer = await pcRef.current!.createAnswer();
          await pcRef.current!.setLocalDescription(answer);
          ws.send(JSON.stringify({ type: 'answer', payload: answer }));
        } else if (msg.type === 'answer' && msg.payload) {
          await pcRef.current?.setRemoteDescription(new RTCSessionDescription(msg.payload));
        } else if (msg.type === 'ice' && msg.payload) {
          await pcRef.current?.addIceCandidate(new RTCIceCandidate(msg.payload));
        }
      } catch {
        // Ignore transient signaling errors
      }
    };

    ws.onclose = () => {
      setConnectionStatus('Disconnected');
    };
  }

  async function ensurePeerConnection() {
    if (pcRef.current) return pcRef.current;
    const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
    pc.onicecandidate = (e) => {
      if (e.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'ice', payload: e.candidate }));
      }
    };
    pc.ontrack = (e) => {
      if (remoteVideoRef.current && e.streams[0]) {
        remoteVideoRef.current.srcObject = e.streams[0];
        remoteVideoRef.current.volume = speakerVolume / 100;
      }
    };
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => pc.addTrack(t, localStreamRef.current!));
    }
    pcRef.current = pc;
    return pc;
  }

  async function toggleCameraOrMic(kind: 'video' | 'audio') {
    setMediaNotice(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaNotice('Camera/Microphone API is unavailable in this browser context.');
      return;
    }
    try {
      if (!localStreamRef.current) {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });
        localStreamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        setCamEnabled(true);
        setMicEnabled(true);
        const pc = await ensurePeerConnection();
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        wsRef.current?.send(JSON.stringify({ type: 'offer', payload: offer }));
        return;
      }

      if (kind === 'video') {
        const next = !camEnabled;
        localStreamRef.current.getVideoTracks().forEach((t) => (t.enabled = next));
        setCamEnabled(next);
      } else {
        const next = !micEnabled;
        localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = next));
        setMicEnabled(next);
      }
    } catch {
      setMediaNotice(
        'Camera or microphone permission was denied or no hardware device is attached. Text chat and presence logging continue normally.'
      );
    }
  }

  async function toggleScreenShare() {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMediaNotice('Screen sharing is not supported in this browser.');
      return;
    }
    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      setScreenSharing(true);
      if (localVideoRef.current) localVideoRef.current.srcObject = screenStream;
      screenStream.getVideoTracks()[0].onended = () => {
        setScreenSharing(false);
        if (localVideoRef.current && localStreamRef.current) {
          localVideoRef.current.srcObject = localStreamRef.current;
        }
      };
    } catch {
      setMediaNotice('Screen share cancelled.');
    }
  }

  function playSpeakerTest() {
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 528;
      gain.gain.value = (speakerVolume / 100) * 0.12;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      setTimeout(() => {
        osc.stop();
        void ctx.close();
      }, 280);
      setMediaNotice('Speaker test tone played.');
    } catch {
      setMediaNotice('Unable to play audio test tone.');
    }
  }

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatDraft.trim() || !activeId) return;
    const text = chatDraft.trim();
    setChatDraft('');
    setMessages((prev) => [...prev, { sender_name: user.fullName, message: text }]);
    wsRef.current?.send(
      JSON.stringify({ type: 'chat', senderName: user.fullName, text })
    );
    await apiRequest(`/api/classroom/${activeId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ message: text }),
    }).catch(() => {});
  }

  function formatTimer(sec: number) {
    const mm = String(Math.floor(sec / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  return (
    <section className="mx-auto w-full min-w-0 max-w-[1400px] px-3 py-4 sm:px-6 sm:py-5 pt-safe pb-safe space-y-4 sm:space-y-5">
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 border-b border-stone-200 pb-4 dark:border-emerald-950">
        <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold hover:bg-stone-100 dark:border-emerald-800 dark:hover:bg-emerald-950"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Dashboard
          </button>
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-emerald-800 dark:text-emerald-400">
              WebRTC Live Classroom · Auto Attendance
            </p>
            <h1 className="font-display text-lg sm:text-2xl font-bold text-stone-900 dark:text-stone-50 truncate">
              Live Online Classroom {activeId ? `(#${activeId})` : ''}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {availableClasses.length > 0 && (
            <select
              value={activeId ?? ''}
              onChange={(e) => onSelectClass(Number(e.target.value))}
              aria-label="Select class session"
              className="w-full sm:w-auto max-w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#101C18]"
            >
              {availableClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.id} {c.subjectName} — {c.studentName} / {c.teacherName}
                </option>
              ))}
            </select>
          )}
          <span className="font-mono-tabular rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-semibold dark:border-emerald-900 dark:bg-[#101C18]">
            {connectionStatus} · {formatTimer(elapsedSeconds)}
          </span>
          <button
            type="button"
            onClick={onOpenReadingClassroom}
            className="rounded-lg border border-emerald-700 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:text-emerald-300"
          >
            Reading Classroom
          </button>
        </div>
      </div>

      {/* Attendance Evidence Bar */}
      {sessionDetail && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
          <div>
            <strong>Server Attendance Evidence:</strong>{' '}
            Teacher Join: {sessionDetail.teacher_join_time ? new Date(String(sessionDetail.teacher_join_time)).toLocaleTimeString() : 'Not joined yet'} ·{' '}
            Student Join: {sessionDetail.student_join_time ? new Date(String(sessionDetail.student_join_time)).toLocaleTimeString() : 'Not joined yet'}
          </div>
          <div className="text-stone-600 dark:text-stone-300">
            {turnConfigured
              ? 'STUN + TURN relay configured'
              : 'Peer-to-peer STUN active (configure WEBRTC_TURN_URL in .env for restrictive firewalls)'}
          </div>
        </div>
      )}

      {mediaNotice && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          {mediaNotice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Video Stage */}
        <div className="lg:col-span-8 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="relative aspect-video overflow-hidden rounded-xl border border-stone-200 bg-stone-950 dark:border-emerald-900">
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="h-full w-full object-cover"
              />
              <div className="absolute bottom-3 left-3 rounded bg-black/70 px-2.5 py-1 text-xs text-white">
                Remote Participant ({peers.filter((p) => p.userId !== user.id).length > 0 ? peers.filter((p) => p.userId !== user.id).map((p) => p.name).join(', ') : 'Waiting for participant'})
              </div>
            </div>

            <div className="relative aspect-video overflow-hidden rounded-xl border border-stone-200 bg-stone-900 dark:border-emerald-900">
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="h-full w-full object-cover"
              />
              <div className="absolute bottom-3 left-3 rounded bg-black/70 px-2.5 py-1 text-xs text-white">
                You ({user.fullName} · {user.activeMode}) {screenSharing ? '· Screen Sharing' : ''}
              </div>
            </div>
          </div>

          {/* Media & Waiting Room Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4 dark:border-emerald-950 dark:bg-[#101C18]">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void toggleCameraOrMic('video')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
                  camEnabled
                    ? 'bg-emerald-800 text-white'
                    : 'border border-stone-300 text-stone-700 dark:border-emerald-800 dark:text-stone-200'
                }`}
              >
                {camEnabled ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
                <span>{camEnabled ? 'Camera On' : 'Start Camera'}</span>
              </button>

              <button
                type="button"
                onClick={() => void toggleCameraOrMic('audio')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
                  micEnabled
                    ? 'bg-emerald-800 text-white'
                    : 'border border-stone-300 text-stone-700 dark:border-emerald-800 dark:text-stone-200'
                }`}
              >
                {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                <span>{micEnabled ? 'Mic Unmuted' : 'Mic Off'}</span>
              </button>

              <button
                type="button"
                onClick={() => void toggleScreenShare()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3.5 py-2 text-xs font-semibold text-stone-700 dark:border-emerald-800 dark:text-stone-200"
              >
                <MonitorUp className="h-4 w-4" />
                <span>Share Screen</span>
              </button>

              <button
                type="button"
                onClick={playSpeakerTest}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 dark:border-emerald-800 dark:text-stone-200"
              >
                <Volume2 className="h-4 w-4" />
                <span>Test Audio</span>
              </button>

              <input
                type="range"
                min={0}
                max={100}
                value={speakerVolume}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSpeakerVolume(val);
                  if (remoteVideoRef.current) remoteVideoRef.current.volume = val / 100;
                }}
                aria-label="Speaker volume"
                className="w-20"
              />
            </div>

            <div className="flex items-center gap-2">
              {user.activeMode !== 'student' && (
                <button
                  type="button"
                  onClick={() => wsRef.current?.send(JSON.stringify({ type: 'admit' }))}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300"
                >
                  <UserCheck className="h-4 w-4" />
                  <span>Admit Student</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => activeId && connectWebSocket(activeId)}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 dark:border-emerald-800 dark:text-stone-200"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Reconnect</span>
              </button>
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800"
              >
                <PhoneOff className="h-4 w-4" />
                <span>Leave Room</span>
              </button>
            </div>
          </div>
        </div>

        {/* Live Classroom Chat */}
        <aside className="lg:col-span-4 flex h-[340px] sm:h-[420px] lg:h-[480px] flex-col rounded-xl border border-stone-200 bg-white dark:border-emerald-950 dark:bg-[#101C18]">
          <div className="border-b border-stone-200 px-4 py-3 dark:border-emerald-950">
            <h2 className="font-display text-sm font-bold text-stone-900 dark:text-stone-100">
              In-Class Chat & Participants ({peers.length})
            </h2>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className="rounded-lg bg-stone-50 px-3 py-2 text-xs dark:bg-[#0B1210]"
              >
                <p className="font-semibold text-emerald-900 dark:text-emerald-300">
                  {m.sender_name}
                </p>
                <p className="mt-0.5 text-stone-700 dark:text-stone-200">{m.message}</p>
              </div>
            ))}
            {messages.length === 0 && (
              <p className="text-xs text-stone-500">
                Share Surahs, feedback, or notes during your session.
              </p>
            )}
          </div>

          <form
            onSubmit={sendChat}
            className="flex items-center gap-2 border-t border-stone-200 p-3 dark:border-emerald-950"
          >
            <input
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              placeholder="Message class..."
              className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            <button
              type="submit"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-800 text-white hover:bg-emerald-900"
              aria-label="Send class chat message"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </aside>
      </div>
    </section>
  );
};
