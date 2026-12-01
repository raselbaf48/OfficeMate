import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

// autoUpdate: a newly deployed version activates immediately (skipWaiting +
// clientsClaim in the generated SW) and the page reloads itself once, so
// users always land on the latest build instead of a stale precache.
registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (registration) {
      // Long-open sessions also pick up new deployments without a manual refresh.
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
