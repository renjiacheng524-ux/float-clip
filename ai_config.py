# -*- coding: utf-8 -*-
"""灵动匣 FloatClip —— AI 通道配置工具（双击 AI配置.bat 运行）
写入路径与 app.py 完全一致：DPAPI 加密后存进 %APPDATA%\\FloatClip\\floatclip-data.json
"""
import base64, ctypes, json, os, shutil, time
from ctypes import wintypes
from pathlib import Path

DATA_DIR = Path(os.environ.get('APPDATA') or (Path.home() / 'AppData' / 'Roaming')) / 'FloatClip'
STORE_PATH = DATA_DIR / 'floatclip-data.json'

crypt32 = ctypes.WinDLL('crypt32', use_last_error=True)
kernel32 = ctypes.WinDLL('kernel32', use_last_error=True)


class DATA_BLOB(ctypes.Structure):
    _fields_ = [('cbData', wintypes.DWORD), ('pbData', ctypes.POINTER(ctypes.c_byte))]


crypt32.CryptProtectData.argtypes = [ctypes.POINTER(DATA_BLOB), wintypes.LPCWSTR,
                                     ctypes.POINTER(DATA_BLOB), ctypes.c_void_p,
                                     ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(DATA_BLOB)]
crypt32.CryptProtectData.restype = wintypes.BOOL
kernel32.LocalFree.argtypes = [ctypes.c_void_p]


def dpapi_encrypt(plaintext: str) -> str:
    if not plaintext:
        return ''
    raw = plaintext.encode('utf-8')
    buf = (ctypes.c_byte * len(raw)).from_buffer_copy(raw)
    in_blob = DATA_BLOB(len(raw), buf)
    out_blob = DATA_BLOB()
    crypt32.CryptProtectData(ctypes.byref(in_blob), 'FloatClip', None, None, None, 0, ctypes.byref(out_blob))
    try:
        return base64.b64encode(ctypes.string_at(out_blob.pbData, out_blob.cbData)).decode('ascii')
    finally:
        kernel32.LocalFree(out_blob.pbData)


PRESETS = {
    '1': ('阿里云百炼（Qwen）', 'https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen3.8-flash'),
    '2': ('Google Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai', 'gemini-3.5-flash'),
    '3': ('Pollinations 免费公共通道（无需密钥）', 'https://text.pollinations.ai/openai', 'openai'),
    '4': ('自定义', None, None),
}


def load():
    return json.loads(STORE_PATH.read_text(encoding='utf-8'))


def save(store):
    tmp = STORE_PATH.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(store, ensure_ascii=False, indent=2), encoding='utf-8')
    os.replace(tmp, STORE_PATH)


def main():
    if not STORE_PATH.exists():
        print('找不到配置文件:', STORE_PATH)
        return
    store = load()
    s = store.setdefault('settings', {})
    print('当前配置')
    print('  Base URL :', s.get('aiBaseUrl') or '(空)')
    print('  模型     :', s.get('aiModel') or '(空)')
    print('  密钥     :', '已设置' if s.get('aiApiKeyEnc') or s.get('aiApiKey') else '未设置')
    print()
    for k, v in PRESETS.items():
        print(f'  {k}. {v[0]}')
    print()
    choice = input('选一个（直接回车=退出）: ').strip()
    if not choice:
        return
    if choice not in PRESETS:
        print('无效选项')
        return
    name, base, model = PRESETS[choice]
    if choice == '4':
        base = input('Base URL（例如 https://xxx/v1）: ').strip()
        model = input('模型名: ').strip()
    key = ''
    if choice != '3':
        key = input('API Key（粘贴后回车）: ').strip()
    else:
        key = 'pollinations-free'
        print('免费通道无需密钥，已自动填占位符。')
    if not base or not model:
        print('Base URL 和模型名不能为空')
        return

    bak = STORE_PATH.with_suffix('.json.bak-%s' % time.strftime('%Y%m%d-%H%M%S'))
    shutil.copy2(STORE_PATH, bak)
    s['aiBaseUrl'] = base.rstrip('/')
    s['aiModel'] = model
    enc = dpapi_encrypt(key)
    s['aiApiKeyEnc'] = enc
    s['aiApiKey'] = '' if enc else key
    save(store)
    print()
    print('已写入 ->', name)
    print('  备份:', bak.name)
    print('  重启灵动匣后生效：托盘图标右键退出，再双击桌面的「灵动匣 FloatClip」图标。')


if __name__ == '__main__':
    main()
    input('\n按回车关闭...')
