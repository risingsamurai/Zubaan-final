import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App.js';
import { GuestPage } from './GuestPage.js';
import { WorkerLinkPage } from './WorkerLinkPage.js';
import { SaakhPublicPage } from './SaakhPublicPage.js';
import { ShopPublicPage } from './ShopPublicPage.js';
import { DesignLinkPage } from './DesignLinkPage.js';
import './theme.css';
import './index.css';
import './features.css';

const isGuest = window.location.pathname.startsWith('/c/');
const isWorkerLink = window.location.pathname.startsWith('/w/');
const isSaakhShare = /^\/saakh\/[^/]+/.test(window.location.pathname);
const isShopPublic = /^\/(shop|p)\/[^/]+/.test(window.location.pathname);
const isDesignLink = /^\/d\/[^/]+/.test(window.location.pathname);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isGuest ? <GuestPage /> : isWorkerLink ? <WorkerLinkPage /> : isSaakhShare ? <SaakhPublicPage /> : isShopPublic ? <ShopPublicPage /> : isDesignLink ? <DesignLinkPage /> : <App />}
  </React.StrictMode>
);
