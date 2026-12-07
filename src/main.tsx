import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { initPyWebViewBridge } from './utils/pywebviewBridge';
import './index.css';

initPyWebViewBridge().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
