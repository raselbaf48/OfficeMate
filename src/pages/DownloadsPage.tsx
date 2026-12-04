import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileArchive,
  FileJson,
  FileSpreadsheet,
  FileText,
  File as FileIcon,
  Inbox,
  Share2,
  Trash2,
} from 'lucide-react';
import type { StoredDownload } from '../types/models';
import { triggerFileDownload } from '../utils/exporters';
import {
  clearAllDownloads,
  formatBytes,
  listDownloads,
  removeDownload,
} from '../services/downloads';
import { ConfirmModal } from '../components/CommonModals';

interface DownloadsPageProps {
  resolvedTheme: 'light' | 'dark';
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

function kindIcon(kind: string) {
  switch (kind) {
    case 'ZIP':
      return FileArchive;
    case 'Backup':
      return FileJson;
    case 'CSV':
      return FileSpreadsheet;
    case 'PDF':
    case 'Word':
      return FileText;
    default:
      return FileIcon;
  }
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const DownloadsPage: React.FC<DownloadsPageProps> = ({
  resolvedTheme,
  onNotify,
}) => {
  const isLight = resolvedTheme === 'light';
  const [items, setItems] = useState<StoredDownload[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingDelete, setPendingDelete] = useState<StoredDownload | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setItems(await listDownloads());
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const totalSize = useMemo(
    () => items.reduce((sum, it) => sum + (it.size || 0), 0),
    [items],
  );

  const handleDownloadAgain = (rec: StoredDownload) => {
    triggerFileDownload(rec.blob, rec.filename, { skipRecord: true });
    onNotify('success', `Downloading ${rec.filename}`);
  };

  const handleShare = async (rec: StoredDownload) => {
    try {
      const file = new File([rec.blob], rec.filename, { type: rec.mimeType });
      const nav = navigator as Navigator & {
        canShare?: (data: { files: File[] }) => boolean;
        share?: (data: { files: File[] }) => Promise<void>;
      };
      if (nav.canShare && nav.share && nav.canShare({ files: [file] })) {
        await nav.share({ files: [file] });
      } else {
        triggerFileDownload(rec.blob, rec.filename, { skipRecord: true });
        onNotify('info', 'Sharing is not available here — the file was downloaded instead.');
      }
    } catch {
      // Share sheet dismissed by the user — nothing to report.
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    await removeDownload(target.id);
    await refresh();
    onNotify('success', `Deleted ${target.filename}`);
  };

  const handleConfirmClear = async () => {
    setConfirmClear(false);
    await clearAllDownloads();
    await refresh();
    onNotify('success', 'All downloads cleared.');
  };

  const cardClass = isLight
    ? 'bg-white border-slate-200'
    : 'bg-[#062419] border-emerald-900/60';
  const titleClass = isLight ? 'text-slate-900' : 'text-emerald-50';
  const metaClass = isLight ? 'text-slate-500' : 'text-emerald-200/60';
  const iconWrapClass = isLight
    ? 'bg-emerald-50 text-emerald-600'
    : 'bg-emerald-900/50 text-emerald-300';

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className={`text-xl font-bold ${titleClass}`}>Downloads</h2>
          <p className={`mt-0.5 text-[13px] ${metaClass}`}>
            Files you exported from OfficeMate, saved inside the app on this
            device.
            {items.length > 0
              ? ` ${items.length} file${items.length === 1 ? '' : 's'} · ${formatBytes(totalSize)}`
              : ''}
          </p>
        </div>
        {items.length > 0 ? (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-[13px] font-medium transition-colors ${
              isLight
                ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                : 'border-red-900/60 bg-red-950/40 text-red-300 hover:bg-red-900/40'
            }`}
          >
            <Trash2 className="h-4 w-4" />
            Clear all
          </button>
        ) : null}
      </div>

      {loading ? (
        <p className={`text-sm ${metaClass}`}>Loading…</p>
      ) : items.length === 0 ? (
        <div
          className={`flex flex-col items-center gap-2 rounded-2xl border px-6 py-14 text-center ${cardClass}`}
        >
          <Inbox className={`h-10 w-10 ${isLight ? 'text-slate-300' : 'text-emerald-800'}`} />
          <p className={`text-sm font-medium ${titleClass}`}>No downloads yet</p>
          <p className={`max-w-sm text-[13px] ${metaClass}`}>
            Whenever you export a document, CSV or backup, a copy will be kept
            here so you can download or share it again later.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((rec) => {
            const Icon = kindIcon(rec.kind);
            return (
              <div
                key={rec.id}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-3 ${cardClass}`}
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconWrapClass}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-sm font-semibold ${titleClass}`} title={rec.filename}>
                    {rec.filename}
                  </p>
                  <p className={`mt-0.5 text-xs ${metaClass}`}>
                    {rec.kind} · {formatDateTime(rec.createdAt)} · {formatBytes(rec.size)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleDownloadAgain(rec)}
                    title="Download again"
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
                      isLight
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                    }`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Download</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShare(rec)}
                    title="Share"
                    className={`rounded-lg border p-2 transition-colors ${
                      isLight
                        ? 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        : 'border-emerald-800/60 text-emerald-200 hover:bg-emerald-900/50'
                    }`}
                  >
                    <Share2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(rec)}
                    title="Delete"
                    className={`rounded-lg border p-2 transition-colors ${
                      isLight
                        ? 'border-slate-200 text-red-500 hover:bg-red-50'
                        : 'border-emerald-800/60 text-red-300 hover:bg-red-950/40'
                    }`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmModal
        open={pendingDelete !== null}
        title="Delete this download?"
        description={
          pendingDelete
            ? `"${pendingDelete.filename}" will be removed from the app's Downloads. This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        danger
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
      <ConfirmModal
        open={confirmClear}
        title="Clear all downloads?"
        description="Every file saved in Downloads will be removed from this device. This cannot be undone."
        confirmLabel="Clear all"
        danger
        onConfirm={() => void handleConfirmClear()}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
};
