import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

/**
 * pdf.js calls `crypto.randomUUID`, but browsers only expose it in secure
 * contexts. Opening the dev server from a phone over the LAN (`http://192.168…`)
 * is an insecure context, so reading any PDF there threw
 * "crypto.randomUUID is not a function". `getRandomValues` is allowed in
 * insecure contexts, so build the v4 UUID from it.
 */
if (typeof crypto !== 'undefined' && typeof crypto.randomUUID !== 'function') {
  Object.defineProperty(crypto, 'randomUUID', {
    configurable: true,
    value: () => {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    },
  });
}

export type PdfText = {
  text: string;
  pages: number;
  characters: number;
};

/**
 * Reads the selectable text layer of a PDF in the browser. Digital PDFs are
 * fast and free to read this way, and the Edge Function never has to hold the
 * whole file in memory. Scanned PDFs return little or no text; callers fall
 * back to the vision model for those.
 */
export async function extractPdfTextFromFile(file: File): Promise<PdfText> {
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = getDocument({ data });
  const document = await loadingTask.promise;
  const pages = document.numPages;
  const chunks: string[] = [];
  try {
    for (let pageNumber = 1; pageNumber <= pages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const line = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (line) chunks.push(line);
      page.cleanup();
      // Keep the tab responsive on long documents.
      if (pageNumber % 20 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
  } finally {
    await loadingTask.destroy();
  }
  const text = chunks.join('\n\n');
  return { text, pages, characters: text.length };
}

/**
 * Scanned PDFs have no text layer AND can be too large to hand to the vision
 * model in one request. Render each page to a JPEG in the browser so the
 * existing image transcription path can read them, exactly like uploaded
 * page photos.
 */
export async function renderPdfPagesToImages(
  file: File,
  onPage?: (page: number, total: number) => void,
): Promise<string[]> {
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = getDocument({ data });
  const document = await loadingTask.promise;
  const images: string[] = [];
  try {
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1.6 });
      const canvas = window.document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      images.push(canvas.toDataURL('image/jpeg', 0.86).split(',')[1]);
      page.cleanup();
      onPage?.(pageNumber, document.numPages);
      // Keep the tab responsive across long scans.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  } finally {
    await loadingTask.destroy();
  }
  return images;
}
