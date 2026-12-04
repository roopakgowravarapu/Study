import JSZip from 'jszip';
import { jsPDF } from 'jspdf';

function extractSlideParagraphs(xmlText) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const paragraphs = Array.from(doc.getElementsByTagName('a:p'));
  const lines = [];

  for (const p of paragraphs) {
    const runs = Array.from(p.getElementsByTagName('a:t'));
    const text = runs
      .map((r) => r.textContent || '')
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) lines.push(text);
  }

  return lines;
}

function extractLegacyPptLines(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunks = [];

  // Extract UTF-16LE readable strings (common in PowerPoint 97-2003 TextCharsAtom)
  let current = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const code = bytes[i] | (bytes[i + 1] << 8);
    if ((code >= 32 && code <= 126) || code === 10 || code === 13) {
      current += String.fromCharCode(code);
    } else {
      if (current.trim().length >= 4) chunks.push(current.trim());
      current = '';
    }
  }
  if (current.trim().length >= 4) chunks.push(current.trim());

  const unique = [];
  const seen = new Set();
  for (const item of chunks) {
    const clean = item.replace(/\s+/g, ' ').trim();
    if (clean.length >= 4 && !seen.has(clean)) {
      seen.add(clean);
      unique.push(clean);
    }
  }
  return unique.length ? unique : ['Unable to extract text from this legacy .ppt binary file.'];
}

export async function convertPptUrlToPdf(signedUrl, originalFileName = 'presentation.pptx') {
  const response = await fetch(signedUrl);
  if (!response.ok) {
    throw new Error('Could not fetch presentation file for PDF conversion.');
  }
  const buffer = await response.arrayBuffer();
  const lower = originalFileName.toLowerCase();

  let slides = [];
  let isLegacy = false;

  if (lower.endsWith('.ppt') && !lower.endsWith('.pptx')) {
    isLegacy = true;
    const lines = extractLegacyPptLines(buffer);
    const perSlide = 12;
    for (let i = 0; i < lines.length; i += perSlide) {
      slides.push(lines.slice(i, i + perSlide));
    }
  } else {
    const zip = await JSZip.loadAsync(buffer);
    const slideFiles = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
        const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
        return na - nb;
      });

    if (slideFiles.length === 0) {
      throw new Error('No slides found inside this presentation.');
    }

    slides = await Promise.all(
      slideFiles.map(async (filePath) => {
        const xml = await zip.files[filePath].async('string');
        return extractSlideParagraphs(xml);
      })
    );
  }

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: [960, 540],
  });

  const baseName = originalFileName.replace(/\.(pptx?|ppt)$/i, '') || 'presentation';
  const totalSlides = slides.length;

  slides.forEach((lines, idx) => {
    if (idx > 0) doc.addPage([960, 540], 'landscape');

    // Clean slide background
    doc.setFillColor(250, 249, 246);
    doc.rect(0, 0, 960, 540, 'F');

    // Top accent bar
    doc.setFillColor(37, 99, 235);
    doc.rect(0, 0, 960, 8, 'F');

    // Slide header metadata
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(baseName, 48, 38);
    doc.text(`Slide ${idx + 1} of ${totalSlides}`, 912, 38, { align: 'right' });

    doc.setDrawColor(226, 232, 240);
    doc.line(48, 50, 912, 50);

    let y = 92;

    if (isLegacy && idx === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(10);
      doc.setTextColor(180, 83, 9);
      doc.text('Legacy .ppt text extraction (for full slide layout, use Office Viewer or .pptx).', 48, 72);
      y = 98;
    }

    if (lines.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(15);
      doc.setTextColor(148, 163, 184);
      doc.text('(Visual / image-only slide — open in Office Viewer for full graphics)', 48, 250);
    } else {
      const [title, ...body] = lines;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(22);
      doc.setTextColor(20, 22, 26);
      const wrappedTitle = doc.splitTextToSize(title, 864);
      doc.text(wrappedTitle, 48, y);
      y += wrappedTitle.length * 28 + 14;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(14);
      doc.setTextColor(51, 65, 85);

      for (const item of body) {
        if (y > 480) break;
        const wrapped = doc.splitTextToSize(`•  ${item}`, 848);
        doc.text(wrapped, 56, y);
        y += wrapped.length * 20 + 8;
      }
    }

    // Footer
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(148, 163, 184);
    doc.text('StudySpace • Converted PPT to PDF', 48, 514);
  });

  const blob = doc.output('blob');
  const blobUrl = URL.createObjectURL(blob);
  return {
    blob,
    blobUrl,
    fileName: `${baseName}.pdf`,
    slideCount: totalSlides,
  };
}
