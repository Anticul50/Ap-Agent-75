import {createRoot} from 'react-dom/client';
import {Component, type ReactNode} from 'react';
import App from './App.tsx';
import {installAccessKeyFetch} from './lib/access-key';
import {AccessKeyPrompt} from './components/AccessKeyPrompt';
import './index.css';

/** Dacă interfața se strică, arătăm eroarea în loc de ecran alb. */
class StartupBoundary extends Component<{children: ReactNode}, {error: Error | null}> {
  state = {error: null as Error | null};
  static getDerivedStateFromError(error: Error) {
    return {error};
  }
  componentDidCatch(error: Error) {
    console.error('AP Agent UI error:', error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" style={{padding: 20, color: '#fff', background: '#2a0f14', minHeight: '100vh', font: '15px/1.5 system-ui, sans-serif', whiteSpace: 'pre-wrap', wordBreak: 'break-word'}}>
        <h1 style={{fontSize: 20, marginBottom: 12}}>AP Agent s-a oprit la afișare</h1>
        <p>{String(this.state.error?.message || this.state.error)}</p>
        <p style={{opacity: 0.8, fontSize: 12, marginTop: 12}}>{String(this.state.error?.stack || '').slice(0, 2500)}</p>
        <p style={{marginTop: 16}}>Fă o captură de ecran și trimite-o lui Claude.</p>
        <button type="button" onClick={() => location.reload()} style={{marginTop: 16, minHeight: 44, padding: '0 16px', borderRadius: 12, background: '#7c3aed', color: '#fff', border: 0}}>
          Reîncarcă
        </button>
      </div>
    );
  }
}

// 0) Memoria locală blocată e înlocuită deja în index.html, înaintea oricărui modul.

// 1) Întâi afișăm interfața. Nimic din ce urmează nu are voie s-o blocheze.
try {
  installAccessKeyFetch();
} catch (e) {
  console.warn('Cheia de acces: nu am putut instala interceptorul', e);
}

createRoot(document.getElementById('root')!).render(
  <StartupBoundary>
    <App />
    <AccessKeyPrompt />
  </StartupBoundary>
);

// 2) Abia după ce interfața e pe ecran: Service Worker și curățarea cache-ului, protejate.
//    În previzualizarea mobilă din Chrome (iframe) acestea se pot bloca sau arunca erori.
function afterMount(fn: () => void, delay = 1500) {
  setTimeout(() => {
    try {
      fn();
    } catch (e) {
      console.warn('Pornire (amânat):', e);
    }
  }, delay);
}

const inIframe = (() => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

if (import.meta.env.PROD) {
  // Fără Service Worker în iframe-uri (previzualizări): acolo poate bloca încărcarea.
  if (!inIframe) {
    afterMount(() => {
      void import('virtual:pwa-register')
        .then(({registerSW}) => registerSW({immediate: true}))
        .catch((e) => console.warn('Service Worker:', e));
    }, 3000);
  }
} else {
  afterMount(() => {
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
  });
}
