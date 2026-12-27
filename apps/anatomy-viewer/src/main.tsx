import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import 'open-anatomy-3d-react/styles.css';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
