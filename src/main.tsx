import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import Edu32App from './components/edu32/Edu32App';
import './index.css';

const legacy = new URLSearchParams(window.location.search).get('modo') === 'acumulador';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {legacy ? <App /> : <Edu32App />}
  </StrictMode>,
);
