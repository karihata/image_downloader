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
  const versionLabel = document.getElementById('versionLabel');
  const zipToggle = document.getElementById('zipToggle');
  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightboxImg');
  const lightboxInfo = document.getElementById('lightboxInfo');
  const lightboxPrevBtn = document.getElementById('lightboxPrevBtn');
  const lightboxSelectBtn = document.getElementById('lightboxSelectBtn');
  const lightboxNextBtn = document.getElementById('lightboxNextBtn');
  const lightboxCloseBtn = document.getElementById('lightboxCloseBtn');

  const HOVER_ZOOM_STORAGE_KEY = 'pageImageDownloader.hoverZoom';
  const COLUMN_COUNT_STORAGE_KEY = 'pageImageDownloader.columnCount';
  const MIN_SIZE_STORAGE_KEY = 'pageImageDownloader.minSize';
  const ZIP_STORAGE_KEY = 'pageImageDownloader.zipDownload';

  let currentLightboxIndex = -1;

  try {
    const manifestVersion = chrome.runtime.getManifest?.()?.version;
    if (manifestVersion && versionLabel) {
      versionLabel.textContent = `v${manifestVersion}`;
    }
  } catch {
    // Ignore
  }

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
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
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

  async function scrollToPageBottomInPage() {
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
      await new Promise((r) => setTimeout(r, 120));
    }

    await new Promise((r) => setTimeout(r, 200));
    window.scrollTo(startX, startY);
  }

  async function loadImagesFromActiveTab() {
    showStatus('ページをスクロールして画像を読み込んでいます...');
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

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: scrollToPageBottomInPage
      });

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
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        files.push({ name: entryName, data: new Uint8Array(buf) });
      } catch (err) {
        console.warn('ZIP fetch failed:', url, err);
        failCount++;
      }
    }

    if (files.length === 0) {
      updateSelectionUI();
      showToast('画像の取得に失敗しました（CORS制限の可能性があります）', 'error');
      return;
    }

    const zipBlob = createZipBlob(files);
    const blobUrl = URL.createObjectURL(zipBlob);
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const cleanFolder = subfolder
      ? subfolder.split(/[\\/]/).map((p) => sanitizeFilenamePart(p)).filter(Boolean).join('/')
      : '';
    const zipFilename = cleanFolder ? `${cleanFolder}.zip` : `images_${stamp}.zip`;

    try {
      await chrome.downloads.download({
        url: blobUrl,
        filename: zipFilename,
        conflictAction: 'uniquify',
        saveAs: false
      });
      setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
      if (failCount === 0) {
        showToast(`${files.length}件をZIPでダウンロードしました`, 'success');
      } else {
        showToast(`${files.length}件をZIP保存（${failCount}件取得失敗）`, 'info');
      }
    } catch (err) {
      URL.revokeObjectURL(blobUrl);
      console.warn('ZIP download failed:', err);
      showToast('ZIPのダウンロードに失敗しました', 'error');
    } finally {
      updateSelectionUI();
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
    const val = columnCountSelect.value;
    if (val === 'auto') {
      imageGrid.style.gridTemplateColumns = '';
    } else {
      const cols = Number(val) || 4;
      imageGrid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    }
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
    if (savedCols && ['auto', '2', '3', '4', '5', '6', '8'].includes(savedCols)) {
      columnCountSelect.value = savedCols;
    }
  } catch {
    // Ignore storage errors
  }
  applyColumnCount();

  zipToggle.addEventListener('change', () => {
    try {
      localStorage.setItem(ZIP_STORAGE_KEY, zipToggle.checked ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  });

  try {
    const savedZip = localStorage.getItem(ZIP_STORAGE_KEY);
    if (savedZip !== null) {
      zipToggle.checked = savedZip === '1';
    }
  } catch {
    // Ignore storage errors
  }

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
    if (e.key === 'Escape' && !lightbox.hidden) {
      lightbox.hidden = true;
    }
  });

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
