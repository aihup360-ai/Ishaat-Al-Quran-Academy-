/**
 * Pure-Node minimal PDF 1.4 generator for built-in academy study books
 * and accurate PDF page count detection (matching /Type /Page objects).
 */
export function countPdfPages(buffer: Buffer): number {
  const text = buffer.toString('latin1');
  const matches = text.match(/\/Type\s*\/Page\b(?!s)/g);
  return matches ? Math.max(1, matches.length) : 1;
}

function escapePdfText(str: string): string {
  return str
    .replace(/\s*[—–]\s*/g, ' - ')
    .replace(/\s*·\s*/g, ' | ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export function generateAcademyBookPdf(
  title: string,
  subject: string,
  pages: { heading: string; lines: string[] }[]
): Buffer {
  const objects: string[] = [];
  const addObj = (body: string): number => {
    objects.push(body);
    return objects.length;
  };

  // 1: Catalog, 2: Pages (placeholder), 3: Font
  const catalogId = addObj('');
  const pagesId = addObj('');
  const fontId = addObj(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  );
  const boldFontId = addObj(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'
  );

  const pageIds: number[] = [];

  pages.forEach((p, idx) => {
    const streamLines: string[] = [
      'BT',
      `/F2 17 Tf`,
      `54 740 Td`,
      `(${escapePdfText(title)}) Tj`,
      `/F1 11 Tf`,
      `0 -22 Td`,
      `(${escapePdfText(`Ishaat Al Quran Academy | ${subject} | Page ${idx + 1} of ${pages.length}`)}) Tj`,
      `/F2 14 Tf`,
      `0 -36 Td`,
      `(${escapePdfText(p.heading)}) Tj`,
      `/F1 11 Tf`,
      `0 -12 Td`,
    ];

    for (const line of p.lines) {
      streamLines.push(`0 -18 Td`);
      streamLines.push(`(${escapePdfText(line)}) Tj`);
    }
    streamLines.push('ET');
    const streamContent = streamLines.join('\n');
    const contentId = addObj(
      `<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream`
    );
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R /F2 ${boldFontId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  });

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds
    .map((id) => `${id} 0 R`)
    .join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  objects.forEach((body, idx) => {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${idx + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}
