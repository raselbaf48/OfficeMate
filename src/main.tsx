import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

// Capture the browser's PWA install prompt as early as possible: the event
// fires once, and the login portal's "Download PC App" button uses it later.
(window as unknown as Record<string, unknown>).__omDeferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  (window as unknown as Record<string, unknown>).__omDeferredInstallPrompt = event;
  window.dispatchEvent(new Event('om-install-prompt-ready'));
});
window.addEventListener('appinstalled', () => {
  (window as unknown as Record<string, unknown>).__omDeferredInstallPrompt = null;
  window.dispatchEvent(new Event('om-app-installed'));
});

// Update notification: when a new version is deployed, the new service
// worker installs and waits. Per the user's requirement the prompt is a
// full-screen, blocking overlay shown the moment the update is detected
// (the app checks immediately at startup): nothing else is visible or
// usable until "Update Now" reloads the app onto the latest build.
function showUpdateBanner(onUpdate: () => void) {
  if (document.getElementById('om-update-banner')) return;
  const banner = document.createElement('div');
  banner.id = 'om-update-banner';
  banner.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:99999',
    'background:#060B16',
    'display:flex',
    'align-items:center',
    'justify-content:center',
    'padding:24px',
    "font-family:'Times New Roman', Times, serif",
    'color:#E2E8F0',
  ].join(';');

  const card = document.createElement('div');
  card.style.cssText = [
    'width:min(92vw, 400px)',
    'background:#0B1322',
    'border:1px solid rgba(16,185,129,0.45)',
    'border-radius:18px',
    'box-shadow:0 24px 60px rgba(0,0,0,0.7)',
    'padding:28px 24px',
    'text-align:center',
  ].join(';');

  const title = document.createElement('div');
  title.textContent = 'New version available';
  title.style.cssText = 'font-weight:700;font-size:22px;color:#FFFFFF';
  const sub = document.createElement('div');
  sub.textContent = 'OfficeMate has been updated. Update now to use the latest version.';
  sub.style.cssText = 'font-size:14px;color:#94A3B8;margin-top:8px;line-height:1.45';
  card.appendChild(title);
  card.appendChild(sub);

  const updateBtn = document.createElement('button');
  updateBtn.textContent = 'Update Now';
  updateBtn.style.cssText = [
    'background:#10B981',
    'color:#04150D',
    'border:none',
    'border-radius:12px',
    'padding:13px 18px',
    'font-weight:700',
    'font-size:16px',
    'cursor:pointer',
    'width:100%',
    'margin-top:20px',
  ].join(';');
  updateBtn.addEventListener('click', () => {
    updateBtn.textContent = 'Updating…';
    updateBtn.disabled = true;
    onUpdate();
  });
  card.appendChild(updateBtn);

  banner.appendChild(card);
  document.body.appendChild(banner);
}

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    showUpdateBanner(() => {
      void updateSW(true);
    });
  },
  onRegisteredSW(_swUrl, registration) {
    if (registration) {
      // Check for a new deployment right away, so the prompt appears as
      // soon as the app opens instead of waiting for a periodic check.
      void registration.update();
      if (registration.waiting) {
        showUpdateBanner(() => {
          void updateSW(true);
        });
      }
      // Re-check when the app comes back to the foreground, and keep a
      // periodic check for long-open sessions.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          void registration.update();
        }
      });
      window.setInterval(() => {
        void registration.update();
      }, 60 * 1000);
    }
  },
});

// Native app (APK) update check: inside the Android app, compare the
// installed version with the latest version published on the website
// (/app-version.json). When a newer app exists, show the same full-screen
// prompt; "Update Now" hands the APK address to the native bridge, which
// downloads it with the system DownloadManager (progress in the
// notification bar) and opens the installer when done. The Play Store
// build reports channel "play" and is skipped here — Play delivers its
// updates automatically.
interface NativeAppBridge {
  getVersionCode?: () => number;
  downloadUpdate?: (apkUrl: string) => void;
  getDistributionChannel?: () => string;
}

function showAppVersionOverlay(
  info: {versionName: string; apkUrl: string},
  bridge: NativeAppBridge,
) {
  if (document.getElementById('om-app-version-overlay')) return;
  const overlay = document.createElement('div');
  overlay.id = 'om-app-version-overlay';
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:99999',
    'background:#060B16',
    'display:flex',
    'align-items:center',
    'justify-content:center',
    'padding:24px',
    "font-family:'Times New Roman', Times, serif",
    'color:#E2E8F0',
  ].join(';');
  const card = document.createElement('div');
  card.style.cssText = [
    'width:min(92vw, 400px)',
    'background:#0B1322',
    'border:1px solid rgba(16,185,129,0.45)',
    'border-radius:18px',
    'box-shadow:0 24px 60px rgba(0,0,0,0.7)',
    'padding:28px 24px',
    'text-align:center',
  ].join(';');
  const title = document.createElement('div');
  title.textContent = 'New app version available';
  title.style.cssText = 'font-weight:700;font-size:22px;color:#FFFFFF';
  const sub = document.createElement('div');
  sub.textContent = `OfficeMate ${info.versionName} is ready. Update now — the download will show in your notification bar, then the installer will open.`;
  sub.style.cssText =
    'font-size:14px;color:#94A3B8;margin-top:8px;line-height:1.45';
  const updateBtn = document.createElement('button');
  updateBtn.textContent = 'Update Now';
  updateBtn.style.cssText = [
    'background:#10B981',
    'color:#04150D',
    'border:none',
    'border-radius:12px',
    'padding:13px 18px',
    'font-weight:700',
    'font-size:16px',
    'cursor:pointer',
    'width:100%',
    'margin-top:20px',
  ].join(';');
  updateBtn.addEventListener('click', () => {
    updateBtn.textContent = 'Downloading…';
    updateBtn.disabled = true;
    try {
      bridge.downloadUpdate?.(info.apkUrl);
    } catch {
      // The native side toasts the outcome either way.
    }
    window.setTimeout(() => overlay.remove(), 1500);
  });
  card.appendChild(title);
  card.appendChild(sub);
  card.appendChild(updateBtn);
  overlay.appendChild(card);
  document.body.appendChild(overlay);
}

function checkNativeAppUpdate() {
  const bridge = (
    window as unknown as {OfficeMateDownloader?: NativeAppBridge}
  ).OfficeMateDownloader;
  if (
    !bridge ||
    typeof bridge.getVersionCode !== 'function' ||
    typeof bridge.downloadUpdate !== 'function'
  ) {
    return;
  }
  try {
    if (bridge.getDistributionChannel?.() === 'play') return;
  } catch {
    // Older shells have no channel method — they are direct installs.
  }
  let installed = 0;
  try {
    installed = bridge.getVersionCode() || 0;
  } catch {
    return;
  }
  if (!installed) return;
  void fetch(`/app-version.json?t=${Date.now()}`, {cache: 'no-store'})
    .then((r) => (r.ok ? r.json() : null))
    .then(
      (
        info: {
          versionCode?: number;
          versionName?: string;
          apkUrl?: string;
        } | null,
      ) => {
        if (
          info &&
          typeof info.versionCode === 'number' &&
          info.versionCode > installed &&
          typeof info.apkUrl === 'string'
        ) {
          showAppVersionOverlay(
            {versionName: info.versionName ?? '', apkUrl: info.apkUrl},
            bridge,
          );
        }
      },
    )
    .catch(() => {});
}

checkNativeAppUpdate();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
