import type { FloatClipBridge } from '../types';

interface PyWebViewApi {
  get_initial_data: () => ReturnType<FloatClipBridge['getInitialData']>;
  copy_item: (item: Parameters<FloatClipBridge['copyItem']>[0]) => ReturnType<FloatClipBridge['copyItem']>;
  copy_text: (text: string) => ReturnType<FloatClipBridge['copyText']>;
  create_snippet: (payload: Parameters<FloatClipBridge['createSnippet']>[0]) => ReturnType<FloatClipBridge['createSnippet']>;
  paste_item: (item: Parameters<FloatClipBridge['pasteItem']>[0]) => ReturnType<FloatClipBridge['pasteItem']>;
  toggle_pin: (id: string) => ReturnType<FloatClipBridge['togglePin']>;
  delete_item: (id: string) => ReturnType<FloatClipBridge['deleteItem']>;
  clear_unpinned: () => ReturnType<FloatClipBridge['clearUnpinned']>;
  update_settings: (patch: Parameters<FloatClipBridge['updateSettings']>[0]) => ReturnType<FloatClipBridge['updateSettings']>;
  set_interactive: (interactive: boolean) => Promise<void> | void;
  focus_window: () => Promise<void> | void;
  drag_start: () => Promise<void> | void;
  drag_move: () => Promise<void> | void;
  drag_end: () => Promise<void> | void;
  snap_top_center: () => Promise<void> | void;
  notify_layout_size: (dims: { width: number; height: number; radius?: number }) => Promise<void> | void;
  start_ocr_snip: () => ReturnType<FloatClipBridge['startOcrSnip']>;
  get_snip_data: () => ReturnType<FloatClipBridge['getSnipData']>;
  capture_ocr_rect: (rect: Parameters<FloatClipBridge['captureOcrRect']>[0]) => ReturnType<FloatClipBridge['captureOcrRect']>;
  cancel_ocr_snip: () => ReturnType<FloatClipBridge['cancelOcrSnip']>;
  run_ai_process: (payload: Parameters<FloatClipBridge['runAiProcess']>[0]) => ReturnType<FloatClipBridge['runAiProcess']>;
}

declare global {
  interface Window {
    pywebview?: {
      api?: PyWebViewApi;
    };
    __floatClipEmit?: (channel: string, payload?: unknown) => void;
  }
}

function waitForPyWebViewApi(timeoutMs = 1500): Promise<PyWebViewApi | undefined> {
  if (window.pywebview?.api) {
    return Promise.resolve(window.pywebview.api);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.removeEventListener('pywebviewready', onReady);
      window.clearTimeout(timer);
      resolve(window.pywebview?.api);
    };
    const onReady = () => finish();
    const timer = window.setTimeout(finish, timeoutMs);
    window.addEventListener('pywebviewready', onReady, { once: true });
  });
}

export async function initPyWebViewBridge(): Promise<void> {
  if (window.floatClip) return;

  const isDesktopParam = window.location.search.includes('desktop=1');
  if (!window.pywebview?.api && !isDesktopParam) {
    return;
  }

  const api = await waitForPyWebViewApi(isDesktopParam ? 5000 : 1500);
  if (!api || window.floatClip) return;

  const listeners = new Map<string, Set<(payload: unknown) => void>>();

  window.__floatClipEmit = (channel: string, payload?: unknown) => {
    const subs = listeners.get(channel);
    if (!subs) return;
    for (const cb of subs) {
      try {
        cb(payload);
      } catch {
        // Ignore subscriber exceptions
      }
    }
  };

  function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
    let set = listeners.get(channel);
    if (!set) {
      set = new Set();
      listeners.set(channel, set);
    }
    const wrapped = cb as (payload: unknown) => void;
    set.add(wrapped);
    return () => {
      set?.delete(wrapped);
    };
  }

  const fire = (fn: () => Promise<unknown> | void) => {
    try {
      Promise.resolve(fn()).catch(() => {});
    } catch {
      // Ignore bridge fire-and-forget errors
    }
  };

  window.floatClip = {
    isElectron: true,
    getInitialData: () => api.get_initial_data(),
    copyItem: (item) => api.copy_item(item),
    copyText: (text) => api.copy_text(text),
    createSnippet: (payload) => api.create_snippet(payload),
    pasteItem: (item) => api.paste_item(item),
    togglePin: (id) => api.toggle_pin(id),
    deleteItem: (id) => api.delete_item(id),
    clearUnpinned: () => api.clear_unpinned(),
    updateSettings: (patch) => api.update_settings(patch),
    setInteractive: (interactive) => fire(() => api.set_interactive(Boolean(interactive))),
    focusWindow: () => fire(() => api.focus_window()),
    dragStart: () => fire(() => api.drag_start()),
    dragMove: () => fire(() => api.drag_move()),
    dragEnd: () => fire(() => api.drag_end()),
    snapTopCenter: () => fire(() => api.snap_top_center()),
    notifyLayoutSize: (dims) => fire(() => api.notify_layout_size(dims)),
    startOcrSnip: () => api.start_ocr_snip(),
    getSnipData: () => api.get_snip_data(),
    captureOcrRect: (rect) => api.capture_ocr_rect(rect),
    cancelOcrSnip: () => api.cancel_ocr_snip(),
    runAiProcess: (payload) => api.run_ai_process(payload),
    onNewClip: (cb) => subscribe('clipboard:new-item', cb),
    onToggleExpanded: (cb) => subscribe('window:toggle-expanded', cb),
    onBlurred: (cb) => subscribe('window:blurred', cb),
    onForceRest: (cb) => subscribe('window:force-rest', cb),
    onOcrCompleted: (cb) => subscribe('ocr:completed', cb),
  };
}
