# Cross-Platform PWA, Offline Mode & Performance Architecture

## 1. Progressive Web App Compliance
Configured via `vite-plugin-pwa` in `vite.config.ts` and `index.html`:
- Web App Manifest with `id`, `name`, `short_name`, `start_url: "/"`, `scope: "/"`, `display: "standalone"`
- Icons: `/pwa-192x192.png`, `/pwa-512x512.png`, `/pwa-maskable-512x512.png` (safe-zone padded), `/apple-touch-icon.png` (180x180), `/icon.svg`
- In-App Install Prompt (`src/components/PWAInstallButton.tsx`) supporting Chromium `beforeinstallprompt` and iOS Safari instructions

## 2. Offline Mode (Service Worker + IndexedDB)
- **Workbox Precaching**: App shell HTML, JS chunks, CSS, icons, and fonts cached automatically
- **Runtime Caching**: `CacheFirst` for fonts, `NetworkFirst` (4s timeout) for public health/overview APIs
- **Encrypted IndexedDB Queue** (`src/utils/offlineVault.ts`): Stores offline student/attendance/mark mutations encrypted with WebCrypto **AES-256-GCM**
- **Automatic Online Sync**: Listens to browser `online` events and automatically flushes queued changes to `POST /api/sync/batch` when connectivity returns, reporting synced and conflicted records

## 3. Performance Optimization for Low-End Devices
- Code splitting & lazy loading (`React.lazy` + `Suspense`) for heavy feature modules including ZIP Center and Student Record Protection
- Responsive mobile-first layout built with Tailwind CSS across phones, tablets, laptops, and desktops
- Graceful offline fallback banners and clear network status indicators (`Online`, `Limited Connection`, `Offline Mode`)
