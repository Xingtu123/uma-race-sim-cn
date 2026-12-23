import React from 'react';
import { createRoot } from 'react-dom/client';
import { Toolbox } from './Toolbox';
import './styles.css';
import './theme.css';
import { initializeTheme } from './lib/theme';

initializeTheme();

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root not found');

createRoot(rootEl).render(
  <React.StrictMode>
    <Toolbox />
  </React.StrictMode>,
);
