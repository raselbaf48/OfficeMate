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

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
