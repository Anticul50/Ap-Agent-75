import { fixDownloadsOnAndroid } from "./lib/doc-export";
import { startUi } from "./lib/ui-prefs";
import React from 'react';
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {installAccessKeyFetch} from './lib/access-key';
import {AccessKeyPrompt} from './components/AccessKeyPrompt';
import {OfflineIndicator, ShareTargetBanner} from './components/PWAInstallControls';
import {GlobalSearchPalette} from './components/GlobalSearchPalette';
import './index.css';

class AppErrorBoundary extends React.Component<
  {children: React.ReactNode},
  {error: Error | null}
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {error: null};
  }

  static getDerivedStateFromError(error: Error) {
    return {error};
  }

  componentDidCatch(error: Error) {
    console.error('[AP Agent] Eroare la afișare:', error);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-[#0b0914] text-slate-100 flex items-center justify-center p-6 font-sans">
          <div className="w-full max-w-md bg-[#120f24] border border-purple-700/50 rounded-2xl p-6 flex flex-col gap-4">
            <h1 className="text-lg font-bold text-white">Aplicația a întâmpinat o eroare</h1>
            <p className="text-xs text-rose-300 bg-rose-950/50 border border-rose-500/30 rounded-xl p-3 break-words">
              {this.state.error.message || String(this.state.error)}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold"
              >
                Reîncarcă
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    localStorage.clear();
                  } catch {}
                  try {
                    if ('caches' in window && window.caches) {
                      const keys = await window.caches.keys();
                      await Promise.all(keys.map((k) => window.caches.delete(k)));
                    }
                  } catch {}
                  window.location.reload();
                }}
                className="px-4 py-2.5 rounded-xl bg-purple-950 border border-purple-700/60 text-purple-200 text-sm font-semibold"
              >
                Curăță datele locale și reîncarcă
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

try {
  installAccessKeyFetch();
} catch (err) {
  console.warn('[AP Agent] installAccessKeyFetch skipped:', err);
}

if (typeof window !== 'undefined') {
  (window as any).gm_authFailure = () => {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  };
  const origConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    origConsoleError.apply(console, args);
    const msg = args.map((a) => String(a)).join(' ');
    if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  };
}

const rootEl = document.getElementById('root');
if (rootEl) {
  startUi();
  fixDownloadsOnAndroid();
  createRoot(rootEl).render(
    <AppErrorBoundary>
      <App />
      <AccessKeyPrompt />
      <OfflineIndicator />
      <ShareTargetBanner />
      <GlobalSearchPalette />
    </AppErrorBoundary>
  );
  (window as any).__AP_MOUNTED__ = true;
  document.getElementById('ap-boot-fallback')?.remove();
}

if (typeof window !== 'undefined') {
  window.setTimeout(() => {
    try {
      if (import.meta.env.PROD) {
        // Fără Service Worker în aplicația Android (interfața e deja pe telefon) și în previzualizări (iframe).
        let inFrame = false;
        try { inFrame = window.self !== window.top; } catch { inFrame = true; }
        if (!(window as any).APNative && !inFrame) registerSW({immediate: true});
      } else {
        // Unregister any stale dev Service Workers safely after initial render.
        try {
          const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
          if (sw && typeof sw.getRegistrations === 'function') {
            void sw
              .getRegistrations()
              .then(async (regs) => {
                if (regs.length > 0) {
                  await Promise.all(regs.map((r) => r.unregister()));
                  try {
                    if ('caches' in window && window.caches) {
                      const keys = await window.caches.keys();
                      await Promise.all(keys.map((k) => window.caches.delete(k)));
                    }
                  } catch {}
                  try {
                    if (!sessionStorage.getItem('ap_sw_cleared')) {
                      sessionStorage.setItem('ap_sw_cleared', '1');
                      window.location.reload();
                    }
                  } catch {}
                }
              })
              .catch(() => {});
          }
        } catch {}

        try {
          if ('caches' in window && window.caches && typeof window.caches.keys === 'function') {
            void window.caches
              .keys()
              .then((keys) => Promise.all(keys.map((k) => window.caches.delete(k))))
              .catch(() => {});
          }
        } catch {}
      }
    } catch {}
  }, 0);
}
