import { createRoot } from 'react-dom/client';
import App from './App';
import { preloadCardImages } from './ui/CardView';
import './index.css';

const container = document.getElementById('root');
if (!container) throw new Error('Root element not found');

preloadCardImages();
createRoot(container).render(<App />);

// Production-only PWA: the build generates sw.js and precaches the whole app
// (see the serviceWorkerPlugin in vite.config.ts). Skipped in dev so local
// development is never served from a stale cache.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .catch((error) => console.error('Service worker registration failed', error));
  });
}
