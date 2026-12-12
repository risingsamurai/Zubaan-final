import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App.js';
import { GuestPage } from './GuestPage.js';
import { SaakhPublicPage } from './SaakhPublicPage.js';
import { ShopPublicPage } from './ShopPublicPage.js';
import './theme.css';
import './index.css';

const isGuest = window.location.pathname.startsWith('/c/');
const isSaakhShare = /^\/saakh\/[^/]+/.test(window.location.pathname);
const isShopPublic = /^\/(shop|p)\/[^/]+/.test(window.location.pathname);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isGuest ? <GuestPage /> : isSaakhShare ? <SaakhPublicPage /> : isShopPublic ? <ShopPublicPage /> : <App />}
  </React.StrictMode>
);
