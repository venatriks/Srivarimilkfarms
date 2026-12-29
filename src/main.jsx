import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// iPhone zooms the page when a small form field is tapped. maximum-scale stops that
// automatic zoom; iPhone still lets people pinch to zoom. Android is left unchanged.
const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
if (isIos) {
  const viewport = document.querySelector('meta[name="viewport"]')
  if (viewport && !/maximum-scale/.test(viewport.content)) {
    viewport.content = `${viewport.content}, maximum-scale=1`
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Lets the website be installed as an app. The service worker only shows an
// offline page; it does not cache the site or any API call.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
