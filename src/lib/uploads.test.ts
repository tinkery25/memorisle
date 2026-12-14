import assert from 'node:assert/strict';
import test from 'node:test';
import { detectStudyFile, formatMegabytes } from './uploads.ts';

function bytes(text: string) {
  return Array.from(new TextEncoder().encode(text));
}

function file(name: string, content: number[], type = '') {
  return new File([new Uint8Array(content)], name, { type });
}

test('a PDF is recognised from its header even with a short preamble', async () => {
  assert.deepEqual(await detectStudyFile(file('notes.pdf', bytes('\n%PDF-1.7\n'))), {
    kind: 'pdf',
    mime: 'application/pdf',
  });
});

test('an executable renamed to .pdf is rejected', async () => {
  assert.equal(await detectStudyFile(file('notes.pdf', [0x4d, 0x5a, 0x90, 0x00], 'application/pdf')), null);
});

test('JPEG, PNG, WebP and HEIC are identified from magic bytes', async () => {
  assert.equal((await detectStudyFile(file('page.jpg', [0xff, 0xd8, 0xff, 0xe0])))?.mime, 'image/jpeg');
  assert.equal(
    (await detectStudyFile(file('page.png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))?.mime,
    'image/png',
  );
  assert.equal(
    (await detectStudyFile(file('page.webp', [...bytes('RIFF'), 0x10, 0, 0, 0, ...bytes('WEBP')])))?.mime,
    'image/webp',
  );
  assert.equal(
    (await detectStudyFile(file('page.heic', [0, 0, 0, 0x18, ...bytes('ftypheic'), 0, 0, 0, 0])))?.kind,
    'image',
  );
});

test('HEIF brands are accepted as images', async () => {
  const detected = await detectStudyFile(file('page.heif', [0, 0, 0, 0x18, ...bytes('ftypmif1'), 0, 0, 0, 0]));
  assert.equal(detected?.mime, 'image/heif');
});

test('SVG and empty files are not accepted', async () => {
  assert.equal(await detectStudyFile(file('logo.svg', bytes('<svg xmlns="http://www.w3.org/2000/svg">'))), null);
  assert.equal(await detectStudyFile(file('empty.png', [])), null);
});

test('size labels stay readable', () => {
  assert.equal(formatMegabytes(5 * 1024 * 1024), '5.0 MB');
  assert.equal(formatMegabytes(50 * 1024 * 1024), '50 MB');
});
