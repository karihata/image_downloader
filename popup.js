(() => {
  'use strict';

  const totalBadge = document.getElementById('totalBadge');
  const refreshBtn = document.getElementById('refreshBtn');
  const minSizeFilter = document.getElementById('minSizeFilter');
  const formatFilter = document.getElementById('formatFilter');
  const searchInput = document.getElementById('searchInput');
  const selectAllBtn = document.getElementById('selectAllBtn');
  const deselectAllBtn = document.getElementById('deselectAllBtn');
  const selectionCount = document.getElementById('selectionCount');
  const statusMessage = document.getElementById('statusMessage');
  const imageGrid = document.getElementById('imageGrid');
  const subfolderInput = document.getElementById('subfolderInput');
  const downloadBtn = document.getElementById('downloadBtn');
  const toastEl = document.getElementById('toast');
  const gridContainer = document.getElementById('gridContainer');
  const hoverZoomToggle = document.getElementById('hoverZoomToggle');
  const hoverPreview = document.getElementById('hoverPreview');
  const hoverPreviewImg = document.getElementById('hoverPreviewImg');
  const hoverPreviewInfo = document.getElementById('hoverPreviewInfo');
  const columnCountSelect = document.getElementById('columnCountSelect');

  const HOVER_ZOOM_STORAGE_KEY = 'pageImageDownloader.hoverZoom';
  const COLUMN_COUNT_STORAGE_KEY = 'pageImageDownloader.columnCount';
  const MIN_SIZE_STORAGE_KEY = 'pageImageDownloader.minSize';

  /** @type {Array<{url: string, alt: string, width: number, height: number, ext: string}>} */
  let allImages = [];
  /** @type {Array<{url: string, alt: string, width: number, height: number, ext: string}>} */
  let filteredImages = [];
  /** @type {Set<string>} */
  const selectedUrls = new Set();
  let toastTimer = null;

  function showToast(message, type = 'info') {
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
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

  let lastPointerPos = { x: 0, y: 0 };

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

  function showHoverPreview(item, event) {
    if (!hoverZoomToggle.checked) return;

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

  /**
   * アクティブタブのページ内で実行される画像収集関数
   */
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
          height: h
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

    // 1. <img> 要素
    for (const img of document.images) {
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

    // 2. CSS background-image
    const urlRegex = /url\(\s*(['"]?)(.*?)\1\s*\)/g;
    const elements = document.querySelectorAll('*');
    for (const el of elements) {
      const style = window.getComputedStyle(el);
      const bg = style.backgroundImage;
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
      if (minSize > 0) {
        const maxDim = Math.max(item.width, item.height);
        if (maxDim > 0 && maxDim < minSize) {
          return false;
        }
      }

      if (format !== 'all') {
        if (item.ext !== format) {
          return false;
        }
      }

      if (query) {
        const hay = `${item.url} ${item.alt}`.toLowerCase();
        if (!hay.includes(query)) {
          return false;
        }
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

    for (const item of filteredImages) {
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

      checkbox.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleCardSelection(item.url, card, checkbox);
      });

      card.addEventListener('click', () => {
        toggleCardSelection(item.url, card, checkbox);
      });

      thumbWrap.addEventListener('mouseenter', (e) => {
        showHoverPreview(item, e);
      });

      thumbWrap.addEventListener('mousemove', (e) => {
        if (!hoverPreview.hidden) {
          positionHoverPreview(e.clientX, e.clientY);
        }
      });

      thumbWrap.addEventListener('mouseleave', hideHoverPreview);

      thumbWrap.appendChild(checkbox);
      thumbWrap.appendChild(img);
      meta.appendChild(sizeSpan);
      meta.appendChild(extSpan);
      card.appendChild(thumbWrap);
      card.appendChild(meta);
      fragment.appendChild(card);
    }

    imageGrid.appendChild(fragment);
  }

  async function loadImagesFromActiveTab() {
    showStatus('画像を読み込んでいます...');
    selectedUrls.clear();
    updateSelectionUI();

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) {
        showStatus('アクティブなタブを取得できませんでした。');
        return;
      }

      if (tab.url && /^(chrome|edge|about|chrome-extension):/i.test(tab.url)) {
        showStatus('ブラウザの内部ページでは画像を取得できません。');
        return;
      }

      const injectionResults = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: collectImagesFromPage
      });

      const rawList = injectionResults?.[0]?.result || [];
      allImages = rawList.map((item) => ({
        ...item,
        ext: detectExtension(item.url)
      }));

      totalBadge.textContent = `${allImages.length}件`;
      applyFilters();
    } catch (err) {
      const msg = String(err?.message || '');
      if (/Cannot access (a chrome:\/\/|contents of)/i.test(msg)) {
        showStatus('ブラウザの内部ページや保護されたページでは画像を取得できません。');
      } else {
        console.warn('Failed to collect images:', err);
        showStatus('このページから画像を取得できませんでした。\n（保護されたページや権限のないページである可能性があります）');
      }
    }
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

    // 拡張子が不明かつサブフォルダも未指定なら、Chrome側のContent-Type自動補完に任せるためundefinedを返す
    if (!hasExt && !ext) {
      return undefined;
    }

    return baseName;
  }

  async function downloadSelectedImages() {
    const targets = Array.from(selectedUrls);
    if (targets.length === 0) return;

    downloadBtn.disabled = true;
    downloadBtn.textContent = 'ダウンロード中...';

    const subfolder = subfolderInput.value.trim();
    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < targets.length; i++) {
      const url = targets[i];
      const item = allImages.find((img) => img.url === url);
      const ext = item ? item.ext : detectExtension(url);
      const filename = buildDownloadFilename(url, ext, i, subfolder);

      try {
        const options = {
          url,
          conflictAction: 'uniquify',
          saveAs: false
        };
        if (filename) {
          options.filename = filename;
        }
        await chrome.downloads.download(options);
        successCount++;
      } catch (err) {
        console.error('Download failed:', url, err);
        failCount++;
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
  refreshBtn.addEventListener('click', loadImagesFromActiveTab);
  minSizeFilter.addEventListener('change', () => {
    try {
      localStorage.setItem(MIN_SIZE_STORAGE_KEY, minSizeFilter.value);
    } catch {
      // Ignore storage errors
    }
    applyFilters();
  });
  formatFilter.addEventListener('change', applyFilters);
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

  gridContainer.addEventListener('scroll', hideHoverPreview);

  hoverZoomToggle.addEventListener('change', () => {
    if (!hoverZoomToggle.checked) {
      hideHoverPreview();
    }
    try {
      localStorage.setItem(HOVER_ZOOM_STORAGE_KEY, hoverZoomToggle.checked ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  });

  try {
    const savedHoverZoom = localStorage.getItem(HOVER_ZOOM_STORAGE_KEY);
    if (savedHoverZoom !== null) {
      hoverZoomToggle.checked = savedHoverZoom === '1';
    }
  } catch {
    // Ignore storage errors
  }

  function applyColumnCount() {
    const cols = Number(columnCountSelect.value) || 4;
    imageGrid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  }

  columnCountSelect.addEventListener('change', () => {
    applyColumnCount();
    try {
      localStorage.setItem(COLUMN_COUNT_STORAGE_KEY, columnCountSelect.value);
    } catch {
      // Ignore storage errors
    }
  });

  try {
    const savedCols = localStorage.getItem(COLUMN_COUNT_STORAGE_KEY);
    if (savedCols && ['2', '3', '4', '5', '6'].includes(savedCols)) {
      columnCountSelect.value = savedCols;
    }
  } catch {
    // Ignore storage errors
  }
  applyColumnCount();

  try {
    const savedMinSize = localStorage.getItem(MIN_SIZE_STORAGE_KEY);
    if (savedMinSize && ['0', '50', '100', '200', '400', '600'].includes(savedMinSize)) {
      minSizeFilter.value = savedMinSize;
    }
  } catch {
    // Ignore storage errors
  }

  // Initialize
  loadImagesFromActiveTab();
})();
