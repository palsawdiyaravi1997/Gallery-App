import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    registerSW({
      immediate: true,
      onRegisterError() {
        // Ignore service worker registration errors in restricted contexts
      },
    });
  } catch {
    // Allow app to run normally if service worker registration is unavailable
  }
}

createRoot(document.getElementById('root')!).render(<App />);
