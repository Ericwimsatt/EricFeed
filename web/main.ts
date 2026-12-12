import { createRoot } from 'octane';
import { App } from './App.tsrx';
import { applyPalette, readPalette } from './appearance';
import '../designs/app-theme.css';
import './reader.css';

applyPalette(readPalette());
createRoot(document.getElementById('app')!).render(App, {});
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch(error => console.error('Offline shell:', error));
}
