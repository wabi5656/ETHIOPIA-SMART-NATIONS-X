import {createRoot} from 'react-dom/client';
import './i18n/i18n.ts';
import App from './App.tsx';
import './index.css';

// GitHub Pages routes API requests to the Render backend; Render remains same-origin.
  let apiBase = import.meta.env.VITE_API_BASE_URL || '';
  while (apiBase.endsWith('/')) apiBase = apiBase.slice(0, -1);
  if (apiBase) {
    const nativeFetch = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      if (typeof input === 'string' && input.startsWith('/api/')) return nativeFetch(`${apiBase}${input}`, init);
      if (input instanceof URL && input.pathname.startsWith('/api/')) {
        const target = new URL(input.href); const backend = new URL(apiBase);
        target.protocol = backend.protocol; target.host = backend.host; return nativeFetch(target, init);
      }
      if (input instanceof Request) {
        const target = new URL(input.url);
        if (target.pathname.startsWith('/api/')) {
          const backend = new URL(apiBase); target.protocol = backend.protocol; target.host = backend.host;
          return nativeFetch(new Request(target.href, input), init);
        }
      }
      return nativeFetch(input, init);
    };
  }
  
createRoot(document.getElementById('root')!).render(<App />);
