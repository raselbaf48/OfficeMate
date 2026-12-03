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
// worker installs and waits. We show an in-app banner; the user taps
// "Update Now" to activate it and reload onto the latest build (or
// "Later" to keep working — the banner returns on the next check).
function showUpdateBanner(onUpdate: () => void) {
  if (document.getElementById('om-update-banner')) return;
  const banner = document.createElement('div');
  banner.id = 'om-update-banner';
  banner.style.cssText = [
    'position:fixed',
    'left:50%',
    'transform:translateX(-50%)',
    'bottom:calc(16px + env(safe-area-inset-bottom, 0px))',
    'z-index:99999',
    'width:min(92vw, 430px)',
    'background:#0B1322',
    'border:1px solid rgba(16,185,129,0.45)',
    'border-radius:14px',
    'box-shadow:0 18px 50px rgba(0,0,0,0.65)',
    'padding:14px 16px',
    'display:flex',
    'align-items:center',
    'gap:12px',
    "font-family:'Times New Roman', Times, serif",
    'color:#E2E8F0',
  ].join(';');

  const text = document.createElement('div');
  text.style.cssText = 'flex:1;min-width:0';
  const title = document.createElement('div');
  title.textContent = 'New version available';
  title.style.cssText = 'font-weight:700;font-size:15px;color:#FFFFFF';
  const sub = document.createElement('div');
  sub.textContent = 'OfficeMate has been updated. Reload to use the latest version.';
  sub.style.cssText = 'font-size:12px;color:#94A3B8;margin-top:2px;line-height:1.35';
  text.appendChild(title);
  text.appendChild(sub);

  const updateBtn = document.createElement('button');
  updateBtn.textContent = 'Update Now';
  updateBtn.style.cssText = [
    'background:#10B981',
    'color:#04150D',
    'border:none',
    'border-radius:10px',
    'padding:9px 14px',
    'font-weight:700',
    'font-size:13px',
    'cursor:pointer',
    'white-space:nowrap',
  ].join(';');
  updateBtn.addEventListener('click', () => {
    updateBtn.textContent = 'Updating…';
    updateBtn.disabled = true;
    onUpdate();
  });

  const laterBtn = document.createElement('button');
  laterBtn.textContent = 'Later';
  laterBtn.style.cssText = [
    'background:transparent',
    'color:#94A3B8',
    'border:1px solid rgba(148,163,184,0.35)',
    'border-radius:10px',
    'padding:9px 12px',
    'font-weight:600',
    'font-size:13px',
    'cursor:pointer',
    'white-space:nowrap',
  ].join(';');
  laterBtn.addEventListener('click', () => banner.remove());

  banner.appendChild(text);
  banner.appendChild(updateBtn);
  banner.appendChild(laterBtn);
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
      // Long-open sessions also notice new deployments without a manual refresh.
      window.setInterval(() => {
        void registration.update();
      }, 15 * 60 * 1000);
    }
  },
});

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
