import base64
import concurrent.futures
import ctypes
from ctypes import wintypes
import hashlib
import http.server
import io
import json
import math
import mimetypes
import os
from pathlib import Path
import re
import socketserver
import subprocess
import sys
import threading
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
import uuid

import clr  # type: ignore

clr.AddReference('System')
clr.AddReference('System.Drawing')
clr.AddReference('System.Windows.Forms')

import System  # type: ignore
import System.Drawing as Drawing  # type: ignore
import System.IO  # type: ignore
import System.Windows.Forms as WinForms  # type: ignore
from PIL import Image, ImageDraw, ImageGrab  # type: ignore
import webview  # type: ignore
from webview.platforms import winforms as wv_winforms  # type: ignore


ROOT_DIR = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT_DIR / 'dist'
OCR_SCRIPT = ROOT_DIR / 'electron' / 'ocr.ps1'

DATA_DIR = Path(os.environ.get('APPDATA') or (Path.home() / 'AppData' / 'Roaming')) / 'FloatClip'
STORE_PATH = DATA_DIR / 'floatclip-data.json'
IMAGES_DIR = DATA_DIR / 'images'
TMP_DIR = DATA_DIR / 'tmp'
LOG_PATH = DATA_DIR / 'startup.log'

MAX_ITEMS = 150
VALID_AI_ACTIONS = {'translate', 'summarize', 'polish', 'explain'}
VALID_DOCK_ANCHORS = {'top-left', 'top-center', 'top-right'}
SAFE_ID_RE = re.compile(r'^[a-zA-Z0-9_-]{1,80}$')

GWL_EXSTYLE = -20
WS_EX_TOOLWINDOW = 0x00000080
WS_EX_APPWINDOW = 0x00040000
WS_EX_LAYERED = 0x00080000
WS_EX_NOACTIVATE = 0x08000000
SWP_NOSIZE = 0x0001
SWP_NOMOVE = 0x0002
SWP_NOZORDER = 0x0004
SWP_NOACTIVATE = 0x0010
SWP_FRAMECHANGED = 0x0020
SWP_SHOWWINDOW = 0x0040
HWND_TOPMOST = -1
SW_SHOWNOACTIVATE = 4
SW_SHOW = 5
MONITOR_DEFAULTTONEAREST = 2
MDT_EFFECTIVE_DPI = 0

WM_HOTKEY = 0x0312
MOD_ALT = 0x0001
MOD_CONTROL = 0x0002
MOD_SHIFT = 0x0004
MOD_NOREPEAT = 0x4000
VK_SPACE = 0x20
VK_S = 0x53
VK_V = 0x56

HOTKEY_ALT_SPACE = 1
HOTKEY_CTRL_SHIFT_V = 2
HOTKEY_ALT_SHIFT_S = 3

user32 = ctypes.WinDLL('user32', use_last_error=True)
kernel32 = ctypes.WinDLL('kernel32', use_last_error=True)
crypt32 = ctypes.WinDLL('crypt32', use_last_error=True)
shcore = ctypes.WinDLL('shcore', use_last_error=True)
gdi32 = ctypes.WinDLL('gdi32', use_last_error=True)


class DATA_BLOB(ctypes.Structure):
    _fields_ = [
        ('cbData', wintypes.DWORD),
        ('pbData', ctypes.POINTER(ctypes.c_byte)),
    ]


class POINT(ctypes.Structure):
    _fields_ = [('x', wintypes.LONG), ('y', wintypes.LONG)]


class RECT(ctypes.Structure):
    _fields_ = [
        ('left', wintypes.LONG),
        ('top', wintypes.LONG),
        ('right', wintypes.LONG),
        ('bottom', wintypes.LONG),
    ]


kernel32.CreateMutexW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR]
kernel32.CreateMutexW.restype = wintypes.HANDLE
kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
kernel32.CloseHandle.restype = wintypes.BOOL
kernel32.LocalFree.argtypes = [ctypes.c_void_p]
kernel32.LocalFree.restype = ctypes.c_void_p

crypt32.CryptProtectData.argtypes = [
    ctypes.POINTER(DATA_BLOB),
    wintypes.LPCWSTR,
    ctypes.POINTER(DATA_BLOB),
    ctypes.c_void_p,
    ctypes.c_void_p,
    wintypes.DWORD,
    ctypes.POINTER(DATA_BLOB),
]
crypt32.CryptProtectData.restype = wintypes.BOOL
crypt32.CryptUnprotectData.argtypes = [
    ctypes.POINTER(DATA_BLOB),
    ctypes.POINTER(wintypes.LPWSTR),
    ctypes.POINTER(DATA_BLOB),
    ctypes.c_void_p,
    ctypes.c_void_p,
    wintypes.DWORD,
    ctypes.POINTER(DATA_BLOB),
]
crypt32.CryptUnprotectData.restype = wintypes.BOOL

user32.GetClipboardSequenceNumber.argtypes = []
user32.GetClipboardSequenceNumber.restype = wintypes.DWORD
user32.GetDpiForWindow.argtypes = [wintypes.HWND]
user32.GetDpiForWindow.restype = wintypes.UINT
user32.DestroyIcon.argtypes = [wintypes.HICON]
user32.DestroyIcon.restype = wintypes.BOOL
user32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
user32.GetWindowLongW.restype = ctypes.c_long
user32.SetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_long]
user32.SetWindowLongW.restype = ctypes.c_long
user32.SetWindowPos.argtypes = [
    wintypes.HWND,
    wintypes.HWND,
    ctypes.c_int,
    ctypes.c_int,
    ctypes.c_int,
    ctypes.c_int,
    ctypes.c_uint,
]
user32.SetWindowPos.restype = wintypes.BOOL
user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
user32.ShowWindow.restype = wintypes.BOOL
user32.SetForegroundWindow.argtypes = [wintypes.HWND]
user32.SetForegroundWindow.restype = wintypes.BOOL
user32.RegisterHotKey.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_uint, ctypes.c_uint]
user32.RegisterHotKey.restype = wintypes.BOOL
user32.UnregisterHotKey.argtypes = [wintypes.HWND, ctypes.c_int]
user32.UnregisterHotKey.restype = wintypes.BOOL
user32.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(RECT)]
user32.GetWindowRect.restype = wintypes.BOOL
user32.GetCursorPos.argtypes = [ctypes.POINTER(POINT)]
user32.GetCursorPos.restype = wintypes.BOOL
user32.GetAsyncKeyState.argtypes = [ctypes.c_int]
user32.GetAsyncKeyState.restype = ctypes.c_short
user32.MonitorFromPoint.argtypes = [POINT, wintypes.DWORD]
user32.MonitorFromPoint.restype = wintypes.HMONITOR

shcore.GetDpiForMonitor.argtypes = [
    wintypes.HMONITOR,
    ctypes.c_int,
    ctypes.POINTER(wintypes.UINT),
    ctypes.POINTER(wintypes.UINT),
]
shcore.GetDpiForMonitor.restype = ctypes.c_long

gdi32.CreateRoundRectRgn.argtypes = [
    ctypes.c_int,
    ctypes.c_int,
    ctypes.c_int,
    ctypes.c_int,
    ctypes.c_int,
    ctypes.c_int,
]
gdi32.CreateRoundRectRgn.restype = wintypes.HGDIOBJ
gdi32.DeleteObject.argtypes = [wintypes.HGDIOBJ]
gdi32.DeleteObject.restype = wintypes.BOOL

user32.SetWindowRgn.argtypes = [wintypes.HWND, wintypes.HGDIOBJ, wintypes.BOOL]
user32.SetWindowRgn.restype = ctypes.c_int


def log_line(msg: str) -> None:
    try:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        ts = time.strftime('%Y-%m-%d %H:%M:%S')
        with open(LOG_PATH, 'a', encoding='utf-8') as f:
            f.write(f'[{ts}] {msg}\n')
    except Exception:
        pass


def get_monitor_dpi_scale(x: int, y: int) -> float:
    try:
        hmon = user32.MonitorFromPoint(POINT(x, y), MONITOR_DEFAULTTONEAREST)
        if hmon:
            dx = wintypes.UINT(96)
            dy = wintypes.UINT(96)
            hr = shcore.GetDpiForMonitor(hmon, MDT_EFFECTIVE_DPI, ctypes.byref(dx), ctypes.byref(dy))
            if hr == 0 and dx.value > 0:
                return dx.value / 96.0
    except Exception:
        pass
    return 1.0


def dpapi_encrypt(plaintext: str) -> str:
    if not plaintext:
        return ''
    raw = plaintext.encode('utf-8')
    buf = (ctypes.c_byte * len(raw)).from_buffer_copy(raw)
    in_blob = DATA_BLOB(len(raw), buf)
    out_blob = DATA_BLOB()
    if not crypt32.CryptProtectData(ctypes.byref(in_blob), 'FloatClip', None, None, None, 0, ctypes.byref(out_blob)):
        return ''
    try:
        encrypted = ctypes.string_at(out_blob.pbData, out_blob.cbData)
        return base64.b64encode(encrypted).decode('ascii')
    finally:
        kernel32.LocalFree(out_blob.pbData)


def dpapi_decrypt(b64_text: str) -> str:
    if not b64_text:
        return ''
    try:
        raw = base64.b64decode(b64_text)
    except Exception:
        return ''
    if not raw:
        return ''
    buf = (ctypes.c_byte * len(raw)).from_buffer_copy(raw)
    in_blob = DATA_BLOB(len(raw), buf)
    out_blob = DATA_BLOB()
    if not crypt32.CryptUnprotectData(ctypes.byref(in_blob), None, None, None, None, 0, ctypes.byref(out_blob)):
        return ''
    try:
        decrypted = ctypes.string_at(out_blob.pbData, out_blob.cbData)
        return decrypted.decode('utf-8', errors='replace')
    finally:
        kernel32.LocalFree(out_blob.pbData)


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_text(text: str) -> str:
    return sha256_bytes(f'text:{text}'.encode('utf-8', errors='replace'))


def normalize_theme(theme) -> str:
    if theme == 'sakura':
        return 'sakura'
    return 'dopamine'


def normalize_dock_anchor(anchor) -> str:
    if anchor in VALID_DOCK_ANCHORS:
        return anchor
    return 'top-left'


def is_finite_number(val) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val)


COLOR_HEX_RE = re.compile(r'^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$')
COLOR_RGB_RE = re.compile(
    r'^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$',
    re.IGNORECASE,
)
COLOR_HSL_RE = re.compile(
    r'^hsla?\(\s*(\d{1,3})(?:deg)?\s*,\s*(\d{1,3})%\s*,\s*(\d{1,3})%(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$',
    re.IGNORECASE,
)
URL_RE = re.compile(r'^https?://[^\s]+$', re.IGNORECASE)
CODE_SIGNALS = [
    re.compile(
        r'^\s*(import|export|const|let|var|function|class|def|async|return|if|for|while|interface|type|package|func|SELECT|INSERT|UPDATE)\b',
        re.MULTILINE,
    ),
    re.compile(r'=>|\{\s*$|;\s*$', re.MULTILINE),
    re.compile(r'</[a-zA-Z][\w-]*>'),
]


def classify_text(text: str) -> str:
    trimmed = text.strip()
    if not trimmed:
        return 'text'
    if COLOR_HEX_RE.match(trimmed) or COLOR_RGB_RE.match(trimmed) or COLOR_HSL_RE.match(trimmed):
        return 'color'
    if URL_RE.match(trimmed):
        return 'url'
    if (trimmed.startswith('{') and trimmed.endswith('}')) or (trimmed.startswith('[') and trimmed.endswith(']')):
        try:
            parsed = json.loads(trimmed)
            if isinstance(parsed, (dict, list)):
                return 'json'
        except Exception:
            pass
    lines = trimmed.splitlines()
    if (len(lines) >= 2 and any(r.search(trimmed) for r in CODE_SIGNALS)) or ('```' in trimmed and len(lines) >= 2):
        return 'code'
    return 'text'


def make_preview(text: str, title: str | None = None) -> str:
    body = re.sub(r'\s+', ' ', text).strip()[:140]
    if title:
        return f'{title} · {body}'
    return body


def image_path_for_id(item_id: str) -> Path | None:
    if not isinstance(item_id, str) or not SAFE_ID_RE.match(item_id):
        return None
    return IMAGES_DIR / f'{item_id}.png'


def delete_image_file(item_id: str) -> None:
    p = image_path_for_id(item_id)
    if p is not None:
        try:
            p.unlink(missing_ok=True)
        except Exception:
            pass


def save_image_file(item_id: str, png_bytes: bytes) -> None:
    p = image_path_for_id(item_id)
    if p is None:
        return
    try:
        IMAGES_DIR.mkdir(parents=True, exist_ok=True)
        p.write_bytes(png_bytes)
    except Exception:
        pass


class StaticDistHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, directory=None, **kwargs):
        super().__init__(*args, directory=str(DIST_DIR), **kwargs)

    def list_directory(self, path):
        self.send_error(403, 'Directory listing disabled')
        return None

    def guess_type(self, path):
        if path.endswith('.js') or path.endswith('.mjs'):
            return 'application/javascript; charset=utf-8'
        if path.endswith('.css'):
            return 'text/css; charset=utf-8'
        if path.endswith('.svg'):
            return 'image/svg+xml'
        ctype, _ = mimetypes.guess_type(path)
        return ctype or 'application/octet-stream'

    def log_message(self, format, *args):
        return


class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


class NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(newurl, code, 'Redirects are blocked for AI requests', headers, fp)


class HotkeyNativeWindow(WinForms.NativeWindow):
    def __init__(self, on_hotkey):
        super().__init__()
        self._on_hotkey = on_hotkey
        cp = WinForms.CreateParams()
        self.CreateHandle(cp)

    def WndProc(self, m):
        if m.Msg == WM_HOTKEY:
            try:
                hk_id = m.WParam.ToInt32()
                self._on_hotkey(hk_id)
            except Exception as exc:
                log_line(f'Hotkey dispatch error: {exc}')
        super().WndProc(m)


def create_dopamine_tray_icon():
    size = 32
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Outer soft sky-blue border pill (#7DD3FC)
    draw.rounded_rectangle([2, 7, 29, 24], radius=8, fill=(255, 255, 255, 255), outline=(125, 211, 252, 255), width=2)
    # Bright sky-blue living dot (#0EA5E9)
    draw.ellipse([7, 13, 12, 18], fill=(14, 165, 233, 255))
    # Coral-pink bar (#FB7185)
    draw.rounded_rectangle([15, 14, 24, 17], radius=1, fill=(251, 113, 133, 255))

    buf = io.BytesIO()
    img.save(buf, format='PNG')
    ms = System.IO.MemoryStream(buf.getvalue())
    bmp = None
    try:
        bmp = Drawing.Bitmap(ms)
        hicon = bmp.GetHicon()
        icon = Drawing.Icon.FromHandle(hicon).Clone()
        user32.DestroyIcon(hicon.ToInt64())
        return icon
    finally:
        if bmp is not None:
            bmp.Dispose()
        ms.Dispose()


class FloatClipHost:
    def __init__(self):
        self.lock = threading.RLock()
        self.js_api = None
        self._js_executor = concurrent.futures.ThreadPoolExecutor(max_workers=1)
        self.main_win = None
        self.main_form = None
        self.snip_win = None
        self.snip_form = None
        self.tray_icon = None
        self.hotkey_win = None
        self.poll_timer = None
        self.drag_timer = None
        self.save_timer: threading.Timer | None = None
        self.has_pending_save = False

        self.is_quitting = False
        self.is_visible = True
        self.is_interactive = False
        self.main_initialized = False
        self.last_blurred_at = 0.0
        self.drag_state = None  # (cursor_x, cursor_y, win_x, win_y, w, h)
        self.last_logical_size = (264, 42, 21)

        self.last_seq = 0
        self.last_self_seq = -1
        self.last_text_hash = ''
        self.last_image_hash = ''

        self.pending_snip = None  # dict with pil_image, data_url, bounds, was_visible, css_w, css_h
        self.decrypted_api_key = ''
        self.store = {
            'items': [],
            'settings': {
                'theme': 'dopamine',
                'dockAnchor': 'top-left',
                'autoPaste': True,
                'soundCue': False,
                'edgePeek': False,
                'aiBaseUrl': '',
                'aiApiKey': '',
                'aiApiKeyEnc': '',
                'aiModel': '',
            },
        }
        self._load_store()

    def _sanitize_item(self, item: dict) -> dict:
        return {k: v for k, v in item.items() if k != 'imageDataUrl'}

    def _load_store(self):
        if not STORE_PATH.exists():
            return
        try:
            raw = json.loads(STORE_PATH.read_text(encoding='utf-8'))
            raw_settings = raw.get('settings') if isinstance(raw, dict) else {}
            if not isinstance(raw_settings, dict):
                raw_settings = {}
            self.decrypted_api_key = dpapi_decrypt(str(raw_settings.get('aiApiKeyEnc') or ''))
            if not self.decrypted_api_key and raw_settings.get('aiApiKey'):
                self.decrypted_api_key = str(raw_settings.get('aiApiKey') or '')

            enc = dpapi_encrypt(self.decrypted_api_key) if self.decrypted_api_key else ''
            loaded_items = raw.get('items') if isinstance(raw, dict) else []
            if not isinstance(loaded_items, list):
                loaded_items = []
            clean_items = []
            migrated = False
            for it in loaded_items[:MAX_ITEMS]:
                if not isinstance(it, dict):
                    continue
                if it.get('type') == 'image' and it.get('imageDataUrl') and it.get('id'):
                    try:
                        b64_part = str(it['imageDataUrl']).split(',', 1)[1]
                        save_image_file(str(it['id']), base64.b64decode(b64_part))
                        migrated = True
                    except Exception:
                        pass
                clean_items.append(self._sanitize_item(it))

            self.store = {
                'items': clean_items,
                'settings': {
                    'theme': normalize_theme(raw_settings.get('theme')),
                    'dockAnchor': normalize_dock_anchor(raw_settings.get('dockAnchor')),
                    'autoPaste': bool(raw_settings.get('autoPaste', True)),
                    'soundCue': bool(raw_settings.get('soundCue', False)),
                    'edgePeek': bool(raw_settings.get('edgePeek', False)),
                    'aiBaseUrl': str(raw_settings.get('aiBaseUrl') or ''),
                    'aiApiKey': '' if enc else self.decrypted_api_key,
                    'aiApiKeyEnc': enc,
                    'aiModel': str(raw_settings.get('aiModel') or ''),
                },
            }
            if migrated or (raw_settings.get('aiApiKey') and enc):
                self._schedule_save()
        except Exception as exc:
            log_line(f'Load store failed: {exc}')

    def _write_store_atomic(self):
        with self.lock:
            payload = json.dumps(
                {
                    'items': [self._sanitize_item(x) for x in self.store['items']],
                    'settings': self.store['settings'],
                },
                ensure_ascii=False,
                indent=2,
            )
            self.has_pending_save = False
        try:
            DATA_DIR.mkdir(parents=True, exist_ok=True)
            tmp = STORE_PATH.with_suffix('.json.tmp')
            tmp.write_text(payload, encoding='utf-8')
            os.replace(tmp, STORE_PATH)
        except Exception as exc:
            log_line(f'Save store failed: {exc}')

    def _schedule_save(self):
        with self.lock:
            self.has_pending_save = True
            if self.save_timer is not None:
                self.save_timer.cancel()
            t = threading.Timer(0.2, self._write_store_atomic)
            t.daemon = True
            self.save_timer = t
            t.start()

    def flush_save_sync(self):
        with self.lock:
            if self.save_timer is not None:
                self.save_timer.cancel()
                self.save_timer = None
            pending = self.has_pending_save
        if pending:
            self._write_store_atomic()

    def get_public_settings(self):
        with self.lock:
            s = self.store['settings']
            return {
                'theme': normalize_theme(s.get('theme')),
                'dockAnchor': normalize_dock_anchor(s.get('dockAnchor')),
                'autoPaste': bool(s.get('autoPaste', True)),
                'soundCue': bool(s.get('soundCue', False)),
                'edgePeek': bool(s.get('edgePeek', False)),
                'aiBaseUrl': str(s.get('aiBaseUrl') or ''),
                'aiApiKey': '',
                'hasAiApiKey': bool(self.decrypted_api_key),
                'aiModel': str(s.get('aiModel') or ''),
            }

    def run_on_ui(self, form, fn, wait: bool = True):
        if form is None or form.IsDisposed or not form.IsHandleCreated:
            return None
        try:
            if not form.InvokeRequired:
                return fn()
        except Exception:
            return None

        res_box = [None]
        err_box = [None]

        def _invoke():
            try:
                res_box[0] = fn()
            except Exception as exc:
                err_box[0] = exc

        try:
            invoker = WinForms.MethodInvoker(_invoke)
            if wait:
                form.Invoke(invoker)
                if err_box[0] is not None:
                    raise err_box[0]
                return res_box[0]
            form.BeginInvoke(invoker)
        except Exception as exc:
            log_line(f'run_on_ui error: {exc}')
        return None

    def emit_js(self, channel: str, payload=None):
        win = self.main_win
        if win is None or self.is_quitting:
            return

        def _push():
            try:
                js = f'window.__floatClipEmit && window.__floatClipEmit({json.dumps(channel, ensure_ascii=True)}, {json.dumps(payload, ensure_ascii=True)});'
                win.evaluate_js(js)
            except Exception:
                pass

        try:
            self._js_executor.submit(_push)
        except Exception:
            pass

    def _upsert_item(self, new_item: dict) -> dict:
        clean_new = self._sanitize_item(new_item)
        with self.lock:
            items = self.store['items']
            idx = next((i for i, x in enumerate(items) if x.get('hash') == clean_new['hash']), -1)
            merged = clean_new
            if idx != -1:
                existing = items.pop(idx)
                merged = {
                    **clean_new,
                    'id': existing['id'],
                    'pinned': bool(clean_new.get('pinned')) or bool(existing.get('pinned')),
                    'title': clean_new.get('title') or existing.get('title'),
                    'createdAt': int(time.time() * 1000),
                }
            items.insert(0, merged)

            if len(items) > MAX_ITEMS:
                pinned = [x for x in items if x.get('pinned')]
                unpinned_all = [x for x in items if not x.get('pinned')]
                keep = max(0, MAX_ITEMS - len(pinned))
                kept_unpinned = unpinned_all[:keep]
                evicted = unpinned_all[keep:]
                for ev in evicted:
                    if ev.get('type') == 'image' and ev.get('id'):
                        delete_image_file(ev['id'])
                self.store['items'] = sorted(pinned + kept_unpinned, key=lambda x: x.get('createdAt', 0), reverse=True)

        self._schedule_save()
        return merged

    def _apply_toolwindow_style(self, form):
        if form is None or form.IsDisposed or not form.IsHandleCreated:
            return
        hwnd = form.Handle.ToInt64()
        ex = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
        next_ex = (ex | WS_EX_TOOLWINDOW) & ~WS_EX_APPWINDOW & ~WS_EX_NOACTIVATE & ~WS_EX_LAYERED
        user32.SetWindowLongW(hwnd, GWL_EXSTYLE, next_ex)
        user32.SetWindowPos(
            hwnd,
            HWND_TOPMOST,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED,
        )

    def _apply_round_region(self, hwnd: int, phys_w: int, phys_h: int, phys_r: int):
        hrgn = gdi32.CreateRoundRectRgn(0, 0, phys_w + 1, phys_h + 1, phys_r * 2, phys_r * 2)
        if hrgn and not user32.SetWindowRgn(hwnd, hrgn, True):
            gdi32.DeleteObject(hrgn)

    def _position_top_center(self, form, display=None, anchor=None):
        if form is None or form.IsDisposed or not form.IsHandleCreated:
            return
        hwnd = form.Handle.ToInt64()
        dpi_scale = (user32.GetDpiForWindow(hwnd) or 96) / 96.0
        w_log, h_log, r_log = self.last_logical_size
        phys_w = max(120, round(w_log * dpi_scale))
        phys_h = max(14, round(h_log * dpi_scale))
        phys_r = max(4, round(r_log * dpi_scale))
        scr = display or WinForms.Screen.FromControl(form)
        work = scr.WorkingArea
        if anchor is None:
            with self.lock:
                resolved_anchor = normalize_dock_anchor(self.store['settings'].get('dockAnchor', 'top-left'))
        else:
            resolved_anchor = normalize_dock_anchor(anchor)

        min_x = work.X + 12
        max_x = max(min_x, work.Right - phys_w - 12)
        if resolved_anchor == 'top-center':
            x = round(work.X + (work.Width - phys_w) / 2)
        elif resolved_anchor == 'top-right':
            raw_x = work.X + min(work.Width - phys_w - 24, round(work.Width * 0.76 - phys_w / 2))
            x = max(min_x, min(max_x, raw_x))
        else:
            raw_x = work.X + max(24, round(work.Width * 0.24 - phys_w / 2))
            x = max(min_x, min(max_x, raw_x))
        y = work.Y + 6
        user32.SetWindowPos(hwnd, HWND_TOPMOST, x, y, phys_w, phys_h, SWP_NOACTIVATE)
        self._apply_round_region(hwnd, phys_w, phys_h, phys_r)

    def on_main_shown(self):
        form = wv_winforms.BrowserView.instances.get(self.main_win.uid)
        self.main_form = form

        def _init_ui():
            if self.main_win is not None:
                self.main_win.focus = True
            form.TopMost = True
            self._apply_toolwindow_style(form)
            self._position_top_center(form, WinForms.Screen.PrimaryScreen)

            def _on_deactivate(_sender, _args):
                self.drag_state = None
                self._stop_drag_timer()
                self.last_blurred_at = time.monotonic()
                self.is_interactive = False
                self.emit_js('window:blurred')

            def _on_closing(_sender, args):
                if not self.is_quitting:
                    args.Cancel = True
                    self.is_visible = False
                    form.Hide()

            form.Deactivate += _on_deactivate
            form.FormClosing += _on_closing

            self._setup_tray()
            self._setup_hotkeys()
            self._init_clipboard_baseline()

            timer = WinForms.Timer()
            timer.Interval = 350
            timer.Tick += self._on_clipboard_tick
            timer.Start()
            self.poll_timer = timer
            log_line('Main window shown, tray & hotkeys initialized.')

        self.run_on_ui(form, _init_ui, wait=True)

    def on_main_loaded(self):
        log_line('win.events.loaded fired.')
        form = self.main_form or wv_winforms.BrowserView.instances.get(self.main_win.uid)
        if form is None or form.IsDisposed:
            return
        if self.main_initialized:
            return
        self.main_initialized = True

        def _apply_region_style():
            self._apply_toolwindow_style(form)
            self._position_top_center(form, WinForms.Screen.PrimaryScreen)
            hwnd = form.Handle.ToInt64()
            ex = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
            log_line(
                f'Main WebView2 UI loaded & rounded region applied. '
                f'exStyle=0x{ex:x} layered={bool(ex & WS_EX_LAYERED)} noactivate={bool(ex & WS_EX_NOACTIVATE)}'
            )

        self.run_on_ui(form, _apply_region_style, wait=False)

    def _setup_tray(self):
        icon = create_dopamine_tray_icon()
        tray = WinForms.NotifyIcon()
        tray.Icon = icon
        tray.Text = 'FloatClip · 灵动匣 (Alt+Space 展开 / Alt+Shift+S 截字)'
        tray.Visible = True

        menu = WinForms.ContextMenuStrip()

        def add_item(label, callback):
            item = WinForms.ToolStripMenuItem(label)
            item.Click += lambda _s, _e: callback()
            menu.Items.Add(item)

        add_item('展开工作台 (Alt+Space)', lambda: self.toggle_expanded_workbench(True))
        add_item('屏幕 OCR 截字 (Alt+Shift+S)', lambda: threading.Thread(target=self.start_ocr_snip, daemon=True).start())
        menu.Items.Add(WinForms.ToolStripSeparator())
        add_item('停靠顶部偏左（左胶囊）', lambda: self.set_dock_anchor('top-left'))
        add_item('停靠顶部居中', lambda: self.set_dock_anchor('top-center'))
        add_item('停靠顶部偏右（右胶囊）', lambda: self.set_dock_anchor('top-right'))
        add_item('显示 / 隐藏胶囊', self._toggle_visibility)
        menu.Items.Add(WinForms.ToolStripSeparator())
        add_item('退出 FloatClip', self.quit_app)

        tray.ContextMenuStrip = menu

        def _on_mouse_click(_sender, args):
            if args.Button == WinForms.MouseButtons.Left:
                if time.monotonic() - self.last_blurred_at < 0.25:
                    return
                self.toggle_expanded_workbench(None)

        tray.MouseClick += _on_mouse_click
        self.tray_icon = tray

    def _toggle_visibility(self):
        form = self.main_form
        if form is None or form.IsDisposed:
            return

        def _do():
            hwnd = form.Handle.ToInt64()
            if self.is_visible:
                self.is_visible = False
                form.Hide()
            else:
                self.is_visible = True
                user32.ShowWindow(hwnd, SW_SHOWNOACTIVATE)
                user32.SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE)

        self.run_on_ui(form, _do, wait=False)

    def _setup_hotkeys(self):
        def _handle_hk(hk_id: int):
            if hk_id in (HOTKEY_ALT_SPACE, HOTKEY_CTRL_SHIFT_V):
                self.toggle_expanded_workbench(None)
            elif hk_id == HOTKEY_ALT_SHIFT_S:
                threading.Thread(target=self.start_ocr_snip, daemon=True).start()

        hk = HotkeyNativeWindow(_handle_hk)
        hwnd = hk.Handle.ToInt64()
        user32.RegisterHotKey(hwnd, HOTKEY_ALT_SPACE, MOD_ALT | MOD_NOREPEAT, VK_SPACE)
        user32.RegisterHotKey(hwnd, HOTKEY_CTRL_SHIFT_V, MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT, VK_V)
        user32.RegisterHotKey(hwnd, HOTKEY_ALT_SHIFT_S, MOD_ALT | MOD_SHIFT | MOD_NOREPEAT, VK_S)
        self.hotkey_win = hk

    def toggle_expanded_workbench(self, force_open=None):
        form = self.main_form
        if form is None or form.IsDisposed:
            return

        def _ensure_shown():
            if not self.is_visible:
                self.is_visible = True
                user32.ShowWindow(form.Handle.ToInt64(), SW_SHOWNOACTIVATE)

        self.run_on_ui(form, _ensure_shown, wait=False)
        self.emit_js('window:toggle-expanded', force_open if isinstance(force_open, bool) else None)

    def quit_app(self):
        self.is_quitting = True
        self.flush_save_sync()
        self._js_executor.shutdown(wait=False)
        form = self.main_form

        def _cleanup():
            self.drag_state = None
            if self.drag_timer is not None:
                self.drag_timer.Stop()
                self.drag_timer.Dispose()
                self.drag_timer = None
            if self.poll_timer is not None:
                self.poll_timer.Stop()
                self.poll_timer.Dispose()
                self.poll_timer = None
            if self.hotkey_win is not None:
                hwnd = self.hotkey_win.Handle.ToInt64()
                for hid in (HOTKEY_ALT_SPACE, HOTKEY_CTRL_SHIFT_V, HOTKEY_ALT_SHIFT_S):
                    user32.UnregisterHotKey(hwnd, hid)
                self.hotkey_win.DestroyHandle()
                self.hotkey_win = None
            if self.tray_icon is not None:
                self.tray_icon.Visible = False
                self.tray_icon.Dispose()
                self.tray_icon = None
            WinForms.Application.Exit()

        if form is not None and not form.IsDisposed:
            self.run_on_ui(form, _cleanup, wait=False)
        else:
            WinForms.Application.Exit()

    def _init_clipboard_baseline(self):
        try:
            self.last_seq = user32.GetClipboardSequenceNumber()
            if WinForms.Clipboard.ContainsText():
                txt = WinForms.Clipboard.GetText() or ''
                if txt:
                    self.last_text_hash = sha256_text(txt)
            elif WinForms.Clipboard.ContainsImage():
                img = ImageGrab.grabclipboard()
                if isinstance(img, Image.Image):
                    self.last_image_hash = sha256_bytes(img.tobytes())
        except Exception:
            pass

    def _on_clipboard_tick(self, _sender, _args):
        try:
            seq = user32.GetClipboardSequenceNumber()
            if seq == self.last_seq or seq == self.last_self_seq:
                return
            self.last_seq = seq

            if WinForms.Clipboard.ContainsText():
                text = WinForms.Clipboard.GetText() or ''
                if text.strip():
                    h = sha256_text(text)
                    if h != self.last_text_hash:
                        self.last_text_hash = h
                        self.last_image_hash = ''
                        item = self._upsert_item(
                            {
                                'id': str(uuid.uuid4()),
                                'type': classify_text(text),
                                'content': text,
                                'preview': make_preview(text),
                                'charCount': len(text),
                                'createdAt': int(time.time() * 1000),
                                'pinned': False,
                                'hash': h,
                            }
                        )
                        self.emit_js('clipboard:new-item', item)
                return

            if WinForms.Clipboard.ContainsImage():
                img = ImageGrab.grabclipboard()
                if isinstance(img, Image.Image) and img.width > 0 and img.height > 0:
                    rgba = img.convert('RGBA')
                    b_hash = sha256_bytes(rgba.tobytes())
                    if b_hash != self.last_image_hash:
                        self.last_image_hash = b_hash
                        self.last_text_hash = ''
                        item_id = str(uuid.uuid4())

                        full_buf = io.BytesIO()
                        rgba.save(full_buf, format='PNG')
                        save_image_file(item_id, full_buf.getvalue())

                        thumb = rgba.copy()
                        if thumb.width > 320:
                            new_h = max(1, round(thumb.height * (320 / thumb.width)))
                            thumb = thumb.resize((320, new_h), Image.Resampling.LANCZOS)
                        thumb_buf = io.BytesIO()
                        thumb.save(thumb_buf, format='PNG')
                        thumb_b64 = base64.b64encode(thumb_buf.getvalue()).decode('ascii')

                        item = self._upsert_item(
                            {
                                'id': item_id,
                                'type': 'image',
                                'content': f'{rgba.width}×{rgba.height} PNG 图片',
                                'preview': f'图片 ({rgba.width}×{rgba.height})',
                                'thumbDataUrl': f'data:image/png;base64,{thumb_b64}',
                                'dimensions': {'width': rgba.width, 'height': rgba.height},
                                'charCount': 0,
                                'createdAt': int(time.time() * 1000),
                                'pinned': False,
                                'hash': b_hash,
                            }
                        )
                        self.emit_js('clipboard:new-item', item)
        except Exception:
            # Clipboard can briefly lock while another application writes
            pass

    def _write_item_to_clipboard(self, item: dict) -> bool:
        if not isinstance(item, dict):
            return False
        form = self.main_form
        if form is None or form.IsDisposed:
            return False

        if item.get('type') == 'image':
            img_path = image_path_for_id(str(item.get('id') or ''))
            pil_img = None
            if img_path and img_path.exists():
                try:
                    with Image.open(img_path) as raw_img:
                        pil_img = raw_img.convert('RGBA')
                except Exception:
                    pil_img = None
            if pil_img is None:
                fallback = item.get('imageDataUrl') or item.get('thumbDataUrl') or ''
                if isinstance(fallback, str) and ',' in fallback:
                    try:
                        with Image.open(io.BytesIO(base64.b64decode(fallback.split(',', 1)[1]))) as raw_fb:
                            pil_img = raw_fb.convert('RGBA')
                    except Exception:
                        pil_img = None
            if pil_img is None:
                return False

            b_hash = sha256_bytes(pil_img.tobytes())
            png_buf = io.BytesIO()
            pil_img.save(png_buf, format='PNG')
            png_bytes = png_buf.getvalue()

            def _write_img():
                ms = System.IO.MemoryStream(png_bytes)
                bmp = None
                try:
                    bmp = Drawing.Bitmap(ms)
                    WinForms.Clipboard.SetImage(bmp)
                finally:
                    if bmp is not None:
                        bmp.Dispose()
                    ms.Dispose()
                seq = user32.GetClipboardSequenceNumber()
                self.last_self_seq = seq
                self.last_seq = seq
                self.last_image_hash = b_hash
                self.last_text_hash = ''

            self.run_on_ui(form, _write_img, wait=True)
            return True

        content = str(item.get('content') or '')
        t_hash = sha256_text(content)

        def _write_txt():
            if content:
                WinForms.Clipboard.SetText(content)
            else:
                WinForms.Clipboard.Clear()
            seq = user32.GetClipboardSequenceNumber()
            self.last_self_seq = seq
            self.last_seq = seq
            self.last_text_hash = t_hash
            self.last_image_hash = ''

        self.run_on_ui(form, _write_txt, wait=True)
        return True

    # ==================== JS API Methods ====================

    def get_initial_data(self):
        with self.lock:
            items = [self._sanitize_item(x) for x in self.store['items']]
        return {'items': items, 'settings': self.get_public_settings()}

    def copy_item(self, item):
        if not isinstance(item, dict):
            return {'ok': False}
        return {'ok': self._write_item_to_clipboard(item)}

    def copy_text(self, text):
        if not isinstance(text, str):
            return {'ok': False}
        self._write_item_to_clipboard({'type': 'text', 'content': text})
        item = self._upsert_item(
            {
                'id': str(uuid.uuid4()),
                'type': classify_text(text),
                'content': text,
                'preview': make_preview(text),
                'charCount': len(text),
                'createdAt': int(time.time() * 1000),
                'pinned': False,
                'hash': sha256_text(text),
            }
        )
        return {'ok': True, 'item': item}

    def create_snippet(self, payload):
        if not isinstance(payload, dict) or not isinstance(payload.get('content'), str):
            return {'ok': False, 'error': '无效的片段内容'}
        content = payload['content']
        if not content.strip():
            return {'ok': False, 'error': '片段内容不能为空'}
        raw_title = payload.get('title')
        title = raw_title.strip()[:80] if isinstance(raw_title, str) and raw_title.strip() else None
        pinned = bool(payload.get('pinned', True))
        item = self._upsert_item(
            {
                'id': str(uuid.uuid4()),
                'type': classify_text(content),
                'content': content,
                'title': title,
                'preview': make_preview(content, title),
                'charCount': len(content),
                'createdAt': int(time.time() * 1000),
                'pinned': pinned,
                'source': 'manual',
                'hash': sha256_text(content),
            }
        )
        return {'ok': True, 'item': item}

    def paste_item(self, item):
        if not isinstance(item, dict):
            return {'ok': False}
        if not self._write_item_to_clipboard(item):
            return {'ok': False}
        form = self.main_form
        if form is None or form.IsDisposed:
            return {'ok': False}

        self.emit_js('window:force-rest')
        self.run_on_ui(form, lambda: form.Hide(), wait=True)
        time.sleep(0.09)
        self.run_on_ui(form, lambda: WinForms.SendKeys.SendWait('^v'), wait=True)
        time.sleep(0.10)

        def _restore():
            if self.is_visible and not form.IsDisposed:
                hwnd = form.Handle.ToInt64()
                user32.ShowWindow(hwnd, SW_SHOWNOACTIVATE)
                user32.SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE)

        self.run_on_ui(form, _restore, wait=False)
        return {'ok': True}

    def toggle_pin(self, item_id):
        if not isinstance(item_id, str) or not item_id:
            return {'ok': False, 'items': self.get_initial_data()['items']}
        with self.lock:
            for it in self.store['items']:
                if it.get('id') == item_id:
                    it['pinned'] = not bool(it.get('pinned'))
                    break
            items = [self._sanitize_item(x) for x in self.store['items']]
        self._schedule_save()
        return {'ok': True, 'items': items}

    def delete_item(self, item_id):
        if not isinstance(item_id, str) or not item_id:
            return {'ok': False, 'items': self.get_initial_data()['items']}
        with self.lock:
            for it in self.store['items']:
                if it.get('id') == item_id and it.get('type') == 'image':
                    delete_image_file(item_id)
            self.store['items'] = [x for x in self.store['items'] if x.get('id') != item_id]
            items = [self._sanitize_item(x) for x in self.store['items']]
        self._schedule_save()
        return {'ok': True, 'items': items}

    def clear_unpinned(self):
        with self.lock:
            for it in self.store['items']:
                if not it.get('pinned') and it.get('type') == 'image' and it.get('id'):
                    delete_image_file(it['id'])
            self.store['items'] = [x for x in self.store['items'] if x.get('pinned')]
            items = [self._sanitize_item(x) for x in self.store['items']]
        self._schedule_save()
        return {'ok': True, 'items': items}

    def update_settings(self, patch):
        if not isinstance(patch, dict):
            return {'ok': False, 'settings': self.get_public_settings()}
        with self.lock:
            s = self.store['settings']
            if 'theme' in patch:
                s['theme'] = normalize_theme(patch.get('theme'))
            if 'dockAnchor' in patch:
                s['dockAnchor'] = normalize_dock_anchor(patch.get('dockAnchor'))
            if isinstance(patch.get('autoPaste'), bool):
                s['autoPaste'] = patch['autoPaste']
            if isinstance(patch.get('soundCue'), bool):
                s['soundCue'] = patch['soundCue']
            if isinstance(patch.get('edgePeek'), bool):
                s['edgePeek'] = patch['edgePeek']
            if isinstance(patch.get('aiBaseUrl'), str):
                s['aiBaseUrl'] = patch['aiBaseUrl'].strip()[:500]
            if isinstance(patch.get('aiModel'), str):
                s['aiModel'] = patch['aiModel'].strip()[:200]

            if patch.get('clearAiApiKey') is True:
                self.decrypted_api_key = ''
                s['aiApiKey'] = ''
                s['aiApiKeyEnc'] = ''
            elif isinstance(patch.get('aiApiKey'), str) and patch['aiApiKey'].strip():
                self.decrypted_api_key = patch['aiApiKey'].strip()[:500]
                enc = dpapi_encrypt(self.decrypted_api_key)
                s['aiApiKeyEnc'] = enc
                s['aiApiKey'] = '' if enc else self.decrypted_api_key
        self._schedule_save()
        return {'ok': True, 'settings': self.get_public_settings()}

    def set_interactive(self, interactive):
        # Non-layered window clipped by SetWindowRgn handles clicks natively;
        # avoid WS_EX_NOACTIVATE so direct clicks on the capsule always trigger WebView2.
        self.is_interactive = bool(interactive)

    def focus_window(self):
        form = self.main_form
        if form is None or form.IsDisposed:
            return

        def _focus():
            hwnd = form.Handle.ToInt64()
            user32.ShowWindow(hwnd, SW_SHOW)
            user32.SetForegroundWindow(hwnd)
            form.Activate()

        self.run_on_ui(form, _focus, wait=False)

    def _stop_drag_timer(self):
        if self.drag_timer is not None:
            try:
                self.drag_timer.Stop()
                self.drag_timer.Dispose()
            except Exception:
                pass
            self.drag_timer = None

    def _apply_drag_position(self, form):
        if self.drag_state is None or form is None or form.IsDisposed:
            return
        sx, sy, wx, wy, ww, wh = self.drag_state
        pt = POINT()
        user32.GetCursorPos(ctypes.byref(pt))
        raw_x = wx + (pt.x - sx)
        raw_y = wy + (pt.y - sy)
        work = WinForms.Screen.FromPoint(WinForms.Cursor.Position).WorkingArea
        nx = max(work.X, min(max(work.X, work.Right - ww), raw_x))
        ny = max(work.Y, min(max(work.Y, work.Bottom - wh), raw_y))
        user32.SetWindowPos(form.Handle.ToInt64(), 0, nx, ny, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE)

    def drag_start(self):
        form = self.main_form
        if form is None or form.IsDisposed:
            return

        def _start():
            self._stop_drag_timer()
            pt = POINT()
            user32.GetCursorPos(ctypes.byref(pt))
            rect = RECT()
            user32.GetWindowRect(form.Handle.ToInt64(), ctypes.byref(rect))
            self.drag_state = (pt.x, pt.y, rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top)

            timer = WinForms.Timer()
            timer.Interval = 16

            def _on_tick(_sender, _args):
                if form.IsDisposed or self.drag_state is None or not (user32.GetAsyncKeyState(0x01) & 0x8000):
                    self.drag_state = None
                    self._stop_drag_timer()
                    return
                self._apply_drag_position(form)

            timer.Tick += _on_tick
            timer.Start()
            self.drag_timer = timer

        self.run_on_ui(form, _start, wait=True)

    def drag_move(self):
        if self.drag_state is None:
            return
        form = self.main_form
        if form is None or form.IsDisposed:
            return

        self.run_on_ui(form, lambda: self._apply_drag_position(form), wait=False)

    def drag_end(self):
        self.drag_state = None
        form = self.main_form
        if form is None or form.IsDisposed:
            return

        def _stop_if_idle():
            if self.drag_state is None:
                self._stop_drag_timer()

        self.run_on_ui(form, _stop_if_idle, wait=False)

    def set_dock_anchor(self, anchor):
        target = normalize_dock_anchor(anchor)
        with self.lock:
            self.store['settings']['dockAnchor'] = target
        self._schedule_save()
        form = self.main_form
        if form is None or form.IsDisposed:
            return
        self.run_on_ui(form, lambda: self._position_top_center(form, anchor=target), wait=False)

    def snap_top_center(self):
        form = self.main_form
        if form is None or form.IsDisposed:
            return
        self.run_on_ui(form, lambda: self._position_top_center(form), wait=False)

    def notify_layout_size(self, dims):
        if not isinstance(dims, dict):
            return
        try:
            w = max(120, int(dims.get('width', 264)))
            h = max(14, int(dims.get('height', 42)))
            r = max(4, int(dims.get('radius', min(w, h) // 2)))
        except Exception:
            return
        self.last_logical_size = (w, h, r)
        form = self.main_form
        if form is None or form.IsDisposed:
            return

        def _resize():
            hwnd = form.Handle.ToInt64()
            dpi_scale = (user32.GetDpiForWindow(hwnd) or 96) / 96.0
            phys_w = max(120, round(w * dpi_scale))
            phys_h = max(14, round(h * dpi_scale))
            phys_r = max(4, round(r * dpi_scale))
            rect = RECT()
            user32.GetWindowRect(hwnd, ctypes.byref(rect))
            cur_w = rect.right - rect.left
            cur_center_x = rect.left + cur_w // 2
            raw_x = cur_center_x - phys_w // 2
            raw_y = rect.top
            work = WinForms.Screen.FromControl(form).WorkingArea
            nx = max(work.X, min(max(work.X, work.Right - phys_w), raw_x))
            ny = max(work.Y, min(max(work.Y, work.Bottom - phys_h), raw_y))
            user32.SetWindowPos(hwnd, 0, nx, ny, phys_w, phys_h, SWP_NOZORDER | SWP_NOACTIVATE)
            self._apply_round_region(hwnd, phys_w, phys_h, phys_r)

        self.run_on_ui(form, _resize, wait=False)

    def _restore_main_if_needed(self, was_visible: bool):
        form = self.main_form
        if not was_visible or not self.is_visible or form is None or form.IsDisposed:
            return

        def _show():
            hwnd = form.Handle.ToInt64()
            user32.ShowWindow(hwnd, SW_SHOWNOACTIVATE)
            user32.SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE)

        self.run_on_ui(form, _show, wait=False)

    def start_ocr_snip(self):
        if self.snip_win is not None:
            return {'ok': True}
        form = self.main_form
        if form is None or form.IsDisposed:
            return {'ok': False}

        def _prep():
            scr = WinForms.Screen.FromPoint(WinForms.Cursor.Position)
            b = scr.Bounds
            was_vis = bool(form.Visible)
            if was_vis:
                form.Hide()
            return (b.X, b.Y, b.Width, b.Height, b.Right, b.Bottom, was_vis)

        prep_res = self.run_on_ui(form, _prep, wait=True)
        if not prep_res:
            return {'ok': False}
        bx, by, bw, bh, bright, bbottom, was_visible = prep_res
        time.sleep(0.08)

        try:
            grab = ImageGrab.grab(bbox=(bx, by, bright, bbottom), all_screens=True).convert('RGB')
            buf = io.BytesIO()
            grab.save(buf, format='PNG')
            data_url = f"data:image/png;base64,{base64.b64encode(buf.getvalue()).decode('ascii')}"

            dpi_scale = get_monitor_dpi_scale(bx + 1, by + 1)
            css_w = max(1, round(bw / dpi_scale))
            css_h = max(1, round(bh / dpi_scale))

            self.pending_snip = {
                'pil_image': grab,
                'data_url': data_url,
                'bounds': (bx, by, bw, bh),
                'was_visible': was_visible,
                'css_w': css_w,
                'css_h': css_h,
            }

            url = f'http://127.0.0.1:{SERVER_PORT}/?desktop=1#snip'
            sw = webview.create_window(
                'FloatClip OCR Snip',
                url=url,
                js_api=self.js_api,
                x=round(bx / dpi_scale),
                y=round(by / dpi_scale),
                width=css_w,
                height=css_h,
                hidden=True,
                frameless=True,
                easy_drag=False,
                shadow=False,
                on_top=True,
                transparent=False,
                background_color='#141414',
                focus=True,
            )
            self.snip_win = sw

            def _on_snip_shown():
                sf = wv_winforms.BrowserView.instances.get(sw.uid)
                self.snip_form = sf

                def _fit():
                    hwnd = sf.Handle.ToInt64()
                    ex = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
                    user32.SetWindowLongW(hwnd, GWL_EXSTYLE, (ex | WS_EX_TOOLWINDOW) & ~WS_EX_APPWINDOW)
                    dpi = (user32.GetDpiForWindow(hwnd) or 96) / 96.0
                    if self.pending_snip:
                        self.pending_snip['css_w'] = max(1, round(bw / dpi))
                        self.pending_snip['css_h'] = max(1, round(bh / dpi))
                    user32.SetWindowPos(hwnd, HWND_TOPMOST, bx, by, bw, bh, SWP_SHOWWINDOW | SWP_FRAMECHANGED)
                    user32.SetForegroundWindow(hwnd)
                    sf.Activate()

                self.run_on_ui(sf, _fit, wait=False)

            def _on_snip_closed():
                self.snip_win = None
                self.snip_form = None
                cur = self.pending_snip
                self.pending_snip = None
                if cur:
                    self._restore_main_if_needed(bool(cur.get('was_visible')))

            sw.events.shown += _on_snip_shown
            sw.events.closed += _on_snip_closed
            sw.show()
            return {'ok': True}
        except Exception as exc:
            log_line(f'OCR snip init failed: {exc}')
            self.pending_snip = None
            self._restore_main_if_needed(was_visible)
            return {'ok': False}

    def get_snip_data(self):
        cur = self.pending_snip
        if not cur:
            return None
        return {
            'dataUrl': cur['data_url'],
            'width': cur['css_w'],
            'height': cur['css_h'],
        }

    def cancel_ocr_snip(self):
        cur = self.pending_snip
        sw = self.snip_win
        if sw is not None:
            try:
                sw.destroy()
            except Exception:
                pass
        elif cur:
            self.pending_snip = None
            self._restore_main_if_needed(bool(cur.get('was_visible')))
        return {'ok': True}

    def capture_ocr_rect(self, rect):
        cur = self.pending_snip
        self.pending_snip = None
        sw = self.snip_win
        if sw is not None:
            try:
                sw.destroy()
            except Exception:
                pass

        was_visible = bool(cur.get('was_visible')) if cur else False
        if (
            not cur
            or not isinstance(rect, dict)
            or not all(is_finite_number(rect.get(k)) for k in ('x', 'y', 'w', 'h'))
            or rect['w'] < 6
            or rect['h'] < 6
        ):
            self._restore_main_if_needed(was_visible)
            return {'ok': False, 'error': '选区过小'}

        pil_img: Image.Image = cur['pil_image']
        vw = rect.get('viewportW')
        vh = rect.get('viewportH')
        css_w = float(vw) if is_finite_number(vw) and vw > 0 else float(max(1, cur['css_w']))
        css_h = float(vh) if is_finite_number(vh) and vh > 0 else float(max(1, cur['css_h']))
        scale_x = pil_img.width / css_w
        scale_y = pil_img.height / css_h

        x1 = max(0, min(pil_img.width - 1, round(rect['x'] * scale_x)))
        y1 = max(0, min(pil_img.height - 1, round(rect['y'] * scale_y)))
        x2 = max(x1 + 1, min(pil_img.width, round((rect['x'] + rect['w']) * scale_x)))
        y2 = max(y1 + 1, min(pil_img.height, round((rect['y'] + rect['h']) * scale_y)))

        cropped = pil_img.crop((x1, y1, x2, y2))
        TMP_DIR.mkdir(parents=True, exist_ok=True)
        tmp_png = TMP_DIR / f'ocr-{uuid.uuid4()}.png'
        try:
            cropped.save(tmp_png, format='PNG')
            proc = subprocess.run(
                [
                    'powershell.exe',
                    '-NoProfile',
                    '-ExecutionPolicy',
                    'Bypass',
                    '-File',
                    str(OCR_SCRIPT),
                    '-ImagePath',
                    str(tmp_png),
                ],
                capture_output=True,
                text=True,
                encoding='utf-8',
                timeout=15,
                creationflags=subprocess.CREATE_NO_WINDOW,
            )
            self._restore_main_if_needed(was_visible)

            if proc.returncode != 0:
                err = (proc.stderr or 'OCR 执行失败').strip()
                self.emit_js('ocr:completed', {'ok': False, 'error': err})
                return {'ok': False, 'error': err}

            lines = [ln.strip() for ln in (proc.stdout or '').splitlines() if ln.strip()]
            res = json.loads(lines[-1]) if lines else {'ok': False, 'error': 'OCR 未返回内容'}

            if res.get('ok') and str(res.get('text') or '').strip():
                recognized = str(res['text']).strip()
                self._write_item_to_clipboard({'type': 'text', 'content': recognized})
                item = self._upsert_item(
                    {
                        'id': str(uuid.uuid4()),
                        'type': classify_text(recognized),
                        'content': recognized,
                        'preview': make_preview(recognized),
                        'charCount': len(recognized),
                        'createdAt': int(time.time() * 1000),
                        'pinned': False,
                        'source': 'ocr',
                        'hash': sha256_text(recognized),
                    }
                )
                self.emit_js('ocr:completed', {'ok': True, 'item': item})
                return {'ok': True, 'item': item}

            err = res.get('error') or '未识别到有效文字'
            self.emit_js('ocr:completed', {'ok': False, 'error': err})
            return {'ok': False, 'error': err}
        except Exception as exc:
            self._restore_main_if_needed(was_visible)
            err = str(exc) or 'OCR 识别异常'
            self.emit_js('ocr:completed', {'ok': False, 'error': err})
            return {'ok': False, 'error': err}
        finally:
            try:
                tmp_png.unlink(missing_ok=True)
            except Exception:
                pass

    def run_ai_process(self, payload):
        if not isinstance(payload, dict) or not isinstance(payload.get('text'), str) or payload.get('action') not in VALID_AI_ACTIONS:
            return {'ok': False, 'error': '无效的 AI 请求参数'}

        action = payload['action']
        text = payload['text']
        with self.lock:
            raw_base = str(self.store['settings'].get('aiBaseUrl') or '').strip().rstrip('/')
            model = str(self.store['settings'].get('aiModel') or '').strip() or 'gpt-4o-mini'
            api_key = str(self.decrypted_api_key or '').strip()

        if not raw_base:
            return {'ok': False, 'needsConfig': True, 'error': '请先在设置中填写 API Base URL 与 API Key'}

        try:
            parsed = urllib.parse.urlparse(raw_base)
        except Exception:
            return {'ok': False, 'needsConfig': True, 'error': 'API Base URL 格式无效'}

        hostname = (parsed.hostname or '').lower()
        is_loopback = hostname in {'localhost', '127.0.0.1', '::1'}
        if parsed.scheme != 'https' and not (parsed.scheme == 'http' and is_loopback):
            return {'ok': False, 'needsConfig': True, 'error': '非本地 AI 接口必须使用 HTTPS 协议'}

        if not api_key and not is_loopback:
            return {'ok': False, 'needsConfig': True, 'error': '请先在设置中填写 API Base URL 与 API Key'}

        prompts = {
            'translate': '请判断原文语言：若是中文则准确自然地翻译成英文；若是英文或其他外文则翻译成简体中文。只输出翻译结果，不要多余解释。',
            'summarize': '请用简洁清晰的中文要点总结以下内容的核心信息，控制在 3-5 条以内。',
            'polish': '请润色以下文字，使其更专业、流畅、自然，保持原意不变。只输出润色后的正文。',
            'explain': '请简明扼要地解释以下代码或专业内容的核心逻辑与关键概念（使用简体中文）。',
        }

        clean_path = (parsed.path or '').rstrip('/')
        new_path = clean_path if clean_path.endswith('/chat/completions') else f'{clean_path}/chat/completions'
        endpoint = urllib.parse.urlunparse(parsed._replace(path=new_path))

        headers = {'Content-Type': 'application/json'}
        if api_key:
            headers['Authorization'] = f'Bearer {api_key}'

        body = json.dumps(
            {
                'model': model,
                'temperature': 0.3,
                'messages': [
                    {'role': 'system', 'content': prompts[action]},
                    {'role': 'user', 'content': text[:12000]},
                ],
            }
        ).encode('utf-8')

        opener = urllib.request.build_opener(NoRedirectHandler())
        req = urllib.request.Request(endpoint, data=body, headers=headers, method='POST')
        try:
            with opener.open(req, timeout=30) as resp:
                data = json.loads(resp.read().decode('utf-8'))
            result = ((data.get('choices') or [{}])[0].get('message', {}).get('content') or '').strip()
            if not result:
                return {'ok': False, 'error': '模型未返回有效内容'}
            return {'ok': True, 'result': result}
        except urllib.error.HTTPError as exc:
            err_body = ''
            try:
                err_body = exc.read().decode('utf-8', errors='replace')[:120]
            except Exception:
                pass
            return {'ok': False, 'error': f'接口错误 ({exc.code}) {err_body}'}
        except Exception as exc:
            return {'ok': False, 'error': str(exc) or 'AI 请求失败'}


class FloatClipJsApi:
    """Clean JS API surface for pywebview so get_functions() never crawls WinForms objects."""

    def __init__(self, host: FloatClipHost):
        self._host = host

    def get_initial_data(self):
        return self._host.get_initial_data()

    def copy_item(self, item):
        return self._host.copy_item(item)

    def copy_text(self, text):
        return self._host.copy_text(text)

    def create_snippet(self, payload):
        return self._host.create_snippet(payload)

    def paste_item(self, item):
        return self._host.paste_item(item)

    def toggle_pin(self, item_id):
        return self._host.toggle_pin(item_id)

    def delete_item(self, item_id):
        return self._host.delete_item(item_id)

    def clear_unpinned(self):
        return self._host.clear_unpinned()

    def update_settings(self, patch):
        return self._host.update_settings(patch)

    def set_interactive(self, interactive):
        return self._host.set_interactive(interactive)

    def focus_window(self):
        return self._host.focus_window()

    def drag_start(self):
        return self._host.drag_start()

    def drag_move(self):
        return self._host.drag_move()

    def drag_end(self):
        return self._host.drag_end()

    def snap_top_center(self):
        return self._host.snap_top_center()

    def notify_layout_size(self, dims):
        return self._host.notify_layout_size(dims)

    def start_ocr_snip(self):
        return self._host.start_ocr_snip()

    def get_snip_data(self):
        return self._host.get_snip_data()

    def capture_ocr_rect(self, rect):
        return self._host.capture_ocr_rect(rect)

    def cancel_ocr_snip(self):
        return self._host.cancel_ocr_snip()

    def run_ai_process(self, payload):
        return self._host.run_ai_process(payload)


SERVER_PORT = 0
_MUTEX_HANDLE = None


def main():
    global SERVER_PORT, _MUTEX_HANDLE

    sys.excepthook = lambda t, v, tb: log_line(''.join(traceback.format_exception(t, v, tb)))
    threading.excepthook = lambda args: log_line(''.join(traceback.format_exception(args.exc_type, args.exc_value, args.exc_traceback)))

    _MUTEX_HANDLE = kernel32.CreateMutexW(None, False, 'Local\\FloatClipDesktopMutex')
    last_err = ctypes.get_last_error()
    if not _MUTEX_HANDLE:
        log_line(f'CreateMutexW failed: {last_err}')
        sys.exit(1)
    if last_err == 183:
        log_line('FloatClip already running; exiting duplicate instance.')
        kernel32.CloseHandle(_MUTEX_HANDLE)
        _MUTEX_HANDLE = None
        sys.exit(0)

    try:
        if not (DIST_DIR / 'index.html').exists():
            log_line(f'Missing dist/index.html at {DIST_DIR}')
            sys.exit(1)

        server = ThreadedHTTPServer(('127.0.0.1', 0), StaticDistHandler)
        SERVER_PORT = server.server_address[1]
        threading.Thread(target=server.serve_forever, daemon=True).start()
        log_line(f'FloatClip PyWebView host starting on 127.0.0.1:{SERVER_PORT}')

        host = FloatClipHost()
        js_api = FloatClipJsApi(host)
        host.js_api = js_api
        win = webview.create_window(
            'FloatClip · 灵动匣',
            url=f'http://127.0.0.1:{SERVER_PORT}/?desktop=1',
            js_api=js_api,
            width=264,
            height=42,
            min_size=(120, 14),
            frameless=True,
            easy_drag=False,
            shadow=False,
            on_top=True,
            transparent=False,
            focus=True,
            background_color='#FFFFFF',
        )
        host.main_win = win
        win.events.shown += host.on_main_shown
        win.events.loaded += host.on_main_loaded

        user_data = DATA_DIR / 'webview2'
        user_data.mkdir(parents=True, exist_ok=True)
        webview.start(gui='edgechromium', private_mode=False, storage_path=str(user_data))
        host.flush_save_sync()
    finally:
        if _MUTEX_HANDLE:
            kernel32.CloseHandle(_MUTEX_HANDLE)
            _MUTEX_HANDLE = None


if __name__ == '__main__':
    main()
