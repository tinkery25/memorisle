/**
 * Upload rules shared by the upload page and its tests.
 *
 * The browser's `accept` attribute is only a hint: users can pick "All files"
 * in the dialog, and any extension can be renamed. Everything is therefore
 * re-checked from the bytes themselves. The bucket enforces the same MIME
 * allow-list server-side (010_upload_restrictions.sql), and the transcribe
 * function refuses types it cannot read.
 */

export const MAX_IMAGES = 6;
export const MAX_PDF = 1;
export const MAX_PDF_BYTES = 50 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const PDF_ACCEPT = 'application/pdf,.pdf';
export const IMAGE_ACCEPT = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.heic',
  '.heif',
].join(',');

export type StudyFileKind = 'pdf' | 'image';

export interface StudyFileType {
  kind: StudyFileKind;
  mime: string;
}

/** HEIF brands that carriers and phones actually emit. */
const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx']);
const HEIF_BRANDS = new Set(['mif1', 'msf1', 'heif', 'heim', 'heis']);

function ascii(bytes: Uint8Array, offset: number, length: number) {
  let text = '';
  for (let index = offset; index < offset + length && index < bytes.length; index += 1) {
    text += String.fromCharCode(bytes[index]);
  }
  return text;
}

function hasPdfHeader(bytes: Uint8Array) {
  // The spec wants %PDF- at byte 0, but some exporters pad the file with a
  // short preamble. Look through the first kilobyte rather than reject those.
  const last = Math.min(bytes.length, 1024) - 5;
  for (let index = 0; index <= last; index += 1) {
    if (
      bytes[index] === 0x25 &&
      bytes[index + 1] === 0x50 &&
      bytes[index + 2] === 0x44 &&
      bytes[index + 3] === 0x46 &&
      bytes[index + 4] === 0x2d
    ) {
      return true;
    }
  }
  return false;
}

function imageMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
    return 'image/webp';
  }
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === 'ftyp') {
    const brand = ascii(bytes, 8, 4);
    if (HEIC_BRANDS.has(brand)) return 'image/heic';
    if (HEIF_BRANDS.has(brand)) return 'image/heif';
  }
  return null;
}

/**
 * Identify a file from its first kilobyte. Returns null for anything that is
 * not a PDF, JPEG, PNG, WebP, HEIC or HEIF — including SVG, GIF, executables
 * renamed to `.pdf`, and empty files.
 */
export async function detectStudyFile(file: File): Promise<StudyFileType | null> {
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  if (hasPdfHeader(head)) return { kind: 'pdf', mime: 'application/pdf' };
  const mime = imageMime(head);
  return mime ? { kind: 'image', mime } : null;
}

export function formatMegabytes(bytes: number) {
  const megabytes = bytes / (1024 * 1024);
  return `${megabytes >= 10 ? Math.round(megabytes) : megabytes.toFixed(1)} MB`;
}
