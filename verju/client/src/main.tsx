import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/manrope/800.css';
import '@fontsource/playfair-display/700.css';
import '@fontsource/playfair-display/900.css';
import './styles/base.css';
import './styles/cards.css';
import './styles/screens.css';
import './styles/game.css';
import { App } from './App';
import { initGame } from './store/game';

initGame();

const root = document.getElementById('root');
if (!root) throw new Error('root element not found');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
