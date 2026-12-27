/*! Създадено от Георги Пенчев / Created by Georgi Penchev */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

(window as any).__AUTHOR__ = "Създадено от Георги Пенчев / Created by Georgi Penchev";
