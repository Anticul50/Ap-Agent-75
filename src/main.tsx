import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {installAccessKeyFetch} from './lib/access-key';
import {AccessKeyPrompt} from './components/AccessKeyPrompt';
import './index.css';

if (import.meta.env.PROD) {
  registerSW({immediate: true});
} else if (typeof window !== 'undefined') {
  // Unregister any stale dev Service Workers so live UI edits always load immediately.
  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
  }
  if ('caches' in window) {
    void caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .catch(() => {});
  }
}

installAccessKeyFetch();
createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <AccessKeyPrompt />
  </>
);
