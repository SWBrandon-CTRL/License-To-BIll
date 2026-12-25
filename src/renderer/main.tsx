import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/great-vibes/400.css';
import '@fontsource/caveat/400.css';
import '@fontsource/yellowtail/400.css';
import { resolveThemeFromSearch } from '../shared/themes';
import { App } from './App';
import './index.css';

document.documentElement.dataset.theme = resolveThemeFromSearch(window.location.search);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
