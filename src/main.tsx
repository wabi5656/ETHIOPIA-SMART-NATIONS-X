import {createRoot} from 'react-dom/client';
import './i18n/i18n.ts';
import App from './App.tsx';
import './index.css';

// GitHub Pages is a static host, so route its API calls to the Render backend.
// On Render itself this remains empty and requests stay same-origin.
const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\\/+$/, '');
if (apiBase) {
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (typeof input === 'string' && input.startsWith('/api/')) {
      return nativeFetch(`${apiBase}${input}`, init);
    }
    if (input instanceof URL && input.pathname.startsWith('/api/')) {
      const target = new URL(input.href);
      target.protocol = new URL(apiBase).protocol;
      target.host = new URL(apiBase).host;
      return nativeFetch(target, init);
    }
    if (input instanceof Request) {
      const target = new URL(input.url);
      if (target.pathname.startsWith('/api/')) {
        const backend = new URL(apiBase);
        target.protocol = backend.protocol;
        target.host = backend.host;
        return nativeFetch(new Request(target.href, input), init);
      }
    }
    return nativeFetch(input, init);
  };
}

createRoot(document.getElementById('root')!).render(<App />);
