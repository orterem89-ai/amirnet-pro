import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';
import { applyTheme } from './lib/auth';

applyTheme((localStorage.getItem('amirnet-theme') as 'system' | 'light' | 'dark' | null) ?? 'system');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
