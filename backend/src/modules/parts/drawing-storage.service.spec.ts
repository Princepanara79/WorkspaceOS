import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { DrawingStorageService, MAX_DRAWING_BYTES } from './drawing-storage.service';

describe('DrawingStorageService', () => {
  const service = new DrawingStorageService();

  it('accepts valid PDF and PNG magic bytes with matching extensions', () => {
    const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n', 'ascii');
    expect(service.detectAndValidateFile(pdf, 'shaft.pdf')).toEqual({
      ext: '.pdf',
      mimeType: 'application/pdf',
    });

    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(service.detectAndValidateFile(png, 'flange.png')).toEqual({
      ext: '.png',
      mimeType: 'image/png',
    });
  });

  it('rejects mismatched extension or executable content', () => {
    const exe = Buffer.from('MZ\x90\x00\x03\x00', 'ascii');
    expect(() => service.detectAndValidateFile(exe, 'drawing.pdf')).toThrow(BadRequestException);

    const pdf = Buffer.from('%PDF-1.4\n', 'ascii');
    expect(() => service.detectAndValidateFile(pdf, 'drawing.png')).toThrow(BadRequestException);
  });

  it('rejects oversized files (>10 MB)', () => {
    const big = Buffer.alloc(MAX_DRAWING_BYTES + 1, 0x25);
    expect(() => service.detectAndValidateFile(big, 'huge.pdf')).toThrow(BadRequestException);
  });
});
