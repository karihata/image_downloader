// ==UserScript==
// @name         Page Image Downloader
// @namespace    https://github.com/karihata/image_downloader
// @version      1.10.0
// @description  ページ内の画像をアイコン（サムネイル）で一覧表示し、選択した画像をまとめてダウンロードします（Android Firefox / PC 対応）
// @author       karihata
// @match        *://*/*
// @grant        GM_download
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      *
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';

  // iframe 内では起動しない
  if (window.top !== window.self) return;

  const HOST_ID = 'pid-userscript-host';
  if (document.getElementById(HOST_ID)) return;

  const STORAGE_KEY_HOVER_ZOOM = 'hoverZoom';
  const STORAGE_KEY_SHOW_FAB = 'showFab';
  const STORAGE_KEY_COLUMNS = 'columnCount';
  const STORAGE_KEY_ZIP = 'zipDownload';
  const STORAGE_KEY_MIN_SIZE = 'minSize';

  /** @type {Array<{url: string, alt: string, width: number, height: number, ext: string}>} */
  let allImages = [];
  /** @type {Array<{url: string, alt: string, width: number, height: number, ext: string}>} */
  let filteredImages = [];
  /** @type {Set<string>} */
  const selectedUrls = new Set();
  let isOpen = false;
  let toastTimer = null;
  let lastPointerPos = { x: 0, y: 0 };

  function getSetting(key, defaultValue) {
    try {
      if (typeof GM_getValue === 'function') {
        return GM_getValue(key, defaultValue);
      }
      const raw = localStorage.getItem(`pid.${key}`);
      return raw === null ? defaultValue : JSON.parse(raw);
    } catch {
      return defaultValue;
    }
  }

  function setSetting(key, value) {
    try {
      if (typeof GM_setValue === 'function') {
        GM_setValue(key, value);
      } else {
        localStorage.setItem(`pid.${key}`, JSON.stringify(value));
      }
    } catch {
      // Ignore storage errors
    }
  }

  // Shadow DOM ホスト作成
  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText = 'all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none;';
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif;
    }

    [hidden] {
      display: none !important;
    }

    /* Floating Action Button */
    .fab {
      pointer-events: auto;
      position: fixed;
      right: 14px;
      bottom: 18px;
      z-index: 2147483646;
      width: 46px;
      height: 46px;
      border-radius: 50%;
      border: none;
      background: linear-gradient(135deg, #2563eb, #3b82f6);
      color: #ffffff;
      box-shadow: 0 4px 14px rgba(37, 99, 235, 0.45);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      opacity: 0.88;
      transition: transform 0.15s, opacity 0.15s;
      touch-action: manipulation;
      -webkit-tap-highlight-color: transparent;
    }

    .fab:hover {
      opacity: 1;
      transform: scale(1.06);
    }

    .fab:active {
      transform: scale(0.96);
    }

    /* Overlay & Modal */
    .overlay {
      pointer-events: auto;
      position: fixed;
      inset: 0;
      width: 100%;
      height: 100%;
      z-index: 2147483647;
      background: #f8fafc;
      display: flex;
      align-items: stretch;
      justify-content: stretch;
      padding: 0;
    }

    .modal {
      width: 100%;
      height: 100%;
      max-width: 100%;
      max-height: 100%;
      background: #f8fafc;
      border-radius: 0;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      color: #1e293b;
      font-size: 13px;
      position: relative;
    }

    /* Header */
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 14px;
      background: #ffffff;
      border-bottom: 1px solid #e2e8f0;
      gap: 8px;
    }

    .header-title {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .header h1 {
      font-size: 14px;
      font-weight: 700;
      color: #0f172a;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .badge {
      background: #eff6ff;
      color: #2563eb;
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid #bfdbfe;
      white-space: nowrap;
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      background: #ffffff;
      color: #475569;
      cursor: pointer;
      touch-action: manipulation;
    }

    .icon-btn:hover {
      background: #f1f5f9;
      color: #0f172a;
    }

    /* Filters */
    .filters {
      padding: 8px 12px;
      background: #ffffff;
      border-bottom: 1px solid #e2e8f0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .filter-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .filter-item {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 12px;
      color: #475569;
    }

    .filter-item select,
    .filter-item input {
      height: 32px;
      padding: 0 8px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      font-size: 12px;
      color: #1e293b;
      background: #ffffff;
      outline: none;
    }

    .filter-search {
      flex: 1;
      min-width: 140px;
    }

    .filter-search input {
      width: 100%;
    }

    .action-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .select-buttons {
      display: flex;
      gap: 6px;
    }

    .action-right {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .hover-zoom-option {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 12px;
      color: #475569;
      cursor: pointer;
      user-select: none;
    }

    .hover-zoom-option input {
      accent-color: #2563eb;
      width: 16px;
      height: 16px;
    }

    .selection-count {
      font-size: 12px;
      font-weight: 600;
      color: #2563eb;
      white-space: nowrap;
    }

    /* Buttons */
    .btn {
      height: 32px;
      padding: 0 10px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      border: 1px solid transparent;
      touch-action: manipulation;
    }

    .btn-secondary {
      background: #f1f5f9;
      color: #334155;
      border-color: #cbd5e1;
    }

    .btn-secondary:hover {
      background: #e2e8f0;
    }

    .btn-primary {
      background: #2563eb;
      color: #ffffff;
      height: 38px;
      padding: 0 14px;
      white-space: nowrap;
    }

    .btn-primary:hover:not(:disabled) {
      background: #1d4ed8;
    }

    .btn-primary:disabled {
      background: #94a3b8;
      cursor: not-allowed;
      opacity: 0.7;
    }

    /* Top Bar (Auto-hide on scroll) */
    .top-bar {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      z-index: 10;
      background: #ffffff;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.06);
      transition: transform 0.22s ease;
      will-change: transform;
    }

    .top-bar.hidden-bar {
      transform: translateY(-100%);
    }

    /* Grid */
    .grid-container {
      flex: 1;
      overflow-y: auto;
      padding: calc(var(--topbar-height, 0px) + 10px) 12px 84px;
      -webkit-overflow-scrolling: touch;
    }

    .status-message {
      display: flex;
      align-items: center;
      justify-content: center;
      height: 100%;
      color: #64748b;
      text-align: center;
      padding: 20px;
      line-height: 1.6;
    }

    .image-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
      gap: 8px;
    }

    .image-card {
      position: relative;
      border: 2px solid #e2e8f0;
      border-radius: 8px;
      background: #ffffff;
      overflow: hidden;
      cursor: pointer;
      user-select: none;
      -webkit-tap-highlight-color: transparent;
    }

    .image-card.selected {
      border-color: #2563eb;
      box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.2);
    }

    .thumb-wrap {
      position: relative;
      width: 100%;
      aspect-ratio: 1 / 1;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 6px;
      background-color: #f1f5f9;
      background-image:
        linear-gradient(45deg, #e2e8f0 25%, transparent 25%),
        linear-gradient(-45deg, #e2e8f0 25%, transparent 25%),
        linear-gradient(45deg, transparent 75%, #e2e8f0 75%),
        linear-gradient(-45deg, transparent 75%, #e2e8f0 75%);
      background-size: 12px 12px;
      background-position: 0 0, 0 6px, 6px -6px, -6px 0;
    }

    .thumb-wrap img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
      display: block;
    }

    .card-checkbox {
      position: absolute;
      top: 5px;
      left: 5px;
      width: 20px;
      height: 20px;
      accent-color: #2563eb;
      cursor: pointer;
      z-index: 2;
    }

    .zoom-btn {
      position: absolute;
      top: 5px;
      right: 5px;
      width: 24px;
      height: 24px;
      border-radius: 6px;
      border: 1px solid rgba(148, 163, 184, 0.5);
      background: rgba(255, 255, 255, 0.88);
      color: #334155;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      z-index: 2;
      touch-action: manipulation;
    }

    .zoom-btn:hover {
      background: #ffffff;
      color: #2563eb;
    }

    .card-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 4px 6px;
      background: #ffffff;
      border-top: 1px solid #f1f5f9;
      font-size: 10px;
      color: #475569;
    }

    .meta-size {
      font-variant-numeric: tabular-nums;
    }

    .meta-ext {
      font-weight: 700;
      text-transform: uppercase;
      color: #2563eb;
      background: #eff6ff;
      padding: 1px 4px;
      border-radius: 3px;
    }

    /* Folder input in header/filters & Floating Download Button */
    .folder-input-wrap {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 140px;
      max-width: 240px;
      flex: 1;
    }

    .folder-label {
      font-size: 12px;
      color: #475569;
      white-space: nowrap;
    }

    .folder-input {
      flex: 1;
      min-width: 0;
      height: 32px;
      padding: 0 8px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      font-size: 12px;
      color: #1e293b;
      background: #ffffff;
      outline: none;
    }

    .download-fab {
      position: absolute;
      right: 16px;
      bottom: 18px;
      z-index: 15;
      height: 44px;
      padding: 0 20px;
      border-radius: 999px;
      border: none;
      background: linear-gradient(135deg, #2563eb, #3b82f6);
      color: #ffffff;
      font-size: 13px;
      font-weight: 700;
      box-shadow: 0 6px 18px rgba(37, 99, 235, 0.42);
      cursor: pointer;
      white-space: nowrap;
      touch-action: manipulation;
      transition: transform 0.15s, opacity 0.15s, background-color 0.15s;
    }

    .download-fab:hover:not(:disabled) {
      transform: translateY(-1px);
      background: linear-gradient(135deg, #1d4ed8, #2563eb);
    }

    .download-fab:disabled {
      background: #94a3b8;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.18);
      cursor: not-allowed;
      opacity: 0.78;
    }

    /* Hover Preview (PC) */
    .hover-preview {
      position: fixed;
      z-index: 2147483647;
      pointer-events: none;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 8px;
      box-shadow: 0 12px 28px rgba(15, 23, 42, 0.25);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      max-width: 280px;
    }

    .hover-preview img {
      display: block;
      max-width: 264px;
      max-height: 264px;
      object-fit: contain;
      border-radius: 4px;
      background-color: #f1f5f9;
      background-image:
        linear-gradient(45deg, #e2e8f0 25%, transparent 25%),
        linear-gradient(-45deg, #e2e8f0 25%, transparent 25%),
        linear-gradient(45deg, transparent 75%, #e2e8f0 75%),
        linear-gradient(-45deg, transparent 75%, #e2e8f0 75%);
      background-size: 12px 12px;
      background-position: 0 0, 0 6px, 6px -6px, -6px 0;
    }

    .hover-preview-info {
      font-size: 11px;
      color: #475569;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    /* Tap Lightbox (Mobile & PC) */
    .lightbox {
      position: absolute;
      inset: 0;
      z-index: 20;
      background: rgba(15, 23, 42, 0.92);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      padding: 12px;
      gap: 10px;
    }

    .lightbox-stage {
      flex: 1;
      width: 100%;
      min-height: 0;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .lightbox img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
      border-radius: 6px;
      background-color: #f1f5f9;
      background-image:
        linear-gradient(45deg, #e2e8f0 25%, transparent 25%),
        linear-gradient(-45deg, #e2e8f0 25%, transparent 25%),
        linear-gradient(45deg, transparent 75%, #e2e8f0 75%),
        linear-gradient(-45deg, transparent 75%, #e2e8f0 75%);
      background-size: 16px 16px;
      background-position: 0 0, 0 8px, 8px -8px, -8px 0;
    }

    .lightbox-info {
      color: #e2e8f0;
      font-size: 13px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    .lightbox-bar {
      width: 100%;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 8px;
    }

    .lightbox-bar .btn {
      height: 42px;
      padding: 0 14px;
      font-size: 14px;
    }

    .btn-lightbox-select.is-selected {
      background: #10b981;
      color: #ffffff;
      border-color: #059669;
    }

    /* Toast */
    .toast {
      position: absolute;
      bottom: 66px;
      left: 50%;
      transform: translateX(-50%);
      background: #0f172a;
      color: #ffffff;
      padding: 8px 14px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 500;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
      z-index: 30;
      white-space: nowrap;
      max-width: 90%;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .toast.error {
      background: #dc2626;
    }

    .toast.success {
      background: #059669;
    }

    /* Touch / Mobile Responsive UI */
    @media (pointer: coarse), (max-width: 768px) {
      .fab {
        width: 56px;
        height: 56px;
        right: 16px;
        bottom: 20px;
      }

      .overlay {
        padding: 0;
      }

      .modal {
        font-size: 15px;
      }

      .header {
        padding: 12px 14px;
      }

      .header h1 {
        font-size: 16px;
      }

      .badge {
        font-size: 13px;
        padding: 3px 10px;
      }

      .icon-btn {
        width: 42px;
        height: 42px;
      }

      .filters {
        padding: 10px 14px;
        gap: 10px;
      }

      .filter-item {
        font-size: 14px;
      }

      .filter-item select,
      .filter-item input {
        height: 40px;
        font-size: 15px;
        padding: 0 10px;
      }

      .btn {
        height: 40px;
        padding: 0 14px;
        font-size: 14px;
      }

      .selection-count {
        font-size: 14px;
      }

      .hover-zoom-option,
      .hover-preview {
        display: none !important;
      }

      .grid-container {
        padding: calc(var(--topbar-height, 0px) + 12px) 12px 88px;
      }

      .image-grid {
        grid-template-columns: repeat(2, 1fr);
        gap: 10px;
      }

      .card-checkbox {
        width: 26px;
        height: 26px;
        top: 8px;
        left: 8px;
      }

      .zoom-btn {
        width: 36px;
        height: 36px;
        top: 8px;
        right: 8px;
        border-radius: 8px;
      }

      .card-meta {
        padding: 6px 8px;
        font-size: 12px;
      }

      .folder-label {
        font-size: 13px;
      }

      .folder-input {
        height: 40px;
        font-size: 15px;
      }

      .download-fab {
        right: 14px;
        bottom: 16px;
        height: 48px;
        padding: 0 20px;
        font-size: 14px;
      }

      .toast {
        bottom: 76px;
        font-size: 14px;
        padding: 10px 16px;
      }
    }

    /* Landscape Mobile Optimization */
    @media (orientation: landscape) and (max-height: 600px) {
      .header {
        padding: 6px 12px;
      }

      .icon-btn {
        width: 34px;
        height: 34px;
      }

      .filters {
        padding: 6px 12px;
        gap: 6px;
        flex-direction: row;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
      }

      .filter-row {
        flex: 1 1 auto;
        gap: 6px;
      }

      .filter-item select,
      .filter-item input {
        height: 32px;
        font-size: 13px;
      }

      .action-row {
        gap: 6px;
      }

      .btn {
        height: 32px;
        padding: 0 10px;
        font-size: 12px;
      }

      .grid-container {
        padding: calc(var(--topbar-height, 0px) + 8px) 12px 72px;
      }

      .image-grid {
        grid-template-columns: repeat(4, 1fr);
        gap: 8px;
      }

      .card-checkbox {
        width: 22px;
        height: 22px;
        top: 6px;
        left: 6px;
      }

      .zoom-btn {
        width: 30px;
        height: 30px;
        top: 6px;
        right: 6px;
      }

      .card-meta {
        padding: 4px 6px;
        font-size: 11px;
      }

      .folder-input {
        height: 32px;
        font-size: 13px;
      }

      .download-fab {
        right: 14px;
        bottom: 12px;
        height: 40px;
        padding: 0 16px;
        font-size: 13px;
      }

      .lightbox {
        padding: 8px;
        gap: 6px;
      }

      .lightbox-bar .btn {
        height: 36px;
        font-size: 13px;
      }

      .toast {
        bottom: 56px;
      }
    }
  `;

  const container = document.createElement('div');
  container.innerHTML = `
    <button id="pidFab" class="fab" type="button" title="ページ画像ダウンローダーを開く" aria-label="ページ画像ダウンローダーを開く">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="3" ry="3"></rect>
        <circle cx="8.5" cy="8.5" r="1.5"></circle>
        <polyline points="21 15 16 10 5 21"></polyline>
      </svg>
    </button>

    <div id="pidOverlay" class="overlay" hidden>
      <div class="modal" role="dialog" aria-modal="true" aria-label="ページ画像ダウンローダー">
        <div id="topBar" class="top-bar">
        <header class="header">
          <div class="header-title">
            <h1>ページ画像ダウンローダー <small style="font-weight:500;color:#64748b;font-size:11px;">v1.10.0</small></h1>
            <span id="totalBadge" class="badge">0件</span>
          </div>
          <div class="header-actions">
            <button id="refreshBtn" class="icon-btn" type="button" title="再取得" aria-label="再取得">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="23 4 23 10 17 10"></polyline>
                <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
              </svg>
            </button>
            <button id="closeBtn" class="icon-btn" type="button" title="閉じる" aria-label="閉じる">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>
        </header>

        <section class="filters">
          <div class="filter-row">
            <label class="filter-item">
              <span>最小サイズ</span>
              <select id="minSizeFilter">
                <option value="0">すべて</option>
                <option value="50" selected>50px以上</option>
                <option value="100">100px以上</option>
                <option value="200">200px以上</option>
                <option value="400">400px以上</option>
                <option value="600">600px以上</option>
              </select>
            </label>
            <label class="filter-item">
              <span>形式</span>
              <select id="formatFilter">
                <option value="all">すべて</option>
                <option value="jpg">JPG / JPEG</option>
                <option value="png">PNG</option>
                <option value="webp">WebP</option>
                <option value="gif">GIF</option>
                <option value="svg">SVG</option>
              </select>
            </label>
            <label class="filter-item">
              <span>列数</span>
              <select id="columnCountSelect">
                <option value="auto">自動</option>
                <option value="2">2列</option>
                <option value="3">3列</option>
                <option value="4">4列</option>
                <option value="5">5列</option>
                <option value="6">6列</option>
                <option value="8">8列</option>
              </select>
            </label>
            <label class="filter-item filter-search">
              <input type="search" id="searchInput" placeholder="URLやaltで絞り込み...">
            </label>
            <div class="folder-input-wrap">
              <label for="subfolderInput" class="folder-label">サブフォルダ:</label>
              <input type="text" id="subfolderInput" class="folder-input" placeholder="任意 (例: page-images)">
            </div>
          </div>

          <div class="action-row">
            <div class="select-buttons">
              <button id="selectAllBtn" class="btn btn-secondary" type="button">表示中をすべて選択</button>
              <button id="deselectAllBtn" class="btn btn-secondary" type="button">選択解除</button>
            </div>
            <div class="action-right">
              <label class="hover-zoom-option" title="マウスカーソルを乗せたとき拡大プレビューを表示します">
                <input type="checkbox" id="hoverZoomToggle" checked>
                <span>ホバーで拡大</span>
              </label>
              <label class="hover-zoom-option" style="display:inline-flex !important;" title="選択した画像を1つのZIPファイルにまとめてダウンロードします">
                <input type="checkbox" id="zipToggle">
                <span>ZIPでまとめる</span>
              </label>
              <span id="selectionCount" class="selection-count">0件選択中</span>
            </div>
          </div>
        </section>
        </div>

        <main id="gridContainer" class="grid-container">
          <div id="statusMessage" class="status-message">画像を読み込んでいます...</div>
          <div id="imageGrid" class="image-grid" hidden></div>
        </main>

        <button id="downloadBtn" class="download-fab" type="button" disabled>
          選択した画像をダウンロード (0)
        </button>

        <div id="lightbox" class="lightbox" hidden>
          <div class="lightbox-stage">
            <img id="lightboxImg" alt="">
          </div>
          <div id="lightboxInfo" class="lightbox-info"></div>
          <div class="lightbox-bar">
            <button id="lightboxPrevBtn" class="btn btn-secondary" type="button">← 前へ</button>
            <button id="lightboxSelectBtn" class="btn btn-secondary btn-lightbox-select" type="button">選択する</button>
            <button id="lightboxNextBtn" class="btn btn-secondary" type="button">次へ →</button>
            <button id="lightboxCloseBtn" class="btn btn-secondary" type="button">閉じる</button>
          </div>
        </div>

        <div id="toast" class="toast" hidden></div>
      </div>

      <div id="hoverPreview" class="hover-preview" hidden>
        <img id="hoverPreviewImg" alt="">
        <div id="hoverPreviewInfo" class="hover-preview-info"></div>
      </div>
    </div>
  `;

  shadow.appendChild(style);
  shadow.appendChild(container);
  document.documentElement.appendChild(host);

  const $ = (sel) => shadow.getElementById(sel);
  const fabBtn = $('pidFab');
  const overlay = $('pidOverlay');
  const topBar = $('topBar');
  const modalEl = shadow.querySelector('.modal');
  const totalBadge = $('totalBadge');
  const refreshBtn = $('refreshBtn');
  const closeBtn = $('closeBtn');
  const minSizeFilter = $('minSizeFilter');
  const formatFilter = $('formatFilter');
  const columnCountSelect = $('columnCountSelect');
  const searchInput = $('searchInput');
  const selectAllBtn = $('selectAllBtn');
  const deselectAllBtn = $('deselectAllBtn');
  const hoverZoomToggle = $('hoverZoomToggle');
  const zipToggle = $('zipToggle');
  const selectionCount = $('selectionCount');
  const gridContainer = $('gridContainer');
  const statusMessage = $('statusMessage');
  const imageGrid = $('imageGrid');
  const subfolderInput = $('subfolderInput');
  const downloadBtn = $('downloadBtn');
  const hoverPreview = $('hoverPreview');
  const hoverPreviewImg = $('hoverPreviewImg');
  const hoverPreviewInfo = $('hoverPreviewInfo');
  const lightbox = $('lightbox');
  const lightboxImg = $('lightboxImg');
  const lightboxInfo = $('lightboxInfo');
  const lightboxPrevBtn = $('lightboxPrevBtn');
  const lightboxNextBtn = $('lightboxNextBtn');
  const lightboxSelectBtn = $('lightboxSelectBtn');
  const lightboxCloseBtn = $('lightboxCloseBtn');
  const toastEl = $('toast');

  let currentLightboxIndex = -1;

  // 初期設定の反映
  hoverZoomToggle.checked = Boolean(getSetting(STORAGE_KEY_HOVER_ZOOM, true));
  const isAndroidDefaultZip = /Android/i.test(navigator.userAgent);
  zipToggle.checked = Boolean(getSetting(STORAGE_KEY_ZIP, isAndroidDefaultZip));
  fabBtn.hidden = !getSetting(STORAGE_KEY_SHOW_FAB, true);

  function applyColumnCount() {
    const val = columnCountSelect.value;
    if (val === 'auto') {
      imageGrid.style.gridTemplateColumns = '';
    } else {
      const cols = Number(val) || 4;
      imageGrid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    }
  }

  const savedCols = String(getSetting(STORAGE_KEY_COLUMNS, 'auto'));
  if (['auto', '2', '3', '4', '5', '6', '8'].includes(savedCols)) {
    columnCountSelect.value = savedCols;
  }
  applyColumnCount();

  const savedMinSize = String(getSetting(STORAGE_KEY_MIN_SIZE, '50'));
  if (['0', '50', '100', '200', '400', '600'].includes(savedMinSize)) {
    minSizeFilter.value = savedMinSize;
  }

  function showToast(message, type = 'info') {
    if (toastTimer) clearTimeout(toastTimer);
    toastEl.textContent = message;
    toastEl.className = `toast ${type}`;
    toastEl.hidden = false;
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 3000);
  }

  function showStatus(message) {
    hideHoverPreview();
    imageGrid.hidden = true;
    statusMessage.hidden = false;
    statusMessage.textContent = message;
  }

  function detectExtension(url) {
    if (!url) return '';
    if (url.startsWith('data:image/')) {
      const match = url.match(/^data:image\/([a-zA-Z0-9+.-]+)[;,]/);
      if (!match) return '';
      const subtype = match[1].toLowerCase();
      if (subtype === 'jpeg') return 'jpg';
      if (subtype === 'svg+xml') return 'svg';
      return subtype;
    }

    try {
      const parsed = new URL(url);
      const pathname = parsed.pathname.toLowerCase();
      const extMatch = pathname.match(/\.([a-z0-9]{2,5})$/);
      if (extMatch) {
        const ext = extMatch[1];
        if (ext === 'jpeg') return 'jpg';
        if (['jpg', 'png', 'webp', 'gif', 'svg', 'avif', 'bmp', 'ico'].includes(ext)) {
          return ext;
        }
      }
      const formatParam =
        parsed.searchParams.get('format') ||
        parsed.searchParams.get('fm') ||
        parsed.searchParams.get('f');
      if (formatParam) {
        const norm = formatParam.toLowerCase();
        if (norm === 'jpeg') return 'jpg';
        if (['jpg', 'png', 'webp', 'gif', 'svg', 'avif'].includes(norm)) {
          return norm;
        }
      }
    } catch {
      return '';
    }
    return '';
  }

  function collectImagesFromPage() {
    const results = new Map();

    const addImage = (rawUrl, alt, width, height) => {
      if (!rawUrl || typeof rawUrl !== 'string') return;
      const trimmed = rawUrl.trim();
      if (!trimmed || trimmed.startsWith('blob:')) return;

      let absUrl;
      try {
        absUrl = new URL(trimmed, document.baseURI).href;
      } catch {
        return;
      }

      if (!/^https?:|^data:image\//i.test(absUrl)) return;

      const w = Math.round(Number(width) || 0);
      const h = Math.round(Number(height) || 0);
      const existing = results.get(absUrl);
      if (!existing) {
        results.set(absUrl, {
          url: absUrl,
          alt: (alt || '').trim(),
          width: w,
          height: h,
          ext: detectExtension(absUrl)
        });
      } else {
        if (w * h > existing.width * existing.height) {
          existing.width = w;
          existing.height = h;
        }
        if (!existing.alt && alt) {
          existing.alt = alt.trim();
        }
      }
    };

    for (const img of document.images) {
      if (host.contains(img)) continue;
      const src =
        img.currentSrc ||
        img.src ||
        img.getAttribute('data-src') ||
        img.getAttribute('data-original') ||
        '';
      const w = img.naturalWidth || img.width || 0;
      const h = img.naturalHeight || img.height || 0;
      addImage(src, img.alt, w, h);
    }

    const urlRegex = /url\(\s*(['"]?)(.*?)\1\s*\)/g;
    const elements = document.querySelectorAll('*');
    for (const el of elements) {
      if (el === host || host.contains(el)) continue;
      const styleComp = window.getComputedStyle(el);
      const bg = styleComp.backgroundImage;
      if (!bg || bg === 'none' || !bg.includes('url(')) continue;

      const rect = el.getBoundingClientRect();
      let match;
      urlRegex.lastIndex = 0;
      while ((match = urlRegex.exec(bg)) !== null) {
        addImage(match[2], '', rect.width, rect.height);
      }
    }

    return Array.from(results.values());
  }

  function updateSelectionUI() {
    const count = selectedUrls.size;
    selectionCount.textContent = `${count}件選択中`;
    downloadBtn.textContent = `選択した画像をダウンロード (${count})`;
    downloadBtn.disabled = count === 0;
  }

  function applyFilters() {
    const minSize = Number(minSizeFilter.value) || 0;
    const format = formatFilter.value;
    const query = searchInput.value.trim().toLowerCase();

    filteredImages = allImages.filter((item) => {
      if (minSize > 0 && item.width > 0 && item.height > 0) {
        if (Math.min(item.width, item.height) < minSize) {
          return false;
        }
      }
      if (format !== 'all' && item.ext !== format) {
        return false;
      }
      if (query) {
        const hay = `${item.url} ${item.alt}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    renderGrid();
  }

  function toggleCardSelection(url, card, checkbox) {
    if (selectedUrls.has(url)) {
      selectedUrls.delete(url);
      card.classList.remove('selected');
      checkbox.checked = false;
    } else {
      selectedUrls.add(url);
      card.classList.add('selected');
      checkbox.checked = true;
    }
    updateSelectionUI();
  }

  function positionHoverPreview(clientX, clientY) {
    if (hoverPreview.hidden) return;
    lastPointerPos = { x: clientX, y: clientY };

    const offset = 14;
    const margin = 8;
    const rect = hoverPreview.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = clientX + offset;
    if (left + rect.width + margin > vw) {
      left = clientX - rect.width - offset;
    }
    left = Math.max(margin, Math.min(left, vw - rect.width - margin));

    let top = clientY + offset;
    if (top + rect.height + margin > vh) {
      top = clientY - rect.height - offset;
    }
    top = Math.max(margin, Math.min(top, vh - rect.height - margin));

    hoverPreview.style.left = `${left}px`;
    hoverPreview.style.top = `${top}px`;
  }

  function canHoverZoom() {
    return (
      hoverZoomToggle.checked &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches
    );
  }

  function showHoverPreview(item, event) {
    if (!canHoverZoom()) return;
    if (event && event.pointerType && event.pointerType !== 'mouse') return;
    hoverPreviewImg.src = item.url;
    const sizeText = item.width > 0 && item.height > 0 ? `${item.width}×${item.height}` : 'サイズ不明';
    const extText = (item.ext || 'IMG').toUpperCase();
    hoverPreviewInfo.textContent = `${sizeText} · ${extText}`;
    hoverPreview.hidden = false;
    positionHoverPreview(event.clientX, event.clientY);
  }

  function hideHoverPreview() {
    hoverPreview.hidden = true;
  }

  function updateLightboxSelectBtn(url) {
    const isSel = selectedUrls.has(url);
    lightboxSelectBtn.textContent = isSel ? '選択済み ✓' : '選択する';
    lightboxSelectBtn.classList.toggle('is-selected', isSel);
  }

  function openLightbox(index) {
    if (index < 0 || index >= filteredImages.length) return;
    hideHoverPreview();
    currentLightboxIndex = index;
    const item = filteredImages[index];
    lightboxImg.src = item.url;
    const sizeText = item.width > 0 && item.height > 0 ? `${item.width}×${item.height}` : 'サイズ不明';
    const extText = (item.ext || 'IMG').toUpperCase();
    lightboxInfo.textContent = `${index + 1} / ${filteredImages.length} ・ ${sizeText} ・ ${extText}`;
    lightboxPrevBtn.disabled = index === 0;
    lightboxNextBtn.disabled = index === filteredImages.length - 1;
    updateLightboxSelectBtn(item.url);
    lightbox.hidden = false;
  }

  function renderGrid() {
    imageGrid.innerHTML = '';

    if (allImages.length === 0) {
      showStatus('このページでは画像が見つかりませんでした。');
      return;
    }

    if (filteredImages.length === 0) {
      showStatus('フィルター条件に一致する画像がありません。');
      return;
    }

    statusMessage.hidden = true;
    imageGrid.hidden = false;

    const fragment = document.createDocumentFragment();

    filteredImages.forEach((item, index) => {
      const card = document.createElement('div');
      card.className = 'image-card';
      if (selectedUrls.has(item.url)) {
        card.classList.add('selected');
      }
      card.title = item.alt ? `${item.alt}\n${item.url}` : item.url;

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'card-checkbox';
      checkbox.checked = selectedUrls.has(item.url);
      checkbox.setAttribute('aria-label', '画像を選択');

      const zoomBtn = document.createElement('button');
      zoomBtn.type = 'button';
      zoomBtn.className = 'zoom-btn';
      zoomBtn.title = '拡大表示';
      zoomBtn.setAttribute('aria-label', '拡大表示');
      zoomBtn.innerHTML = `
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="11" cy="11" r="7"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          <line x1="11" y1="8" x2="11" y2="14"></line>
          <line x1="8" y1="11" x2="14" y2="11"></line>
        </svg>
      `;

      const thumbWrap = document.createElement('div');
      thumbWrap.className = 'thumb-wrap';

      const img = document.createElement('img');
      img.src = item.url;
      img.alt = item.alt || '';
      img.loading = 'lazy';

      const meta = document.createElement('div');
      meta.className = 'card-meta';

      const sizeSpan = document.createElement('span');
      sizeSpan.className = 'meta-size';
      sizeSpan.textContent =
        item.width > 0 && item.height > 0 ? `${item.width}×${item.height}` : 'サイズ不明';

      const extSpan = document.createElement('span');
      extSpan.className = 'meta-ext';
      extSpan.textContent = item.ext || 'IMG';

      img.addEventListener('load', () => {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          if (item.width === 0 || item.height === 0) {
            item.width = img.naturalWidth;
            item.height = img.naturalHeight;
          }
          sizeSpan.textContent = `${img.naturalWidth}×${img.naturalHeight}`;
        }
      });

      img.addEventListener('error', () => {
        sizeSpan.textContent = '読込不可';
      });

      let longPressTimer = null;
      let longPressTriggered = false;
      let startPos = { x: 0, y: 0 };

      const clearLongPress = () => {
        if (longPressTimer) {
          clearTimeout(longPressTimer);
          longPressTimer = null;
        }
      };

      thumbWrap.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' || e.target === checkbox || e.target.closest('.zoom-btn')) return;
        longPressTriggered = false;
        startPos = { x: e.clientX, y: e.clientY };
        clearLongPress();
        longPressTimer = setTimeout(() => {
          longPressTriggered = true;
          openLightbox(index);
        }, 450);
      });

      thumbWrap.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'mouse') {
          if (!hoverPreview.hidden) {
            positionHoverPreview(e.clientX, e.clientY);
          }
          return;
        }
        if (longPressTimer) {
          const dx = Math.abs(e.clientX - startPos.x);
          const dy = Math.abs(e.clientY - startPos.y);
          if (dx > 10 || dy > 10) clearLongPress();
        }
      });

      thumbWrap.addEventListener('pointerup', clearLongPress);
      thumbWrap.addEventListener('pointercancel', clearLongPress);

      checkbox.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleCardSelection(item.url, card, checkbox);
      });

      zoomBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openLightbox(index);
      });

      card.addEventListener('click', () => {
        if (longPressTriggered) {
          longPressTriggered = false;
          return;
        }
        toggleCardSelection(item.url, card, checkbox);
      });

      thumbWrap.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse') {
          showHoverPreview(item, e);
        }
      });

      thumbWrap.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'mouse') {
          hideHoverPreview();
        }
      });

      thumbWrap.appendChild(checkbox);
      thumbWrap.appendChild(zoomBtn);
      thumbWrap.appendChild(img);
      meta.appendChild(sizeSpan);
      meta.appendChild(extSpan);
      card.appendChild(thumbWrap);
      card.appendChild(meta);
      fragment.appendChild(card);
    });

    imageGrid.appendChild(fragment);
  }

  let lastScrollTop = 0;

  function updateTopBarHeight() {
    if (!topBar || !modalEl) return;
    const h = topBar.offsetHeight || 0;
    modalEl.style.setProperty('--topbar-height', `${h}px`);
  }

  function showTopBar() {
    if (topBar) topBar.classList.remove('hidden-bar');
  }

  function refreshImages() {
    showTopBar();
    lastScrollTop = 0;
    gridContainer.scrollTop = 0;
    showStatus('画像を読み込んでいます...');
    selectedUrls.clear();
    updateSelectionUI();

    allImages = collectImagesFromPage();
    totalBadge.textContent = `${allImages.length}件`;
    applyFilters();
    updateTopBarHeight();
  }

  let isScrolling = false;

  async function scrollToPageBottom() {
    const startX = window.scrollX;
    const startY = window.scrollY;
    const viewHeight = window.innerHeight || document.documentElement.clientHeight || 800;
    const step = Math.max(300, Math.floor(viewHeight * 0.85));
    const maxSteps = 30;

    let currentY = 0;
    window.scrollTo(0, 0);
    await new Promise((r) => setTimeout(r, 80));

    for (let i = 0; i < maxSteps; i++) {
      const scrollHeight = Math.max(
        document.body ? document.body.scrollHeight : 0,
        document.documentElement ? document.documentElement.scrollHeight : 0
      );
      const maxY = Math.max(0, scrollHeight - viewHeight);
      if (currentY >= maxY) {
        break;
      }
      currentY = Math.min(currentY + step, maxY);
      window.scrollTo(0, currentY);
      await new Promise((r) => setTimeout(r, 140));
    }

    await new Promise((r) => setTimeout(r, 250));
    window.scrollTo(startX, startY);
  }

  async function openModal() {
    if (isScrolling || isOpen) return;
    isScrolling = true;
    fabBtn.disabled = true;
    fabBtn.style.opacity = '0.5';

    try {
      await scrollToPageBottom();
    } finally {
      isScrolling = false;
      fabBtn.disabled = false;
      fabBtn.style.opacity = '';
    }

    isOpen = true;
    overlay.hidden = false;
    refreshImages();
  }

  function closeModal() {
    isOpen = false;
    hideHoverPreview();
    lightbox.hidden = true;
    overlay.hidden = true;
  }

  function sanitizeFilenamePart(name) {
    return name
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
      .replace(/\s+/g, '_')
      .slice(0, 120);
  }

  function buildDownloadFilename(url, ext, index, subfolder) {
    let baseName = '';
    if (url.startsWith('data:')) {
      baseName = `image_${index + 1}`;
    } else {
      try {
        const parsed = new URL(url);
        const segments = parsed.pathname.split('/').filter(Boolean);
        const last = segments.length > 0 ? decodeURIComponent(segments[segments.length - 1]) : '';
        baseName = sanitizeFilenamePart(last);
      } catch {
        baseName = '';
      }
    }

    if (!baseName) {
      baseName = `image_${index + 1}`;
    }

    const hasExt = /\.[a-z0-9]{2,5}$/i.test(baseName);
    if (!hasExt && ext) {
      baseName = `${baseName}.${ext}`;
    }

    if (subfolder) {
      const cleanFolder = subfolder
        .split(/[\\/]/)
        .map((part) => sanitizeFilenamePart(part))
        .filter(Boolean)
        .join('/');
      if (cleanFolder) {
        return `${cleanFolder}/${baseName}`;
      }
    }

    return baseName;
  }

  function triggerAnchorDownload(blobUrl, filename) {
    const flatName = (filename || 'image').split('/').pop() || 'image';
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = flatName;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 1500);
  }

  function dataUrlToBlob(dataUrl) {
    const parts = dataUrl.split(',');
    const header = parts[0] || '';
    const body = parts[1] || '';
    const mimeMatch = header.match(/data:([^;]+)/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const isBase64 = header.includes(';base64');

    if (isBase64) {
      const bin = atob(body);
      const len = bin.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return new Blob([bytes], { type: mime });
    }
    return new Blob([decodeURIComponent(body)], { type: mime });
  }

  function downloadViaXhr(url, filename) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest !== 'function') {
        reject(new Error('GM_xmlhttpRequest unavailable'));
        return;
      }
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        responseType: 'blob',
        timeout: 15000,
        headers: {
          Referer: location.href
        },
        onload: (res) => {
          if (res.status >= 200 && res.status < 300 && res.response) {
            const blobUrl = URL.createObjectURL(res.response);
            triggerAnchorDownload(blobUrl, filename);
            setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
            resolve();
          } else {
            reject(new Error(`HTTP ${res.status}`));
          }
        },
        onerror: (err) => reject(err || new Error('GM_xmlhttpRequest error')),
        ontimeout: () => reject(new Error('GM_xmlhttpRequest timeout'))
      });
    });
  }

  async function downloadViaFetch(url, filename) {
    const res = await fetch(url, { mode: 'cors', credentials: 'include' });
    if (!res.ok) throw new Error(`Fetch HTTP ${res.status}`);
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    triggerAnchorDownload(blobUrl, filename);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
  }

  function downloadViaGmDownload(url, filename) {
    return new Promise((resolve, reject) => {
      if (typeof GM_download !== 'function') {
        reject(new Error('GM_download unavailable'));
        return;
      }
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('GM_download timeout'));
        }
      }, 4500);

      try {
        GM_download({
          url,
          name: filename,
          saveAs: false,
          onload: () => {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              resolve();
            }
          },
          onerror: (err) => {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              reject(err || new Error('GM_download error'));
            }
          },
          ontimeout: () => {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              reject(new Error('GM_download timeout'));
            }
          }
        });
      } catch (err) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      }
    });
  }

  async function downloadSingleImage(url, filename) {
    if (url.startsWith('data:')) {
      try {
        const blob = dataUrlToBlob(url);
        const blobUrl = URL.createObjectURL(blob);
        triggerAnchorDownload(blobUrl, filename);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
      } catch {
        triggerAnchorDownload(url, filename);
      }
      return;
    }

    const isAndroid = /Android/i.test(navigator.userAgent);
    if (isAndroid) {
      // Android Firefox の Tampermonkey では GM_download が無反応になることがあるため
      // GM_xmlhttpRequest (Blob) -> <a download> を優先する
      try {
        await downloadViaXhr(url, filename);
        return;
      } catch {
        // Fallback to fetch / GM_download
      }
      try {
        await downloadViaFetch(url, filename);
        return;
      } catch {
        await downloadViaGmDownload(url, filename);
      }
      return;
    }

    try {
      await downloadViaGmDownload(url, filename);
    } catch {
      try {
        await downloadViaXhr(url, filename);
      } catch {
        await downloadViaFetch(url, filename);
      }
    }
  }

  const CRC32_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function createZipBlob(files) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    const now = new Date();
    const dosTime =
      ((now.getHours() & 0x1f) << 11) |
      ((now.getMinutes() & 0x3f) << 5) |
      ((now.getSeconds() >> 1) & 0x1f);
    const dosDate =
      (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
      (((now.getMonth() + 1) & 0x0f) << 5) |
      (now.getDate() & 0x1f);

    for (const file of files) {
      const nameBytes = encoder.encode(file.name);
      const data = file.data;
      const crc = crc32(data);
      const size = data.length;

      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      localHeader.set(nameBytes, 30);

      localParts.push(localHeader, data);

      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      centralHeader.set(nameBytes, 46);

      centralParts.push(centralHeader);
      offset += localHeader.length + size;
    }

    let centralSize = 0;
    for (const part of centralParts) {
      centralSize += part.length;
    }

    const endRecord = new Uint8Array(22);
    const ev = new DataView(endRecord.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, endRecord], { type: 'application/zip' });
  }

  function makeUniqueZipEntryName(rawName, usedNames) {
    const clean = (rawName || 'image').split('/').pop() || 'image';
    if (!usedNames.has(clean)) {
      usedNames.add(clean);
      return clean;
    }
    const dotIdx = clean.lastIndexOf('.');
    const stem = dotIdx > 0 ? clean.slice(0, dotIdx) : clean;
    const ext = dotIdx > 0 ? clean.slice(dotIdx) : '';
    let counter = 2;
    while (usedNames.has(`${stem}_${counter}${ext}`)) {
      counter++;
    }
    const unique = `${stem}_${counter}${ext}`;
    usedNames.add(unique);
    return unique;
  }

  function fetchImageBytesViaXhr(url) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest !== 'function') {
        reject(new Error('GM_xmlhttpRequest unavailable'));
        return;
      }
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        responseType: 'arraybuffer',
        timeout: 15000,
        headers: {
          Referer: location.href
        },
        onload: (res) => {
          if (res.status >= 200 && res.status < 300 && res.response) {
            resolve(new Uint8Array(res.response));
          } else {
            reject(new Error(`HTTP ${res.status}`));
          }
        },
        onerror: (err) => reject(err || new Error('GM_xmlhttpRequest error')),
        ontimeout: () => reject(new Error('GM_xmlhttpRequest timeout'))
      });
    });
  }

  async function fetchImageBytes(url) {
    if (url.startsWith('data:')) {
      const blob = dataUrlToBlob(url);
      return new Uint8Array(await blob.arrayBuffer());
    }
    try {
      return await fetchImageBytesViaXhr(url);
    } catch {
      const res = await fetch(url, { mode: 'cors', credentials: 'include' });
      if (!res.ok) throw new Error(`Fetch HTTP ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    }
  }

  async function downloadAsZip(targets, subfolder) {
    const files = [];
    const usedNames = new Set();
    let failCount = 0;

    for (let i = 0; i < targets.length; i++) {
      downloadBtn.textContent = `ZIP作成中... (${i + 1}/${targets.length})`;
      const url = targets[i];
      const item = allImages.find((img) => img.url === url);
      const ext = item ? item.ext : detectExtension(url);
      const rawFilename = buildDownloadFilename(url, ext, i, '') || `image_${i + 1}`;
      const entryName = makeUniqueZipEntryName(rawFilename, usedNames);

      try {
        const bytes = await fetchImageBytes(url);
        files.push({ name: entryName, data: bytes });
      } catch (err) {
        console.warn('ZIP fetch failed:', url, err);
        failCount++;
      }
    }

    if (files.length === 0) {
      updateSelectionUI();
      showToast('画像の取得に失敗しました', 'error');
      return;
    }

    const zipBlob = createZipBlob(files);
    const blobUrl = URL.createObjectURL(zipBlob);
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const cleanFolder = subfolder ? sanitizeFilenamePart(subfolder) : '';
    const zipFilename = cleanFolder ? `${cleanFolder}.zip` : `images_${stamp}.zip`;

    triggerAnchorDownload(blobUrl, zipFilename);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
    updateSelectionUI();

    if (failCount === 0) {
      showToast(`${files.length}件をZIPでダウンロードしました`, 'success');
    } else {
      showToast(`${files.length}件をZIP保存（${failCount}件取得失敗）`, 'info');
    }
  }

  async function downloadSelectedImages() {
    const targets = Array.from(selectedUrls);
    if (targets.length === 0) return;

    downloadBtn.disabled = true;
    const subfolder = subfolderInput.value.trim();

    if (zipToggle.checked) {
      await downloadAsZip(targets, subfolder);
      return;
    }

    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < targets.length; i++) {
      downloadBtn.textContent = `ダウンロード中... (${i + 1}/${targets.length})`;
      const url = targets[i];
      const item = allImages.find((img) => img.url === url);
      const ext = item ? item.ext : detectExtension(url);
      const filename = buildDownloadFilename(url, ext, i, subfolder);

      try {
        await downloadSingleImage(url, filename);
        successCount++;
      } catch (err) {
        console.warn('Download failed:', url, err);
        failCount++;
      }

      if (i < targets.length - 1) {
        await new Promise((r) => setTimeout(r, 250));
      }
    }

    updateSelectionUI();

    if (failCount === 0) {
      showToast(`${successCount}件のダウンロードを開始しました`, 'success');
    } else {
      showToast(`${successCount}件成功 / ${failCount}件失敗しました`, 'error');
    }
  }

  // Event listeners
  fabBtn.addEventListener('click', openModal);
  closeBtn.addEventListener('click', closeModal);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeModal();
  });

  refreshBtn.addEventListener('click', refreshImages);
  minSizeFilter.addEventListener('change', () => {
    setSetting(STORAGE_KEY_MIN_SIZE, minSizeFilter.value);
    applyFilters();
  });
  formatFilter.addEventListener('change', applyFilters);
  columnCountSelect.addEventListener('change', () => {
    applyColumnCount();
    setSetting(STORAGE_KEY_COLUMNS, columnCountSelect.value);
  });
  searchInput.addEventListener('input', applyFilters);

  selectAllBtn.addEventListener('click', () => {
    for (const item of filteredImages) {
      selectedUrls.add(item.url);
    }
    renderGrid();
    updateSelectionUI();
  });

  deselectAllBtn.addEventListener('click', () => {
    selectedUrls.clear();
    renderGrid();
    updateSelectionUI();
  });

  downloadBtn.addEventListener('click', downloadSelectedImages);

  hoverPreviewImg.addEventListener('load', () => {
    if (!hoverPreview.hidden) {
      positionHoverPreview(lastPointerPos.x, lastPointerPos.y);
    }
  });

  gridContainer.addEventListener('scroll', () => {
    hideHoverPreview();
    if (!topBar || !isOpen) return;
    const currentScrollTop = Math.max(0, gridContainer.scrollTop);
    const threshold = 10;

    if (currentScrollTop <= threshold) {
      topBar.classList.remove('hidden-bar');
      lastScrollTop = currentScrollTop;
      return;
    }

    const delta = currentScrollTop - lastScrollTop;
    if (delta > threshold) {
      topBar.classList.add('hidden-bar');
      lastScrollTop = currentScrollTop;
    } else if (delta < -threshold) {
      topBar.classList.remove('hidden-bar');
      lastScrollTop = currentScrollTop;
    }
  });

  window.addEventListener('resize', () => {
    if (isOpen) {
      updateTopBarHeight();
    }
  });

  hoverZoomToggle.addEventListener('change', () => {
    if (!hoverZoomToggle.checked) hideHoverPreview();
    setSetting(STORAGE_KEY_HOVER_ZOOM, hoverZoomToggle.checked);
  });

  zipToggle.addEventListener('change', () => {
    setSetting(STORAGE_KEY_ZIP, zipToggle.checked);
  });

  lightboxPrevBtn.addEventListener('click', () => {
    if (currentLightboxIndex > 0) {
      openLightbox(currentLightboxIndex - 1);
    }
  });

  lightboxNextBtn.addEventListener('click', () => {
    if (currentLightboxIndex < filteredImages.length - 1) {
      openLightbox(currentLightboxIndex + 1);
    }
  });

  lightboxSelectBtn.addEventListener('click', () => {
    if (currentLightboxIndex < 0 || currentLightboxIndex >= filteredImages.length) return;
    const item = filteredImages[currentLightboxIndex];
    if (selectedUrls.has(item.url)) {
      selectedUrls.delete(item.url);
    } else {
      selectedUrls.add(item.url);
    }
    updateLightboxSelectBtn(item.url);
    updateSelectionUI();
    renderGrid();
  });

  lightboxCloseBtn.addEventListener('click', () => {
    lightbox.hidden = true;
  });
  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox || e.target.classList.contains('lightbox-stage')) {
      lightbox.hidden = true;
    }
  });

  document.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.key === 'Escape') {
      if (!lightbox.hidden) {
        lightbox.hidden = true;
      } else {
        closeModal();
      }
    }
  });

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('画像一覧を開く', openModal);
    GM_registerMenuCommand('右下ボタンの表示/非表示を切り替え', () => {
      const next = fabBtn.hidden;
      fabBtn.hidden = !next;
      setSetting(STORAGE_KEY_SHOW_FAB, next);
    });
  }
})();
