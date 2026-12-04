import { storage } from './storage';
import type { StoredDownload } from '../types/models';

/**
 * In-app Downloads registry.
 *
 * Every file the app exports (documents, PDFs, CSVs, backups, ZIPs) passes
 * through `triggerFileDownload`, which records a copy here — in the active
 * user's own local database — so the Downloads page can list, re-download,
 * share or delete exported files later. This matters most inside the
 * Android app, where a plain browser-style download can silently fail;
 * the in-app copy is never lost.
 */

export function downloadKindFor(filename: string, mimeType: string): string {
  const lower = (filename || '').toLowerCase();
  if (lower.endsWith('.json') || mimeType.includes('json')) return 'Backup';
  if (lower.endsWith('.csv') || mimeType.includes('csv')) return 'CSV';
  if (lower.endsWith('.zip') || mimeType.includes('zip')) return 'ZIP';
  if (lower.endsWith('.pdf') || mimeType.includes('pdf')) return 'PDF';
  if (lower.endsWith('.docx') || lower.endsWith('.doc')) return 'Word';
  return 'File';
}

export async function recordDownload(blob: Blob, filename: string): Promise<void> {
  try {
    const record: StoredDownload = {
      id: `dl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      filename,
      mimeType: blob.type || 'application/octet-stream',
      size: blob.size,
      kind: downloadKindFor(filename, blob.type || ''),
      createdAt: new Date().toISOString(),
      blob,
    };
    await storage.saveDownload(record);
  } catch {
    // Recording a download must never break the export itself.
  }
}

export function listDownloads(): Promise<StoredDownload[]> {
  return storage.getDownloads();
}

export function removeDownload(id: string): Promise<void> {
  return storage.deleteDownload(id);
}

export function clearAllDownloads(): Promise<void> {
  return storage.clearDownloads();
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
