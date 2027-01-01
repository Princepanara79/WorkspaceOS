import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

export const MAX_DRAWING_BYTES = 10 * 1024 * 1024; // 10 MB

interface DetectedFileType {
  ext: '.pdf' | '.png' | '.jpg';
  mimeType: 'application/pdf' | 'image/png' | 'image/jpeg';
}

export interface StoredDrawingResult {
  fileKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
}

@Injectable()
export class DrawingStorageService {
  private readonly baseDir = path.resolve(process.cwd(), 'storage', 'drawings');

  detectAndValidateFile(buffer: Buffer, originalName: string): DetectedFileType {
    if (!buffer || buffer.length === 0) {
      throw new BadRequestException({
        code: 'INVALID_DRAWING_FILE',
        message: 'Uploaded file is empty',
      });
    }
    if (buffer.length > MAX_DRAWING_BYTES) {
      throw new BadRequestException({
        code: 'DRAWING_FILE_TOO_LARGE',
        message: 'Drawing file exceeds maximum size of 10 MB',
      });
    }

    const ext = path.extname(originalName).toLowerCase();
    // Magic-byte inspection (never trust client-supplied MIME type)
    if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
      if (ext !== '.pdf') {
        throw new BadRequestException({
          code: 'INVALID_DRAWING_FILE',
          message: 'File extension must match PDF content',
        });
      }
      return { ext: '.pdf', mimeType: 'application/pdf' };
    }

    if (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    ) {
      if (ext !== '.png') {
        throw new BadRequestException({
          code: 'INVALID_DRAWING_FILE',
          message: 'File extension must match PNG content',
        });
      }
      return { ext: '.png', mimeType: 'image/png' };
    }

    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      if (ext !== '.jpg' && ext !== '.jpeg') {
        throw new BadRequestException({
          code: 'INVALID_DRAWING_FILE',
          message: 'File extension must match JPEG content',
        });
      }
      return { ext: '.jpg', mimeType: 'image/jpeg' };
    }

    throw new BadRequestException({
      code: 'UNSUPPORTED_DRAWING_TYPE',
      message: 'Only PDF, PNG, and JPEG drawings are supported',
    });
  }

  async saveDrawing(
    tenantId: string,
    partId: string,
    buffer: Buffer,
    originalName: string,
  ): Promise<StoredDrawingResult> {
    const detected = this.detectAndValidateFile(buffer, originalName);
    const sha256 = createHash('sha256').update(buffer).digest('hex');
    const safeBaseName = path.basename(originalName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const fileKey = `${tenantId}/${partId}/${randomUUID()}${detected.ext}`;
    const fullPath = path.resolve(this.baseDir, fileKey);

    if (!fullPath.startsWith(this.baseDir)) {
      throw new BadRequestException({ code: 'INVALID_STORAGE_PATH', message: 'Invalid path' });
    }

    await fs.promises.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.promises.writeFile(fullPath, buffer);

    return {
      fileKey,
      fileName: safeBaseName,
      mimeType: detected.mimeType,
      sizeBytes: buffer.length,
      sha256,
    };
  }

  async readDrawing(fileKey: string): Promise<Buffer> {
    const fullPath = path.resolve(this.baseDir, fileKey);
    if (!fullPath.startsWith(this.baseDir)) {
      throw new NotFoundException({ code: 'DRAWING_NOT_FOUND', message: 'Drawing not found' });
    }
    try {
      return await fs.promises.readFile(fullPath);
    } catch {
      throw new NotFoundException({ code: 'DRAWING_NOT_FOUND', message: 'Drawing file not found' });
    }
  }
}
