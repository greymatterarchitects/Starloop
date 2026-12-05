import './native.js';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import './styles.css';
import './refine.css';
import './club.css';
import './features.css';
import './social.css';
import './messages.css';
import './holo.css';
import './viral.css';
import './stickers.css';
import './fanhub.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);

// Installable app (#88): register the service worker in production builds.
if ('serviceWorker' in navigator && import.meta.env.PROD && !document.documentElement.classList.contains('is-app')) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
