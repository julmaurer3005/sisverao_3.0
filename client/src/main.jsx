import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { installAuthFetchInterceptor } from './utils/authFetch'
import './index.css'
import App from './App.jsx'

installAuthFetchInterceptor();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
