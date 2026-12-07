const {
  app,
  BrowserWindow,
  clipboard,
  desktopCapturer,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  safeStorage,
  screen,
  Tray,
} = require('electron');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const isDev =
  !app.isPackaged &&
  process.env.NODE_ENV !== 'production' &&
  Boolean(process.env.VITE_DEV_SERVER_URL || process.argv.includes('--dev'));
const DEV_URL = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5178';
const WIN_W = 820;
const WIN_H = 580;
const MAX_ITEMS = 150;
const VALID_AI_ACTIONS = new Set(['translate', 'summarize', 'polish', 'explain']);
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;

let mainWin = null;
let snipWin = null;
let tray = null;
let isQuitting = false;
let isVisible = true;
let isInteractive = false;
let dragState = null;
let lastBlurredAt = 0;

let lastTextHash = '';
let lastImageHash = '';
let pollTimer = null;

let pendingSnip = null; // { image, dataUrl, bounds, wasMainVisible }
let decryptedAiApiKey = '';

const DEFAULT_SETTINGS = {
  theme: 'dopamine',
  autoPaste: true,
  soundCue: false,
  edgePeek: false,
  aiBaseUrl: '',
  aiApiKey: '',
  aiApiKeyEnc: '',
  aiModel: '',
};

let store = {
  items: [],
  settings: { ...DEFAULT_SETTINGS },
};

function normalizeTheme(theme) {
  if (theme === 'sakura') return 'sakura';
  return 'dopamine';
}

function getStorePath() {
  return path.join(app.getPath('userData'), 'floatclip-data.json');
}

function getImagesDir() {
  return path.join(app.getPath('userData'), 'images');
}

function getTmpDir() {
  return path.join(app.getPath('userData'), 'tmp');
}

function getImagePathForId(id) {
  if (typeof id !== 'string' || !SAFE_ID_RE.test(id)) return null;
  return path.join(getImagesDir(), `${id}.png`);
}

function deleteImageFile(id) {
  const filePath = getImagePathForId(id);
  if (!filePath) return;
  fs.promises.unlink(filePath).catch(() => {});
}

function saveImageFileSync(id, pngBuffer) {
  const filePath = getImagePathForId(id);
  if (!filePath) return;
  try {
    fs.mkdirSync(getImagesDir(), { recursive: true });
    fs.writeFileSync(filePath, pngBuffer);
  } catch {
    // Ignore transient disk write failures
  }
}

function encryptSecret(secret) {
  if (!secret) return { enc: '', plain: '' };
  try {
    if (safeStorage.isEncryptionAvailable()) {
      const buf = safeStorage.encryptString(secret);
      return { enc: buf.toString('base64'), plain: '' };
    }
  } catch {
    // Fallback if OS keyring unavailable
  }
  return { enc: '', plain: secret };
}

function decryptSecret(enc, legacyPlain) {
  if (enc && typeof enc === 'string') {
    try {
      if (safeStorage.isEncryptionAvailable()) {
        return safeStorage.decryptString(Buffer.from(enc, 'base64'));
      }
    } catch {
      return '';
    }
  }
  if (legacyPlain && typeof legacyPlain === 'string') {
    return legacyPlain;
  }
  return '';
}

function getPublicSettings() {
  return {
    theme: normalizeTheme(store.settings.theme),
    autoPaste: Boolean(store.settings.autoPaste),
    soundCue: Boolean(store.settings.soundCue),
    edgePeek: Boolean(store.settings.edgePeek),
    aiBaseUrl: String(store.settings.aiBaseUrl || ''),
    aiApiKey: '',
    hasAiApiKey: Boolean(decryptedAiApiKey),
    aiModel: String(store.settings.aiModel || ''),
  };
}

function sanitizeItemForIpc(item) {
  if (!item || typeof item !== 'object') return item;
  const { imageDataUrl: _omit, ...rest } = item;
  return rest;
}

function loadStore() {
  try {
    const file = getStorePath();
    if (fs.existsSync(file)) {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      const rawSettings = raw && typeof raw.settings === 'object' && raw.settings ? raw.settings : {};
      const normalizedTheme = normalizeTheme(rawSettings.theme);

      decryptedAiApiKey = decryptSecret(rawSettings.aiApiKeyEnc, rawSettings.aiApiKey);
      const encrypted = encryptSecret(decryptedAiApiKey);

      const loadedItems = Array.isArray(raw.items) ? raw.items.slice(0, MAX_ITEMS) : [];
      let migratedImages = false;
      const cleanItems = loadedItems.map((item) => {
        if (item && item.type === 'image' && item.imageDataUrl && item.id) {
          try {
            const img = nativeImage.createFromDataURL(item.imageDataUrl);
            if (img && !img.isEmpty()) {
              saveImageFileSync(item.id, img.toPNG());
              migratedImages = true;
            }
          } catch {
            // Ignore corrupt legacy image
          }
        }
        return sanitizeItemForIpc(item);
      });

      store = {
        items: cleanItems,
        settings: {
          theme: normalizedTheme,
          autoPaste: rawSettings.autoPaste !== undefined ? Boolean(rawSettings.autoPaste) : DEFAULT_SETTINGS.autoPaste,
          soundCue: Boolean(rawSettings.soundCue),
          edgePeek: Boolean(rawSettings.edgePeek),
          aiBaseUrl: String(rawSettings.aiBaseUrl || ''),
          aiApiKey: encrypted.plain,
          aiApiKeyEnc: encrypted.enc,
          aiModel: String(rawSettings.aiModel || ''),
        },
      };

      if (migratedImages || (rawSettings.aiApiKey && encrypted.enc)) {
        scheduleSaveStore();
      }
    }
  } catch {
    decryptedAiApiKey = '';
    store = { items: [], settings: { ...DEFAULT_SETTINGS } };
  }
}

let saveTimer = null;
let saveQueue = Promise.resolve();
let hasPendingSave = false;

function buildSerializedStore() {
  return JSON.stringify(
    {
      items: store.items.map(sanitizeItemForIpc),
      settings: store.settings,
    },
    null,
    2,
  );
}

function scheduleSaveStore() {
  hasPendingSave = true;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const payload = buildSerializedStore();
    saveQueue = saveQueue
      .then(async () => {
        const userDir = app.getPath('userData');
        const target = getStorePath();
        const tmp = `${target}.tmp`;
        await fs.promises.mkdir(userDir, { recursive: true });
        await fs.promises.writeFile(tmp, payload, 'utf8');
        await fs.promises.rename(tmp, target);
        hasPendingSave = false;
      })
      .catch(() => {
        // Ignore transient disk write failures
      });
  }, 200);
}

function flushSaveStoreSync() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (!hasPendingSave) return;
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    const target = getStorePath();
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, buildSerializedStore(), 'utf8');
    fs.renameSync(tmp, target);
    hasPendingSave = false;
  } catch {
    // Ignore final flush errors
  }
}

function sha256(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function classifyText(text) {
  const trimmed = text.trim();
  if (!trimmed) return 'text';

  if (
    /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed) ||
    /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(trimmed) ||
    /^hsla?\(\s*\d{1,3}(?:deg)?\s*,\s*\d{1,3}%\s*,\s*\d{1,3}%(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(trimmed)
  ) {
    return 'color';
  }

  if (/^https?:\/\/[^\s]+$/i.test(trimmed)) {
    return 'url';
  }

  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed !== null && typeof parsed === 'object') {
        return 'json';
      }
    } catch {
      // Not valid JSON
    }
  }

  const lines = trimmed.split(/\r?\n/);
  const codeSignals = [
    /^\s*(import|export|const|let|var|function|class|def|async|return|if|for|while|interface|type|package|func|SELECT|INSERT|UPDATE)\b/m,
    /=>|\{\s*$|;\s*$/m,
    /<\/[a-zA-Z][\w-]*>/,
  ];
  if ((lines.length >= 2 && codeSignals.some((re) => re.test(trimmed))) || (trimmed.includes('```') && lines.length >= 2)) {
    return 'code';
  }

  return 'text';
}

function upsertClipItem(newItem) {
  const cleanNew = sanitizeItemForIpc(newItem);
  const idx = store.items.findIndex((item) => item.hash === cleanNew.hash);
  let merged = cleanNew;
  if (idx !== -1) {
    const existing = store.items[idx];
    merged = {
      ...cleanNew,
      id: existing.id,
      pinned: cleanNew.pinned || existing.pinned,
      title: cleanNew.title || existing.title,
      createdAt: Date.now(),
    };
    store.items.splice(idx, 1);
  }
  store.items.unshift(merged);

  // Keep pinned items first in retention trim so pinned items are never evicted
  if (store.items.length > MAX_ITEMS) {
    const pinned = store.items.filter((x) => x.pinned);
    const allUnpinned = store.items.filter((x) => !x.pinned);
    const keepCount = Math.max(0, MAX_ITEMS - pinned.length);
    const keptUnpinned = allUnpinned.slice(0, keepCount);
    const evicted = allUnpinned.slice(keepCount);
    for (const item of evicted) {
      if (item.type === 'image') deleteImageFile(item.id);
    }
    store.items = [...pinned, ...keptUnpinned].sort((a, b) => b.createdAt - a.createdAt);
  }

  scheduleSaveStore();
  return merged;
}

function initBaselineClipboardHashes() {
  try {
    const formats = clipboard.availableFormats();
    if (!formats || formats.length === 0) return;

    if (formats.some((f) => f.startsWith('text/'))) {
      const text = clipboard.readText() || '';
      if (text) lastTextHash = sha256(`text:${text}`);
    }
    if (formats.some((f) => f.startsWith('image/'))) {
      const img = clipboard.readImage();
      if (img && !img.isEmpty()) {
        lastImageHash = sha256(img.toBitmap());
      }
    }
  } catch {
    // Ignore baseline read errors
  }
}

function pollClipboard() {
  try {
    const formats = clipboard.availableFormats();
    if (!formats || formats.length === 0) return;

    if (formats.some((f) => f.startsWith('text/'))) {
      const text = clipboard.readText() || '';
      if (text.trim().length > 0) {
        const hash = sha256(`text:${text}`);
        if (hash !== lastTextHash) {
          lastTextHash = hash;
          lastImageHash = '';
          const item = upsertClipItem({
            id: crypto.randomUUID(),
            type: classifyText(text),
            content: text,
            preview: text.replace(/\s+/g, ' ').trim().slice(0, 140),
            charCount: text.length,
            createdAt: Date.now(),
            pinned: false,
            hash,
          });
          if (mainWin && !mainWin.isDestroyed()) {
            mainWin.webContents.send('clipboard:new-item', item);
          }
        }
        return;
      }
    }

    if (formats.some((f) => f.startsWith('image/'))) {
      const image = clipboard.readImage();
      if (image && !image.isEmpty()) {
        const size = image.getSize();
        if (size.width <= 0 || size.height <= 0) return;

        const bitmapHash = sha256(image.toBitmap());
        if (bitmapHash !== lastImageHash) {
          lastImageHash = bitmapHash;
          lastTextHash = '';

          const id = crypto.randomUUID();
          const pngBuffer = image.toPNG();
          saveImageFileSync(id, pngBuffer);

          const thumb = size.width > 320 ? image.resize({ width: 320 }) : image;
          const item = upsertClipItem({
            id,
            type: 'image',
            content: `${size.width}×${size.height} PNG 图片`,
            preview: `图片 (${size.width}×${size.height})`,
            thumbDataUrl: thumb.toDataURL(),
            dimensions: size,
            charCount: 0,
            createdAt: Date.now(),
            pinned: false,
            hash: bitmapHash,
          });
          if (mainWin && !mainWin.isDestroyed()) {
            mainWin.webContents.send('clipboard:new-item', item);
          }
        }
      }
    }
  } catch {
    // Clipboard can briefly lock when another app writes to it
  }
}

function createTrayIcon() {
  const size = 32;
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      const dx = x - 15.5;
      const dy = y - 15.5;
      const dist = Math.sqrt(dx * dx + dy * dy);
      // Capsule pill silhouette inside 32x32
      const inPill =
        Math.abs(dy) <= 7.2 &&
        Math.abs(dx) <= 11.5 &&
        (Math.abs(dx) <= 5.5 || Math.hypot(Math.abs(dx) - 5.5, dy) <= 7.2);
      const inInnerDot = Math.hypot(x - 10.5, y - 15.5) <= 2.3;
      const inBar = Math.abs(dy) <= 1.2 && x >= 15 && x <= 23;

      if (inInnerDot) {
        // Bright sky-blue dot #0EA5E9
        raw[px] = 14;
        raw[px + 1] = 165;
        raw[px + 2] = 233;
        raw[px + 3] = 255;
      } else if (inBar) {
        // Coral-pink bar #FB7185
        raw[px] = 251;
        raw[px + 1] = 113;
        raw[px + 2] = 133;
        raw[px + 3] = 255;
      } else if (inPill) {
        // Clean white pill #FFFFFF
        raw[px] = 255;
        raw[px + 1] = 255;
        raw[px + 2] = 255;
        raw[px + 3] = 255;
      } else if (
        dist < 15.5 &&
        Math.abs(dy) <= 8.5 &&
        Math.abs(dx) <= 12.8 &&
        (Math.abs(dx) <= 5.5 || Math.hypot(Math.abs(dx) - 5.5, dy) <= 8.4)
      ) {
        // Soft sky-blue border #7DD3FC
        raw[px] = 125;
        raw[px + 1] = 211;
        raw[px + 2] = 252;
        raw[px + 3] = 235;
      } else {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
      }
    }
  }

  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);

  return nativeImage.createFromBuffer(png);
}

function getTopCenterPositionForDisplay(display) {
  const workArea = (display || screen.getPrimaryDisplay()).workArea;
  const x = Math.round(workArea.x + (workArea.width - WIN_W) / 2);
  const y = workArea.y + 10;
  return { x, y };
}

function hardenWindowNavigation(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => {
    const allowedDev = isDev && url.startsWith(DEV_URL);
    if (!allowedDev && !url.startsWith('file://')) {
      e.preventDefault();
    }
  });
}

function createMainWindow() {
  const pos = getTopCenterPositionForDisplay(screen.getPrimaryDisplay());
  mainWin = new BrowserWindow({
    width: WIN_W,
    height: WIN_H,
    x: pos.x,
    y: pos.y,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  hardenWindowNavigation(mainWin);
  mainWin.setAlwaysOnTop(true, 'screen-saver');
  mainWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWin.setIgnoreMouseEvents(true, { forward: true });

  if (isDev) {
    mainWin.loadURL(DEV_URL);
  } else {
    mainWin.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWin.once('ready-to-show', () => {
    if (mainWin && !mainWin.isDestroyed()) {
      mainWin.showInactive();
    }
  });

  mainWin.on('blur', () => {
    dragState = null;
    lastBlurredAt = Date.now();
    isInteractive = false;
    if (mainWin && !mainWin.isDestroyed()) {
      mainWin.setIgnoreMouseEvents(true, { forward: true });
      mainWin.webContents.send('window:blurred');
    }
  });

  mainWin.on('hide', () => {
    dragState = null;
    isInteractive = false;
  });

  mainWin.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      isVisible = false;
      mainWin.hide();
    }
  });
}

function setupTray() {
  const icon = createTrayIcon();
  tray = new Tray(icon);
  tray.setToolTip('FloatClip · 灵动匣 (Alt+Space 展开 / Alt+Shift+S 截字)');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: '展开工作台 (Alt+Space)',
      click: () => toggleExpandedWorkbench(true),
    },
    {
      label: '屏幕 OCR 截字 (Alt+Shift+S)',
      click: () => startScreenOcrSnip(),
    },
    { type: 'separator' },
    {
      label: '胶囊归位顶部居中',
      click: () => {
        if (!mainWin || mainWin.isDestroyed()) return;
        const display = screen.getDisplayMatching(mainWin.getBounds());
        const pos = getTopCenterPositionForDisplay(display);
        mainWin.setBounds({ x: pos.x, y: pos.y, width: WIN_W, height: WIN_H });
        if (!isVisible) {
          isVisible = true;
          mainWin.showInactive();
        }
      },
    },
    {
      label: '显示 / 隐藏胶囊',
      click: () => {
        if (!mainWin || mainWin.isDestroyed()) return;
        if (isVisible) {
          isVisible = false;
          mainWin.hide();
        } else {
          isVisible = true;
          mainWin.showInactive();
        }
      },
    },
    { type: 'separator' },
    {
      label: '退出 FloatClip',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('click', () => {
    if (Date.now() - lastBlurredAt < 250) return;
    toggleExpandedWorkbench();
  });
}

function toggleExpandedWorkbench(forceOpen) {
  if (!mainWin || mainWin.isDestroyed()) return;
  if (!isVisible) {
    isVisible = true;
    mainWin.showInactive();
  }
  mainWin.webContents.send('window:toggle-expanded', typeof forceOpen === 'boolean' ? forceOpen : undefined);
}

async function startScreenOcrSnip() {
  if (snipWin && !snipWin.isDestroyed()) {
    snipWin.focus();
    return;
  }

  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const { bounds, scaleFactor } = display;
  const thumbW = Math.round(bounds.width * scaleFactor);
  const thumbH = Math.round(bounds.height * scaleFactor);

  const wasMainVisible = Boolean(mainWin && !mainWin.isDestroyed() && mainWin.isVisible());
  if (wasMainVisible) {
    mainWin.hide();
    await new Promise((r) => setTimeout(r, 80));
  }

  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: thumbW, height: thumbH },
    });
    const source = sources.find((s) => String(s.display_id) === String(display.id)) || sources[0];
    if (!source || source.thumbnail.isEmpty()) {
      if (wasMainVisible && isVisible && mainWin && !mainWin.isDestroyed()) {
        mainWin.showInactive();
      }
      return;
    }

    pendingSnip = {
      image: source.thumbnail,
      dataUrl: source.thumbnail.toDataURL(),
      bounds,
      wasMainVisible,
    };

    snipWin = new BrowserWindow({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      transparent: true,
      frame: false,
      fullscreen: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      movable: false,
      hasShadow: false,
      backgroundColor: '#00000000',
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    hardenWindowNavigation(snipWin);
    snipWin.setBounds(bounds);
    snipWin.setAlwaysOnTop(true, 'screen-saver');

    if (isDev) {
      snipWin.loadURL(`${DEV_URL}#snip`);
    } else {
      snipWin.loadFile(path.join(__dirname, '../dist/index.html'), { hash: 'snip' });
    }

    snipWin.once('ready-to-show', () => {
      if (snipWin && !snipWin.isDestroyed()) {
        snipWin.show();
        snipWin.focus();
      }
    });

    snipWin.on('closed', () => {
      const shouldRestore = Boolean(pendingSnip?.wasMainVisible);
      snipWin = null;
      pendingSnip = null;
      if (shouldRestore && isVisible && mainWin && !mainWin.isDestroyed()) {
        mainWin.showInactive();
      }
    });
  } catch (err) {
    console.error('OCR snip init failed:', err);
    pendingSnip = null;
    if (wasMainVisible && isVisible && mainWin && !mainWin.isDestroyed()) {
      mainWin.showInactive();
    }
  }
}

function runWindowsOcr(imagePath) {
  return new Promise((resolve) => {
    const scriptPath = path.join(__dirname, 'ocr.ps1');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-ImagePath', imagePath],
      { encoding: 'utf8', timeout: 15000, windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          resolve({ ok: false, error: stderr || error.message });
          return;
        }
        try {
          const lines = String(stdout || '')
            .trim()
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
          const line = lines.length > 0 ? lines[lines.length - 1] : '';
          if (!line) {
            resolve({ ok: false, error: 'OCR 未返回内容' });
            return;
          }
          const parsed = JSON.parse(line);
          resolve(parsed);
        } catch {
          resolve({ ok: false, error: '无法解析 OCR 返回结果' });
        }
      },
    );
  });
}

function sendPasteKeystroke() {
  return new Promise((resolve) => {
    const psCmd = "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^v')";
    execFile(
      'powershell.exe',
      ['-NoProfile', '-Command', psCmd],
      { timeout: 3000, windowsHide: true },
      () => resolve(),
    );
  });
}

function readImageForItem(item) {
  if (!item || typeof item !== 'object') return null;
  const imgPath = getImagePathForId(item.id);
  if (imgPath && fs.existsSync(imgPath)) {
    try {
      const img = nativeImage.createFromPath(imgPath);
      if (img && !img.isEmpty()) return img;
    } catch {
      // Fallback to dataUrl below
    }
  }
  const fallbackUrl = item.imageDataUrl || item.thumbDataUrl;
  if (typeof fallbackUrl === 'string' && fallbackUrl.startsWith('data:image/')) {
    const img = nativeImage.createFromDataURL(fallbackUrl);
    if (img && !img.isEmpty()) return img;
  }
  return null;
}

function writeItemToClipboard(item) {
  if (!item || typeof item !== 'object') return false;
  if (item.type === 'image') {
    const img = readImageForItem(item);
    if (!img || img.isEmpty()) return false;
    lastImageHash = sha256(img.toBitmap());
    lastTextHash = '';
    clipboard.writeImage(img);
    return true;
  }
  const content = String(item.content ?? '');
  lastTextHash = sha256(`text:${content}`);
  lastImageHash = '';
  clipboard.writeText(content);
  return true;
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function registerIpcHandlers() {
  ipcMain.handle('clipboard:get-initial', () => ({
    items: store.items.map(sanitizeItemForIpc),
    settings: getPublicSettings(),
  }));

  ipcMain.handle('clipboard:copy-item', (_e, item) => {
    if (!isPlainObject(item)) return { ok: false };
    const ok = writeItemToClipboard(item);
    return { ok };
  });

  ipcMain.handle('clipboard:copy-text', (_e, text) => {
    if (typeof text !== 'string') return { ok: false };
    lastTextHash = sha256(`text:${text}`);
    lastImageHash = '';
    clipboard.writeText(text);
    const item = upsertClipItem({
      id: crypto.randomUUID(),
      type: classifyText(text),
      content: text,
      preview: text.replace(/\s+/g, ' ').trim().slice(0, 140),
      charCount: text.length,
      createdAt: Date.now(),
      pinned: false,
      hash: lastTextHash,
    });
    return { ok: true, item };
  });

  ipcMain.handle('clipboard:create-snippet', (_e, payload) => {
    if (!isPlainObject(payload) || typeof payload.content !== 'string') {
      return { ok: false, error: '无效的片段内容' };
    }
    const content = payload.content;
    if (!content.trim()) {
      return { ok: false, error: '片段内容不能为空' };
    }
    const title = typeof payload.title === 'string' ? payload.title.trim().slice(0, 80) : '';
    const pinned = payload.pinned !== undefined ? Boolean(payload.pinned) : true;
    const hash = sha256(`text:${content}`);
    const previewBody = content.replace(/\s+/g, ' ').trim().slice(0, 140);

    const item = upsertClipItem({
      id: crypto.randomUUID(),
      type: classifyText(content),
      content,
      title: title || undefined,
      preview: title ? `${title} · ${previewBody}` : previewBody,
      charCount: content.length,
      createdAt: Date.now(),
      pinned,
      source: 'manual',
      hash,
    });
    return { ok: true, item };
  });

  ipcMain.handle('clipboard:paste-item', async (_e, item) => {
    if (!isPlainObject(item)) return { ok: false };
    const ok = writeItemToClipboard(item);
    if (!ok) return { ok: false };

    if (mainWin && !mainWin.isDestroyed()) {
      mainWin.webContents.send('window:force-rest');
      mainWin.setIgnoreMouseEvents(true, { forward: true });
      isInteractive = false;
      mainWin.hide();
    }
    await new Promise((r) => setTimeout(r, 90));
    await sendPasteKeystroke();
    await new Promise((r) => setTimeout(r, 120));
    if (mainWin && !mainWin.isDestroyed() && isVisible) {
      mainWin.showInactive();
    }
    return { ok: true };
  });

  ipcMain.handle('clipboard:toggle-pin', (_e, id) => {
    if (typeof id !== 'string' || !id) return { ok: false, items: store.items };
    const target = store.items.find((x) => x.id === id);
    if (target) {
      target.pinned = !target.pinned;
      scheduleSaveStore();
    }
    return { ok: true, items: store.items };
  });

  ipcMain.handle('clipboard:delete-item', (_e, id) => {
    if (typeof id !== 'string' || !id) return { ok: false, items: store.items };
    const target = store.items.find((x) => x.id === id);
    if (target?.type === 'image') {
      deleteImageFile(target.id);
    }
    store.items = store.items.filter((x) => x.id !== id);
    scheduleSaveStore();
    return { ok: true, items: store.items };
  });

  ipcMain.handle('clipboard:clear-unpinned', () => {
    for (const item of store.items) {
      if (!item.pinned && item.type === 'image') {
        deleteImageFile(item.id);
      }
    }
    store.items = store.items.filter((x) => x.pinned);
    scheduleSaveStore();
    return { ok: true, items: store.items };
  });

  ipcMain.handle('settings:update', (_e, patch) => {
    if (!isPlainObject(patch)) {
      return { ok: false, settings: getPublicSettings() };
    }

    if (patch.theme !== undefined) {
      store.settings.theme = normalizeTheme(patch.theme);
    }
    if (typeof patch.autoPaste === 'boolean') {
      store.settings.autoPaste = patch.autoPaste;
    }
    if (typeof patch.soundCue === 'boolean') {
      store.settings.soundCue = patch.soundCue;
    }
    if (typeof patch.edgePeek === 'boolean') {
      store.settings.edgePeek = patch.edgePeek;
    }
    if (typeof patch.aiBaseUrl === 'string') {
      store.settings.aiBaseUrl = patch.aiBaseUrl.trim().slice(0, 500);
    }
    if (typeof patch.aiModel === 'string') {
      store.settings.aiModel = patch.aiModel.trim().slice(0, 200);
    }

    if (patch.clearAiApiKey === true) {
      decryptedAiApiKey = '';
      store.settings.aiApiKey = '';
      store.settings.aiApiKeyEnc = '';
    } else if (typeof patch.aiApiKey === 'string' && patch.aiApiKey.trim().length > 0) {
      decryptedAiApiKey = patch.aiApiKey.trim().slice(0, 500);
      const encrypted = encryptSecret(decryptedAiApiKey);
      store.settings.aiApiKeyEnc = encrypted.enc;
      store.settings.aiApiKey = encrypted.plain;
    }

    scheduleSaveStore();
    return { ok: true, settings: getPublicSettings() };
  });

  ipcMain.on('window:set-interactive', (_e, interactive) => {
    if (!mainWin || mainWin.isDestroyed()) return;
    const next = Boolean(interactive);
    if (next === isInteractive && !dragState) return;
    isInteractive = next;
    if (next) {
      mainWin.setIgnoreMouseEvents(false);
    } else if (!dragState) {
      mainWin.setIgnoreMouseEvents(true, { forward: true });
    }
  });

  ipcMain.on('window:focus', () => {
    if (mainWin && !mainWin.isDestroyed()) {
      mainWin.setIgnoreMouseEvents(false);
      isInteractive = true;
      mainWin.focus();
    }
  });

  ipcMain.on('window:drag-start', () => {
    if (!mainWin || mainWin.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const bounds = mainWin.getBounds();
    dragState = { startCursorX: cursor.x, startCursorY: cursor.y, startWinX: bounds.x, startWinY: bounds.y };
  });

  ipcMain.on('window:drag-move', () => {
    if (!dragState || !mainWin || mainWin.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const rawX = Math.round(dragState.startWinX + (cursor.x - dragState.startCursorX));
    const rawY = Math.round(dragState.startWinY + (cursor.y - dragState.startCursorY));
    const display = screen.getDisplayNearestPoint(cursor);
    const { workArea } = display;
    const minX = workArea.x;
    const maxX = Math.max(workArea.x, workArea.x + workArea.width - WIN_W);
    const minY = workArea.y;
    const maxY = Math.max(workArea.y, workArea.y + workArea.height - WIN_H);
    const x = Math.max(minX, Math.min(maxX, rawX));
    const y = Math.max(minY, Math.min(maxY, rawY));
    mainWin.setBounds({ x, y, width: WIN_W, height: WIN_H });
  });

  ipcMain.on('window:drag-end', () => {
    dragState = null;
  });

  ipcMain.on('window:snap-top-center', () => {
    if (!mainWin || mainWin.isDestroyed()) return;
    const display = screen.getDisplayMatching(mainWin.getBounds());
    const pos = getTopCenterPositionForDisplay(display);
    mainWin.setBounds({ x: pos.x, y: pos.y, width: WIN_W, height: WIN_H });
  });

  ipcMain.handle('ocr:start-snip', async () => {
    await startScreenOcrSnip();
    return { ok: true };
  });

  ipcMain.handle('ocr:get-snip-data', () => {
    if (!pendingSnip) return null;
    return {
      dataUrl: pendingSnip.dataUrl,
      width: pendingSnip.bounds.width,
      height: pendingSnip.bounds.height,
    };
  });

  ipcMain.handle('ocr:cancel', () => {
    const shouldRestore = Boolean(pendingSnip?.wasMainVisible);
    pendingSnip = null;
    if (snipWin && !snipWin.isDestroyed()) {
      snipWin.close();
    } else if (shouldRestore && isVisible && mainWin && !mainWin.isDestroyed()) {
      mainWin.showInactive();
    }
    return { ok: true };
  });

  ipcMain.handle('ocr:capture-rect', async (_e, rect) => {
    const currentSnip = pendingSnip;
    const shouldRestore = Boolean(currentSnip?.wasMainVisible);
    pendingSnip = null;
    if (snipWin && !snipWin.isDestroyed()) {
      snipWin.close();
    }

    if (
      !currentSnip ||
      !isPlainObject(rect) ||
      !Number.isFinite(rect.x) ||
      !Number.isFinite(rect.y) ||
      !Number.isFinite(rect.w) ||
      !Number.isFinite(rect.h) ||
      rect.w < 6 ||
      rect.h < 6
    ) {
      if (shouldRestore && isVisible && mainWin && !mainWin.isDestroyed()) {
        mainWin.showInactive();
      }
      return { ok: false, error: '选区过小' };
    }

    const imgSize = currentSnip.image.getSize();
    const scaleX = currentSnip.bounds.width > 0 ? imgSize.width / currentSnip.bounds.width : 1;
    const scaleY = currentSnip.bounds.height > 0 ? imgSize.height / currentSnip.bounds.height : 1;
    const x = Math.max(0, Math.min(imgSize.width - 1, Math.round(rect.x * scaleX)));
    const y = Math.max(0, Math.min(imgSize.height - 1, Math.round(rect.y * scaleY)));
    const width = Math.max(1, Math.min(imgSize.width - x, Math.round(rect.w * scaleX)));
    const height = Math.max(1, Math.min(imgSize.height - y, Math.round(rect.h * scaleY)));

    const cropped = currentSnip.image.crop({ x, y, width, height });
    const tmpDir = getTmpDir();
    const tempFile = path.join(tmpDir, `ocr-${crypto.randomUUID()}.png`);

    try {
      await fs.promises.mkdir(tmpDir, { recursive: true });
      await fs.promises.writeFile(tempFile, cropped.toPNG());
      const res = await runWindowsOcr(tempFile);

      if (shouldRestore && isVisible && mainWin && !mainWin.isDestroyed()) {
        mainWin.showInactive();
      }

      if (res.ok && res.text && res.text.trim()) {
        const recognized = res.text.trim();
        lastTextHash = sha256(`text:${recognized}`);
        lastImageHash = '';
        clipboard.writeText(recognized);

        const item = upsertClipItem({
          id: crypto.randomUUID(),
          type: classifyText(recognized),
          content: recognized,
          preview: recognized.replace(/\s+/g, ' ').trim().slice(0, 140),
          charCount: recognized.length,
          createdAt: Date.now(),
          pinned: false,
          source: 'ocr',
          hash: lastTextHash,
        });

        if (mainWin && !mainWin.isDestroyed()) {
          mainWin.webContents.send('ocr:completed', { ok: true, item });
        }
        return { ok: true, item };
      }

      if (mainWin && !mainWin.isDestroyed()) {
        mainWin.webContents.send('ocr:completed', {
          ok: false,
          error: res.error || '未识别到有效文字',
        });
      }
      return { ok: false, error: res.error || '未识别到有效文字' };
    } finally {
      fs.promises.unlink(tempFile).catch(() => {});
    }
  });

  ipcMain.handle('ai:process', async (_e, payload) => {
    if (!isPlainObject(payload) || typeof payload.text !== 'string' || !VALID_AI_ACTIONS.has(payload.action)) {
      return { ok: false, error: '无效的 AI 请求参数' };
    }

    const { action, text } = payload;
    const rawBaseUrl = String(store.settings.aiBaseUrl || '').trim().replace(/\/+$/, '');
    const apiKey = String(decryptedAiApiKey || '').trim();
    const model = String(store.settings.aiModel || '').trim() || 'gpt-4o-mini';

    if (!rawBaseUrl) {
      return { ok: false, needsConfig: true, error: '请先在设置中填写 API Base URL 与 API Key' };
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(rawBaseUrl);
    } catch {
      return { ok: false, needsConfig: true, error: 'API Base URL 格式无效' };
    }

    const hostname = parsedUrl.hostname.toLowerCase();
    const isLoopback = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
    if (parsedUrl.protocol !== 'https:' && !(parsedUrl.protocol === 'http:' && isLoopback)) {
      return { ok: false, needsConfig: true, error: '非本地 AI 接口必须使用 HTTPS 协议' };
    }

    if (!apiKey && !isLoopback) {
      return { ok: false, needsConfig: true, error: '请先在设置中填写 API Base URL 与 API Key' };
    }

    const prompts = {
      translate: '请判断原文语言：若是中文则准确自然地翻译成英文；若是英文或其他外文则翻译成简体中文。只输出翻译结果，不要多余解释。',
      summarize: '请用简洁清晰的中文要点总结以下内容的核心信息，控制在 3-5 条以内。',
      polish: '请润色以下文字，使其更专业、流畅、自然，保持原意不变。只输出润色后的正文。',
      explain: '请简明扼要地解释以下代码或专业内容的核心逻辑与关键概念（使用简体中文）。',
    };

    const cleanPath = parsedUrl.pathname.replace(/\/+$/, '');
    parsedUrl.pathname = cleanPath.endsWith('/chat/completions') ? cleanPath : `${cleanPath}/chat/completions`;
    const endpoint = parsedUrl.toString();

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({
          model,
          temperature: 0.3,
          messages: [
            { role: 'system', content: prompts[action] },
            { role: 'user', content: text.slice(0, 12000) },
          ],
        }),
      });

      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        return { ok: false, error: `接口错误 (${resp.status}) ${errText.slice(0, 120)}` };
      }

      const data = await resp.json();
      const result = data?.choices?.[0]?.message?.content?.trim();
      if (!result) {
        return { ok: false, error: '模型未返回有效内容' };
      }
      return { ok: true, result };
    } catch (err) {
      return { ok: false, error: err?.message || 'AI 请求失败' };
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    toggleExpandedWorkbench(true);
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.whenReady().then(() => {
    loadStore();
    initBaselineClipboardHashes();
    registerIpcHandlers();
    createMainWindow();
    setupTray();

    globalShortcut.register('Alt+Space', () => toggleExpandedWorkbench());
    globalShortcut.register('CommandOrControl+Shift+V', () => toggleExpandedWorkbench());
    globalShortcut.register('Alt+Shift+S', () => startScreenOcrSnip());

    pollTimer = setInterval(pollClipboard, 350);
  });

  app.on('will-quit', () => {
    if (pollTimer) clearInterval(pollTimer);
    globalShortcut.unregisterAll();
    flushSaveStoreSync();
  });
}
