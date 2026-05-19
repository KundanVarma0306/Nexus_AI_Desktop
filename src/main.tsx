import React from 'react';
import ReactDOM from 'react-dom/client';
import FloatingBubble from './components/FloatingBubble';
import MainPanel from './components/MainPanel';
import './index.css';

// Read query params to determine which window is loaded
const params = new URLSearchParams(window.location.search);
const currentWindow = params.get('window') || 'panel';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {currentWindow === 'bubble' ? <FloatingBubble /> : <MainPanel />}
  </React.StrictMode>
);
