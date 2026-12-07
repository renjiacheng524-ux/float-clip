import { useCallback, useEffect, useRef, useState } from 'react';
import { Braces, Link2, Palette, Code2, Sparkles, PanelTop } from 'lucide-react';
import { DynamicIsland } from './components/DynamicIsland';
import { SnipOverlay } from './components/SnipOverlay';
import type { AiAction, AppSettings, ClipItem, IslandMode, SettingsPatch, ThemeMode } from './types';
import { buildDemoClip, INITIAL_DEMO_ITEMS, INITIAL_DEMO_SETTINGS } from './utils/mockBridge';

const MAX_ITEMS = 150;

function normalizeTheme(theme: unknown): ThemeMode {
  if (theme === 'sakura') return 'sakura';
  return 'dopamine';
}

function prependClipCapped(prev: ClipItem[], item: ClipItem): ClipItem[] {
  const next = [item, ...prev.filter((x) => x.id !== item.id)];
  if (next.length <= MAX_ITEMS) return next;
  const pinned = next.filter((x) => x.pinned);
  const unpinned = next.filter((x) => !x.pinned).slice(0, Math.max(0, MAX_ITEMS - pinned.length));
  return [...pinned, ...unpinned].sort((a, b) => b.createdAt - a.createdAt);
}

function MainIslandApp() {
  const isElectron = Boolean(window.floatClip?.isElectron);
  const [mode, setMode] = useState<IslandMode>('rest');
  const [items, setItems] = useState<ClipItem[]>(isElectron ? [] : INITIAL_DEMO_ITEMS);
  const [pulseItem, setPulseItem] = useState<ClipItem | null>(isElectron ? null : INITIAL_DEMO_ITEMS[0]);
  const [settings, setSettings] = useState<AppSettings>(INITIAL_DEMO_SETTINGS);
  const [statusBanner, setStatusBanner] = useState<{ text: string; tone: 'success' | 'info' | 'warn' } | null>(null);
  const bannerTimerRef = useRef<number | null>(null);

  const showBanner = useCallback((text: string, tone: 'success' | 'info' | 'warn' = 'success') => {
    setStatusBanner({ text, tone });
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => {
      bannerTimerRef.current = null;
      setStatusBanner(null);
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  // Synchronize Electron window interactivity & focus outside state updaters
  useEffect(() => {
    const bridge = window.floatClip;
    if (!bridge) return;
    if (mode === 'expanded') {
      bridge.focusWindow();
      bridge.setInteractive(true);
    } else if (mode === 'rest') {
      bridge.setInteractive(false);
    }
  }, [mode]);

  useEffect(() => {
    const bridge = window.floatClip;
    if (!bridge) return;

    bridge
      .getInitialData()
      .then((data) => {
        if (data.items) setItems(data.items.slice(0, MAX_ITEMS));
        if (data.settings) {
          setSettings({
            ...INITIAL_DEMO_SETTINGS,
            ...data.settings,
            theme: normalizeTheme(data.settings.theme),
          });
        }
      })
      .catch(() => {});

    const offNewClip = bridge.onNewClip((item) => {
      setItems((prev) => prependClipCapped(prev, item));
      setPulseItem(item);
      setMode((cur) => (cur === 'expanded' ? 'expanded' : 'pulse'));
    });

    const offToggle = bridge.onToggleExpanded((force) => {
      setMode((cur) => {
        if (typeof force === 'boolean') return force ? 'expanded' : 'rest';
        return cur === 'expanded' ? 'rest' : 'expanded';
      });
    });

    const offBlurred = bridge.onBlurred(() => {
      setMode((cur) => (cur === 'expanded' ? 'rest' : cur));
    });

    const offForceRest = bridge.onForceRest(() => {
      setMode('rest');
    });

    const offOcr = bridge.onOcrCompleted((res) => {
      if (res.ok && res.item) {
        setItems((prev) => prependClipCapped(prev, res.item!));
        setPulseItem(res.item);
        setMode('pulse');
        showBanner('OCR 识别完成并已复制', 'success');
      } else {
        setMode('rest');
        showBanner(res.error || '未识别到文字', 'warn');
      }
    });

    return () => {
      offNewClip();
      offToggle();
      offBlurred();
      offForceRest();
      offOcr();
    };
  }, [showBanner]);

  const handleCopyText = useCallback(
    async (text: string, label = '已复制到剪贴板') => {
      if (window.floatClip) {
        const res = await window.floatClip.copyText(text);
        if (res.item) {
          setItems((prev) => prependClipCapped(prev, res.item!));
        }
      } else {
        await navigator.clipboard?.writeText(text).catch(() => {});
        const created = buildDemoClip(text, { source: 'transform' });
        setItems((prev) => prependClipCapped(prev, created));
      }
      showBanner(label, 'success');
    },
    [showBanner],
  );

  const handleCreateSnippet = useCallback(
    async (payload: { content: string; title?: string; pinned?: boolean }): Promise<ClipItem | null> => {
      const cleanContent = payload.content;
      if (!cleanContent.trim()) {
        showBanner('片段内容不能为空', 'warn');
        return null;
      }

      if (window.floatClip) {
        const res = await window.floatClip.createSnippet(payload);
        if (res.ok && res.item) {
          setItems((prev) => prependClipCapped(prev, res.item!));
          showBanner('已保存为置顶常用片段', 'success');
          return res.item;
        }
        showBanner(res.error || '保存片段失败', 'warn');
        return null;
      }

      const created = buildDemoClip(cleanContent, {
        title: payload.title,
        pinned: payload.pinned ?? true,
        source: 'manual',
      });
      setItems((prev) => prependClipCapped(prev, created));
      showBanner('已保存为置顶常用片段', 'success');
      return created;
    },
    [showBanner],
  );

  const handleCopyItem = useCallback(
    async (item: ClipItem, label = '已复制到剪贴板') => {
      if (window.floatClip) {
        await window.floatClip.copyItem(item);
      } else if (item.type !== 'image') {
        await navigator.clipboard?.writeText(item.content).catch(() => {});
      }
      showBanner(label, 'success');
    },
    [showBanner],
  );

  const handlePasteItem = useCallback(
    async (item: ClipItem) => {
      if (window.floatClip) {
        await window.floatClip.pasteItem(item);
      } else {
        await navigator.clipboard?.writeText(item.content).catch(() => {});
        showBanner('浏览器预览模式：已复制到剪贴板', 'info');
      }
    },
    [showBanner],
  );

  const handleTogglePin = useCallback(async (id: string) => {
    if (window.floatClip) {
      const res = await window.floatClip.togglePin(id);
      if (res.items) setItems(res.items);
    } else {
      setItems((prev) => prev.map((x) => (x.id === id ? { ...x, pinned: !x.pinned } : x)));
    }
  }, []);

  const handleDeleteItem = useCallback(async (id: string) => {
    if (window.floatClip) {
      const res = await window.floatClip.deleteItem(id);
      if (res.items) setItems(res.items);
    } else {
      setItems((prev) => prev.filter((x) => x.id !== id));
    }
  }, []);

  const handleClearUnpinned = useCallback(async () => {
    if (window.floatClip) {
      const res = await window.floatClip.clearUnpinned();
      if (res.items) setItems(res.items);
    } else {
      setItems((prev) => prev.filter((x) => x.pinned));
    }
    showBanner('已清理未置顶记录', 'info');
  }, [showBanner]);

  const handleUpdateSettings = useCallback(async (patch: SettingsPatch) => {
    setSettings((prev) => ({
      ...prev,
      ...(patch.theme !== undefined ? { theme: normalizeTheme(patch.theme) } : {}),
      ...(patch.autoPaste !== undefined ? { autoPaste: patch.autoPaste } : {}),
      ...(patch.soundCue !== undefined ? { soundCue: patch.soundCue } : {}),
      ...(patch.edgePeek !== undefined ? { edgePeek: patch.edgePeek } : {}),
      ...(patch.aiBaseUrl !== undefined ? { aiBaseUrl: patch.aiBaseUrl } : {}),
      ...(patch.aiModel !== undefined ? { aiModel: patch.aiModel } : {}),
      ...(patch.clearAiApiKey
        ? { aiApiKey: '', hasAiApiKey: false }
        : patch.aiApiKey !== undefined && patch.aiApiKey.trim().length > 0
          ? { aiApiKey: '', hasAiApiKey: true }
          : {}),
    }));

    if (window.floatClip) {
      const res = await window.floatClip.updateSettings(patch);
      if (res.settings) {
        setSettings({
          ...res.settings,
          theme: normalizeTheme(res.settings.theme),
        });
      }
    }
  }, []);

  const handleStartOcr = useCallback(async () => {
    if (window.floatClip) {
      await window.floatClip.startOcrSnip();
    } else {
      const ocrClip = buildDemoClip('FloatClip 本地 WinRT 中文 OCR 演示：识别准确率高，完全离线免联网。', {
        source: 'ocr',
      });
      setItems((prev) => prependClipCapped(prev, ocrClip));
      setPulseItem(ocrClip);
      setMode('pulse');
      showBanner('预览模式：已模拟 OCR 截字识别', 'info');
    }
  }, [showBanner]);

  const handleRunAi = useCallback(async (action: AiAction, text: string) => {
    if (window.floatClip) {
      return window.floatClip.runAiProcess({ action, text });
    }
    return { ok: false, needsConfig: true, error: '浏览器预览模式请在桌面端配置 AI 接口' };
  }, []);

  const simulateCopy = (content: string) => {
    const clip = buildDemoClip(content);
    setItems((prev) => prependClipCapped(prev, clip));
    setPulseItem(clip);
    setMode('pulse');
  };

  const isDopamine = settings.theme !== 'sakura';
  const browserStageClass = isElectron
    ? 'bg-transparent'
    : isDopamine
      ? 'fc-browser-stage-dopamine'
      : 'fc-browser-stage-sakura';

  return (
    <div className={`w-screen h-screen relative overflow-hidden ${browserStageClass}`}>
      <DynamicIsland
        mode={mode}
        setMode={setMode}
        items={items}
        pulseItem={pulseItem}
        settings={settings}
        statusBanner={statusBanner}
        onShowBanner={showBanner}
        onCopyText={handleCopyText}
        onCreateSnippet={handleCreateSnippet}
        onCopyItem={handleCopyItem}
        onPasteItem={handlePasteItem}
        onTogglePin={handleTogglePin}
        onDeleteItem={handleDeleteItem}
        onClearUnpinned={handleClearUnpinned}
        onUpdateSettings={handleUpdateSettings}
        onStartOcr={handleStartOcr}
        onRunAi={handleRunAi}
      />

      {/* Browser-only interactive demo dock (hidden inside Electron desktop app) */}
      {!isElectron && (
        <div
          className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-2xl text-xs whitespace-nowrap ${
            isDopamine ? 'fc-glass-dopamine text-[#1E2430]' : 'fc-glass-sakura text-[#31222A]'
          }`}
        >
          <span className={`text-[11px] pr-1 flex items-center gap-1 ${isDopamine ? 'text-[#64748B]' : 'text-[#846B78]'}`}>
            <Sparkles className={`w-3.5 h-3.5 ${isDopamine ? 'text-[#0EA5E9]' : 'text-[#EB6A95]'}`} />
            预览演示栏
          </span>
          <button
            type="button"
            onClick={() => setMode((m) => (m === 'expanded' ? 'rest' : 'expanded'))}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-medium transition-colors ${
              isDopamine
                ? 'bg-sky-50 text-sky-600 hover:bg-sky-100 border border-sky-200/80'
                : 'bg-[#EB6A95]/12 hover:bg-[#EB6A95]/20 text-[#B83B68]'
            }`}
          >
            <PanelTop className={`w-3.5 h-3.5 ${isDopamine ? 'text-[#0EA5E9]' : 'text-[#EB6A95]'}`} />
            {mode === 'expanded' ? '收起胶囊' : '展开工作台'}
          </button>
          <button
            type="button"
            onClick={() =>
              simulateCopy('{"name":"FloatClip","version":1,"features":["DynamicIsland","OfflineOCR","AutoPaste"]}')
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-100/85 hover:bg-amber-200/75 text-amber-700 transition-colors"
          >
            <Braces className="w-3.5 h-3.5 text-amber-600" />
            模拟复制 JSON
          </button>
          <button
            type="button"
            onClick={() =>
              simulateCopy('https://react.dev/reference/react/useState?utm_source=x&fbclid=demo123&spm=201')
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-sky-100/85 hover:bg-sky-200/75 text-sky-700 transition-colors"
          >
            <Link2 className="w-3.5 h-3.5 text-sky-600" />
            模拟复制追踪链接
          </button>
          <button
            type="button"
            onClick={() => simulateCopy('#0EA5E9')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-100/85 hover:bg-rose-200/75 text-rose-700 transition-colors"
          >
            <Palette className="w-3.5 h-3.5 text-rose-600" />
            模拟复制色值
          </button>
          <button
            type="button"
            onClick={() =>
              simulateCopy('export function greet(user: string) {\n  return `Hello, ${user}`;\n}')
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-violet-100/85 hover:bg-violet-200/75 text-violet-700 transition-colors"
          >
            <Code2 className="w-3.5 h-3.5 text-violet-600" />
            模拟复制代码
          </button>
        </div>
      )}
    </div>
  );
}

export function App() {
  if (window.location.hash === '#snip') {
    return <SnipOverlay />;
  }
  return <MainIslandApp />;
}

export default App;
