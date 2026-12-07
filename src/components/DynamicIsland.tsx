import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Braces,
  Check,
  Code2,
  Copy,
  CornerDownLeft,
  FileText,
  GripVertical,
  Image as ImageIcon,
  KeyRound,
  Link2,
  Maximize2,
  Minimize2,
  Palette,
  Pin,
  PinOff,
  Plus,
  QrCode,
  ScanText,
  Search,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AiAction,
  AppSettings,
  ClipItem,
  ClipType,
  FilterCategory,
  IslandMode,
  SettingsPatch,
} from '../types';
import {
  formatRelativeTime,
  getContextualActions,
  getWorkbenchTransforms,
  parseColor,
  stripUrlTracking,
} from '../utils/transforms';
import { QrCodeSvg } from './QrCodeSvg';

const ISLAND_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.75,
};

const MICRO_SPRING = {
  type: 'spring' as const,
  stiffness: 520,
  damping: 28,
  mass: 0.5,
};

const TYPE_META_DOPAMINE: Record<
  ClipType,
  { label: string; colorClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  json: { label: 'JSON', colorClass: 'text-amber-600 bg-amber-100/90 border-amber-300/70', Icon: Braces },
  url: { label: '链接', colorClass: 'text-sky-600 bg-sky-100/90 border-sky-300/70', Icon: Link2 },
  color: { label: '色值', colorClass: 'text-rose-600 bg-rose-100/90 border-rose-300/70', Icon: Palette },
  code: { label: '代码', colorClass: 'text-violet-600 bg-violet-100/90 border-violet-300/70', Icon: Code2 },
  image: { label: '图片', colorClass: 'text-emerald-600 bg-emerald-100/90 border-emerald-300/70', Icon: ImageIcon },
  text: { label: '文本', colorClass: 'text-slate-700 bg-slate-100/90 border-slate-300/70', Icon: FileText },
};

const TYPE_META_SAKURA: Record<
  ClipType,
  { label: string; colorClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  json: { label: 'JSON', colorClass: 'text-amber-700 bg-amber-500/12 border-amber-400/35', Icon: Braces },
  url: { label: '链接', colorClass: 'text-[#B83B68] bg-[#EB6A95]/12 border-[#EB6A95]/30', Icon: Link2 },
  color: { label: '色值', colorClass: 'text-pink-700 bg-pink-500/12 border-pink-400/30', Icon: Palette },
  code: { label: '代码', colorClass: 'text-purple-700 bg-purple-500/10 border-purple-400/30', Icon: Code2 },
  image: { label: '图片', colorClass: 'text-[#169C6E] bg-[#28A77A]/12 border-[#28A77A]/30', Icon: ImageIcon },
  text: { label: '文本', colorClass: 'text-[#6B5460] bg-[#846B78]/10 border-[#846B78]/25', Icon: FileText },
};

const CATEGORIES: { id: FilterCategory; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'pinned', label: '置顶' },
  { id: 'text', label: '文本' },
  { id: 'url', label: '链接' },
  { id: 'code', label: '代码' },
  { id: 'color', label: '颜色' },
  { id: 'image', label: '图片' },
];

const AI_PRESETS = [
  { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { label: 'Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash' },
  { label: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b' },
];

interface DynamicIslandProps {
  mode: IslandMode;
  setMode: React.Dispatch<React.SetStateAction<IslandMode>>;
  items: ClipItem[];
  pulseItem: ClipItem | null;
  settings: AppSettings;
  statusBanner: { text: string; tone: 'success' | 'info' | 'warn' } | null;
  onShowBanner: (text: string, tone?: 'success' | 'info' | 'warn') => void;
  onCopyText: (text: string, label?: string) => Promise<void>;
  onCreateSnippet: (payload: { content: string; title?: string; pinned?: boolean }) => Promise<ClipItem | null>;
  onCopyItem: (item: ClipItem, label?: string) => Promise<void>;
  onPasteItem: (item: ClipItem) => Promise<void>;
  onTogglePin: (id: string) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onClearUnpinned: () => Promise<void>;
  onUpdateSettings: (patch: SettingsPatch) => Promise<void>;
  onStartOcr: () => Promise<void>;
  onRunAi: (
    action: AiAction,
    text: string,
  ) => Promise<{ ok: boolean; result?: string; needsConfig?: boolean; error?: string }>;
}

export const DynamicIsland: React.FC<DynamicIslandProps> = ({
  mode,
  setMode,
  items,
  pulseItem,
  settings,
  statusBanner,
  onShowBanner,
  onCopyText,
  onCreateSnippet,
  onCopyItem,
  onPasteItem,
  onTogglePin,
  onDeleteItem,
  onClearUnpinned,
  onUpdateSettings,
  onStartOcr,
  onRunAi,
}) => {
  const isDopamine = settings.theme !== 'sakura';
  const typeMeta = isDopamine ? TYPE_META_DOPAMINE : TYPE_META_SAKURA;

  const [restHovered, setRestHovered] = useState(false);
  const [pulseHovered, setPulseHovered] = useState(false);
  const [pulseQrOpen, setPulseQrOpen] = useState(false);
  const [pulseQrCleaned, setPulseQrCleaned] = useState(false);
  const [inspectorQrOpen, setInspectorQrOpen] = useState(false);
  const [inspectorQrCleaned, setInspectorQrCleaned] = useState(false);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<FilterCategory>('all');
  const [selectedId, setSelectedId] = useState<string>('');
  const [draftText, setDraftText] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [snippetTitle, setSnippetTitle] = useState('');
  const [snippetContent, setSnippetContent] = useState('');
  const [aiLoading, setAiLoading] = useState<AiAction | null>(null);
  const [pulseConfirmed, setPulseConfirmed] = useState<string | null>(null);
  const [confirmedActionKey, setConfirmedActionKey] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Local debounced drafts for Settings text inputs
  const [draftBaseUrl, setDraftBaseUrl] = useState(settings.aiBaseUrl);
  const [draftModel, setDraftModel] = useState(settings.aiModel);
  const [draftApiKey, setDraftApiKey] = useState('');

  const searchInputRef = useRef<HTMLInputElement>(null);
  const composerTitleRef = useRef<HTMLInputElement>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const pulseActionTimerRef = useRef<number | null>(null);
  const confirmFlashTimerRef = useRef<number | null>(null);
  const settingsDebounceRef = useRef<number | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const didDragRef = useRef(false);

  const flashConfirmed = useCallback((key: string) => {
    setConfirmedActionKey(key);
    if (confirmFlashTimerRef.current) window.clearTimeout(confirmFlashTimerRef.current);
    confirmFlashTimerRef.current = window.setTimeout(() => {
      confirmFlashTimerRef.current = null;
      setConfirmedActionKey(null);
    }, 1100);
  }, []);

  useEffect(() => {
    setDraftBaseUrl(settings.aiBaseUrl);
  }, [settings.aiBaseUrl]);

  useEffect(() => {
    setDraftModel(settings.aiModel);
  }, [settings.aiModel]);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
      if (pulseActionTimerRef.current) window.clearTimeout(pulseActionTimerRef.current);
      if (confirmFlashTimerRef.current) window.clearTimeout(confirmFlashTimerRef.current);
      if (settingsDebounceRef.current) window.clearTimeout(settingsDebounceRef.current);
      if (dragCleanupRef.current) dragCleanupRef.current();
    };
  }, []);

  const scheduleSettingsUpdate = useCallback(
    (patch: SettingsPatch) => {
      if (settingsDebounceRef.current) window.clearTimeout(settingsDebounceRef.current);
      settingsDebounceRef.current = window.setTimeout(() => {
        settingsDebounceRef.current = null;
        onUpdateSettings(patch);
      }, 300);
    },
    [onUpdateSettings],
  );

  // Latest item for Rest Capsule
  const latestItem = items[0] ?? null;

  // Filtered list for Expanded Workbench
  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (category === 'pinned' && !item.pinned) return false;
      if (category === 'code' && item.type !== 'code' && item.type !== 'json') return false;
      if (category !== 'all' && category !== 'pinned' && category !== 'code' && item.type !== category) return false;
      if (!q) return true;
      return (
        item.content.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q) ||
        Boolean(item.title && item.title.toLowerCase().includes(q))
      );
    });
  }, [items, category, search]);

  // Top 5 pinned items for Alt+1..5 / 1..5 quick-pick
  const pinnedQuickItems = useMemo(() => items.filter((x) => x.pinned).slice(0, 5), [items]);
  const pinnedIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    pinnedQuickItems.forEach((item, idx) => map.set(item.id, idx + 1));
    return map;
  }, [pinnedQuickItems]);

  const selectedItem = useMemo(
    () => filteredItems.find((i) => i.id === selectedId) || filteredItems[0] || null,
    [filteredItems, selectedId],
  );

  // Sync editor draft when selected item changes
  useEffect(() => {
    if (selectedItem) {
      setSelectedId(selectedItem.id);
      setDraftText(selectedItem.content);
    } else {
      setDraftText('');
    }
    setInspectorQrOpen(false);
    setInspectorQrCleaned(false);
  }, [selectedItem?.id, selectedItem?.content]);

  // Reset transient hover & QR states when leaving modes
  useEffect(() => {
    if (mode !== 'rest') setRestHovered(false);
    if (mode !== 'pulse') {
      setPulseHovered(false);
      setPulseQrOpen(false);
      setPulseQrCleaned(false);
    }
  }, [mode]);

  // Reset QR state when pulseItem changes
  useEffect(() => {
    setPulseQrOpen(false);
    setPulseQrCleaned(false);
    if (pulseActionTimerRef.current) {
      window.clearTimeout(pulseActionTimerRef.current);
      pulseActionTimerRef.current = null;
    }
    setPulseConfirmed(null);
  }, [pulseItem?.id]);

  // Focus search input when expanding
  useEffect(() => {
    if (mode === 'expanded') {
      const t = window.setTimeout(() => searchInputRef.current?.focus(), 90);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [mode]);

  // Focus composer title when opening snippet composer
  useEffect(() => {
    if (composerOpen) {
      const t = window.setTimeout(() => composerTitleRef.current?.focus(), 60);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [composerOpen]);

  // Auto-collapse Live Capture Pulse after 2.8s (pauses while hovered or QR open)
  useEffect(() => {
    if (pulseTimerRef.current) {
      window.clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = null;
    }
    if (mode === 'pulse' && !pulseHovered && !pulseQrOpen) {
      pulseTimerRef.current = window.setTimeout(() => {
        setPulseConfirmed(null);
        setMode('rest');
      }, 2800);
    }
    return () => {
      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
    };
  }, [mode, pulseHovered, pulseQrOpen, pulseItem?.id, setMode]);

  const handleSaveSnippet = useCallback(async () => {
    if (!snippetContent.trim()) {
      onShowBanner('请先输入片段内容', 'warn');
      return;
    }
    const created = await onCreateSnippet({
      content: snippetContent,
      title: snippetTitle,
      pinned: true,
    });
    if (created) {
      setSnippetTitle('');
      setSnippetContent('');
      setComposerOpen(false);
      setSelectedId(created.id);
    }
  }, [snippetContent, snippetTitle, onCreateSnippet, onShowBanner]);

  const triggerQuickPick = useCallback(
    (slotIndex: number) => {
      const target = pinnedQuickItems[slotIndex];
      if (!target) return;
      setSelectedId(target.id);
      if (settings.autoPaste) {
        onPasteItem(target);
      } else {
        onCopyItem(target, `已复制置顶片段 #${slotIndex + 1}`);
      }
    },
    [pinnedQuickItems, settings.autoPaste, onPasteItem, onCopyItem],
  );

  // Keyboard navigation & shortcuts in Expanded Workbench
  useEffect(() => {
    if (mode !== 'expanded') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (composerOpen) {
          setComposerOpen(false);
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else {
          setMode('rest');
        }
        return;
      }

      if (composerOpen && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleSaveSnippet();
        return;
      }

      const activeEl = document.activeElement as HTMLElement | null;
      const tag = activeEl?.tagName || '';
      const isEditingField =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(activeEl?.isContentEditable);

      // Quick-pick Alt+1..5 (works anywhere) or 1..5 (when not typing in inputs)
      if (/^[1-5]$/.test(e.key) && (e.altKey || (!isEditingField && !e.ctrlKey && !e.metaKey && !settingsOpen && !composerOpen))) {
        const slot = Number(e.key) - 1;
        if (pinnedQuickItems[slot]) {
          e.preventDefault();
          triggerQuickPick(slot);
          return;
        }
      }

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (tag === 'TEXTAREA' || composerOpen || settingsOpen) return;
        e.preventDefault();
        if (filteredItems.length === 0) return;
        const idx = filteredItems.findIndex((x) => x.id === selectedItem?.id);
        const nextIdx =
          e.key === 'ArrowDown'
            ? (idx + 1) % filteredItems.length
            : (idx - 1 + filteredItems.length) % filteredItems.length;
        setSelectedId(filteredItems[nextIdx].id);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p' && selectedItem && !composerOpen) {
        e.preventDefault();
        onTogglePin(selectedItem.id);
        return;
      }

      if (e.key === 'Enter' && !e.shiftKey && selectedItem) {
        const isSearchInput = activeEl === searchInputRef.current;
        if (
          settingsOpen ||
          composerOpen ||
          tag === 'BUTTON' ||
          tag === 'TEXTAREA' ||
          tag === 'A' ||
          tag === 'SELECT' ||
          (tag === 'INPUT' && !isSearchInput)
        ) {
          return;
        }
        e.preventDefault();
        const editedItem =
          selectedItem.type === 'image' ? selectedItem : { ...selectedItem, content: draftText };
        if (settings.autoPaste) {
          onPasteItem(editedItem);
        } else {
          onCopyItem(editedItem, '已复制到剪贴板');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    mode,
    settingsOpen,
    composerOpen,
    filteredItems,
    selectedItem,
    draftText,
    settings.autoPaste,
    pinnedQuickItems,
    triggerQuickPick,
    handleSaveSnippet,
    onTogglePin,
    onPasteItem,
    onCopyItem,
    setMode,
  ]);

  // Window drag handler with >4px threshold, PointerCapture, and blur/pointercancel safety
  const startWindowDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest?.('button, input, textarea, select, a')) return;
    e.preventDefault();

    if (dragCleanupRef.current) {
      dragCleanupRef.current();
    }

    const target = e.currentTarget;
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    let dragStarted = false;
    didDragRef.current = false;

    try {
      target.setPointerCapture(pointerId);
    } catch {
      // Ignore if pointer capture unavailable
    }

    const onMove = (moveEvent: PointerEvent) => {
      if (!dragStarted) {
        if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) <= 4) {
          return;
        }
        dragStarted = true;
        didDragRef.current = true;
        setIsDragging(true);
        window.floatClip?.setInteractive(true);
        window.floatClip?.dragStart();
      }
      window.floatClip?.dragMove();
    };

    const cleanup = () => {
      if (dragStarted) {
        setIsDragging(false);
        window.floatClip?.dragEnd();
        window.setTimeout(() => {
          didDragRef.current = false;
        }, 60);
      }
      try {
        if (target.hasPointerCapture(pointerId)) {
          target.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      window.removeEventListener('blur', cleanup);
      dragCleanupRef.current = null;
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
    window.addEventListener('blur', cleanup);
  };

  const handleDragAreaDoubleClick = (e: React.MouseEvent<HTMLElement>) => {
    if ((e.target as HTMLElement | null)?.closest?.('button, input, textarea, select, a')) return;
    window.floatClip?.snapTopCenter();
  };

  const handleContainerEnter = () => {
    window.floatClip?.setInteractive(true);
  };

  const handleContainerLeave = () => {
    if (!isDragging && mode !== 'expanded') {
      window.floatClip?.setInteractive(false);
    }
  };

  const handleShellPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  const activePulseItem = pulseItem || latestItem;
  const pulseActions = activePulseItem ? getContextualActions(activePulseItem) : [];
  const workbenchTransforms = selectedItem ? getWorkbenchTransforms(selectedItem) : [];
  const colorInfo = selectedItem?.type === 'color' ? parseColor(draftText || selectedItem.content) : null;
  const pulseColorInfo = activePulseItem?.type === 'color' ? parseColor(activePulseItem.content) : null;

  const triggerPulseAction = async (label: string, fn: (t: string) => string) => {
    if (!activePulseItem) return;
    try {
      const next = fn(activePulseItem.content);
      await onCopyText(next, `已${label}并复制`);
      setPulseConfirmed(`已${label}`);
      if (pulseActionTimerRef.current) window.clearTimeout(pulseActionTimerRef.current);
      pulseActionTimerRef.current = window.setTimeout(() => {
        pulseActionTimerRef.current = null;
        setPulseConfirmed(null);
        setMode('rest');
      }, 950);
    } catch {
      onShowBanner('内容格式暂不支持该转换', 'warn');
    }
  };

  const applyWorkbenchTransform = async (id: string, label: string, fn: (t: string) => string) => {
    try {
      const next = fn(draftText);
      setDraftText(next);
      await onCopyText(next, `已${label}并写入剪贴板`);
      flashConfirmed(`tf-${id}`);
    } catch {
      onShowBanner('转换失败：请检查文本格式', 'warn');
    }
  };

  const handleAiButton = async (action: AiAction) => {
    if (!draftText.trim() || aiLoading) return;
    setAiLoading(action);
    try {
      const res = await onRunAi(action, draftText);
      if (res.ok && res.result) {
        setDraftText(res.result);
        await onCopyText(res.result, 'AI 处理完成并已复制');
        flashConfirmed(`ai-${action}`);
      } else if (res.needsConfig) {
        setSettingsOpen(true);
        setComposerOpen(false);
        onShowBanner('请先配置 AI 接口或本地 Ollama 地址', 'info');
      } else {
        onShowBanner(res.error || 'AI 处理失败', 'warn');
      }
    } finally {
      setAiLoading(null);
    }
  };

  const isDesktopHost = typeof window !== 'undefined' && window.location.search.includes('desktop=1');
  const surfaceClass = `${isDesktopHost ? 'fc-desktop-crisp ' : ''}${
    isDopamine
      ? 'fc-glass-dopamine fc-sheen-shell text-[#1E2430]'
      : 'fc-glass-sakura fc-sheen-shell text-[#31222A]'
  }`;
  const mutedText = isDopamine ? 'text-[#64748B]' : 'text-[#846B78]';
  const subtleBorder = isDopamine ? 'border-slate-200/80' : 'border-[#F4A8C4]/30';
  const subtleCard = isDopamine ? 'bg-slate-50/85' : 'bg-[#FFEEF5]/72';
  const crispCard = 'bg-white/92';
  const accentBtn = isDopamine
    ? 'bg-[#0EA5E9] hover:bg-sky-600 text-white'
    : 'bg-[#EB6A95] hover:bg-[#DA5482] text-white';
  const accentTint = isDopamine
    ? 'bg-sky-50/90 hover:bg-sky-100 border-sky-200 text-sky-600'
    : 'bg-[#EB6A95]/12 hover:bg-[#EB6A95]/20 border-[#EB6A95]/30 text-[#B83B68]';
  const accentDot = isDopamine ? 'bg-[#0EA5E9]' : 'bg-[#EB6A95]';
  const accentFocus = isDopamine ? 'focus:border-[#0EA5E9]' : 'focus:border-[#EB6A95]';
  const hoverSurface = isDopamine ? 'hover:bg-sky-50/75' : 'hover:bg-[#FFEEF5]/80';
  const hoverIconBtn = isDopamine
    ? 'hover:bg-sky-50 hover:text-[#1E2430]'
    : 'hover:bg-[#EB6A95]/10 hover:text-[#31222A]';

  const isEdgePeekCollapsed =
    mode === 'rest' && settings.edgePeek && !restHovered && !isDragging && !statusBanner;

  const desktopDims = useMemo(() => {
    if (mode === 'expanded') return { width: 740, height: 500, radius: 24 };
    if (mode === 'pulse') {
      return pulseQrOpen ? { width: 424, height: 236, radius: 28 } : { width: 424, height: 68, radius: 34 };
    }
    return isEdgePeekCollapsed ? { width: 144, height: 14, radius: 7 } : { width: 264, height: 42, radius: 21 };
  }, [mode, pulseQrOpen, isEdgePeekCollapsed]);

  useEffect(() => {
    if (!isDesktopHost) return;
    window.floatClip?.notifyLayoutSize?.(desktopDims);
  }, [isDesktopHost, desktopDims]);

  const dimensions =
    mode === 'expanded'
      ? { width: 740, height: 500, borderRadius: 24 }
      : mode === 'pulse'
        ? pulseQrOpen
          ? { width: 424, height: 236, borderRadius: 28 }
          : { width: 424, height: 68, borderRadius: 34 }
        : isEdgePeekCollapsed
          ? { width: 140, height: 12, borderRadius: 999 }
          : { width: restHovered ? 268 : 226, height: 38, borderRadius: 999 };

  const pulseQrValue = activePulseItem
    ? pulseQrCleaned
      ? stripUrlTracking(activePulseItem.content)
      : activePulseItem.content
    : '';
  const pulseHasQuery = Boolean(activePulseItem?.content.includes('?'));

  const inspectorQrValue = selectedItem?.type === 'url'
    ? inspectorQrCleaned
      ? stripUrlTracking(draftText)
      : draftText
    : '';
  const inspectorHasQuery = Boolean(selectedItem?.type === 'url' && draftText.includes('?'));

  const showQuickSectionHeader = (category === 'all' || category === 'pinned') && pinnedQuickItems.length > 0 && !search.trim();
  const qrInk = isDopamine ? '#1E2430' : '#31222A';

  return (
    <div
      className={
        isDesktopHost
          ? 'w-screen h-screen flex items-center justify-center'
          : 'w-full flex flex-col items-center pt-2.5 pointer-events-none'
      }
    >
      <motion.div
        layout
        initial={false}
        animate={isDesktopHost ? { width: '100%', height: '100%', borderRadius: desktopDims.radius } : dimensions}
        transition={ISLAND_SPRING}
        onPointerMove={handleShellPointerMove}
        onMouseEnter={handleContainerEnter}
        onMouseLeave={handleContainerLeave}
        className={`relative overflow-hidden pointer-events-auto ${surfaceClass}`}
      >
        <AnimatePresence mode="wait" initial={false}>
          {/* ==================== 1. REST CAPSULE ==================== */}
          {mode === 'rest' && (
            <motion.div
              key="rest"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.14 }}
              onMouseEnter={() => setRestHovered(true)}
              onMouseLeave={() => setRestHovered(false)}
              className="relative z-10 w-full h-full flex items-center justify-center"
            >
              {isEdgePeekCollapsed ? (
                <div
                  onPointerDown={startWindowDrag}
                  onClick={() => {
                    if (!didDragRef.current) setMode('expanded');
                  }}
                  onDoubleClick={handleDragAreaDoubleClick}
                  title="悬停唤醒灵动匣 · 点击展开 · 按住拖动"
                  className="w-full h-full flex items-center justify-center cursor-pointer"
                >
                  <span className={`w-10 h-1 rounded-full opacity-80 ${accentDot}`} />
                </div>
              ) : (
                <div
                  onPointerDown={startWindowDrag}
                  onClick={() => {
                    if (!didDragRef.current) setMode('expanded');
                  }}
                  onDoubleClick={handleDragAreaDoubleClick}
                  title="点击展开工作台 (Alt+Space) · 按住拖动位置"
                  className={`w-full h-full px-2.5 flex items-center justify-between gap-2 ${
                    isDragging ? 'cursor-grabbing' : 'cursor-pointer'
                  }`}
                >
                  {/* Drag grip + double-click snap top-center */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      window.floatClip?.snapTopCenter();
                    }}
                    title="按住拖动位置 · 双击归位顶部居中"
                    className="flex items-center gap-1.5 cursor-grab active:cursor-grabbing shrink-0 py-1 pr-0.5"
                  >
                    <span className="relative flex h-2 w-2">
                      <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-50 ${accentDot}`} />
                      <span className={`relative inline-flex rounded-full h-2 w-2 ${accentDot}`} />
                    </span>
                    {latestItem?.type === 'color' && (
                      <span
                        className={`w-3 h-3 rounded-full border ${subtleBorder} shrink-0 shadow-xs`}
                        style={{ backgroundColor: parseColor(latestItem.content)?.previewCss || latestItem.content }}
                      />
                    )}
                  </div>

                  {/* Latest preview */}
                  <div className="flex-1 min-w-0 text-left truncate text-xs font-medium tracking-tight hover:opacity-85 transition-opacity">
                    {statusBanner ? (
                      <span
                        className={
                          statusBanner.tone === 'warn'
                            ? 'text-amber-600'
                            : statusBanner.tone === 'success'
                              ? 'text-emerald-600'
                              : isDopamine
                                ? 'text-sky-600'
                                : 'text-[#B83B68]'
                        }
                      >
                        {statusBanner.text}
                      </span>
                    ) : latestItem ? (
                      <span>{latestItem.preview}</span>
                    ) : (
                      <span className={mutedText}>灵动匣待命中</span>
                    )}
                  </div>

                  {/* Quick triggers */}
                  <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    {restHovered && (
                      <span
                        className={`font-mono-code text-[10px] px-1.5 py-0.5 rounded-md border ${subtleBorder} ${subtleCard} ${mutedText}`}
                      >
                        Alt+Space
                      </span>
                    )}
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.92 }}
                      transition={MICRO_SPRING}
                      onClick={onStartOcr}
                      title="屏幕 OCR 截字 (Alt+Shift+S)"
                      className={`p-1.5 rounded-full transition-colors ${
                        isDopamine ? 'text-[#0EA5E9] hover:bg-sky-100/70' : 'text-[#EB6A95] hover:bg-[#EB6A95]/12'
                      }`}
                    >
                      <ScanText className="w-3.5 h-3.5" />
                    </motion.button>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.92 }}
                      transition={MICRO_SPRING}
                      onClick={() => setMode('expanded')}
                      title="展开工作台"
                      className={`p-1.5 rounded-full ${mutedText} ${hoverIconBtn} transition-colors`}
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </motion.button>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* ==================== 2. LIVE CAPTURE PULSE ==================== */}
          {mode === 'pulse' && activePulseItem && (
            <motion.div
              key="pulse"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              onMouseEnter={() => setPulseHovered(true)}
              onMouseLeave={() => setPulseHovered(false)}
              className="relative z-10 w-full h-full px-3.5 py-2.5 flex flex-col justify-between"
            >
              {/* Top Pulse Row */}
              <div
                onPointerDown={startWindowDrag}
                onDoubleClick={handleDragAreaDoubleClick}
                className="flex items-center justify-between gap-3 min-h-[46px] cursor-grab active:cursor-grabbing"
              >
                {/* Left visual badge / swatch / thumb */}
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {activePulseItem.type === 'image' && activePulseItem.thumbDataUrl ? (
                    <img
                      src={activePulseItem.thumbDataUrl}
                      alt="Clip thumb"
                      className={`w-10 h-10 rounded-xl object-cover border ${subtleBorder} shrink-0`}
                    />
                  ) : pulseColorInfo ? (
                    <div
                      className={`w-10 h-10 rounded-xl border ${subtleBorder} shadow-inner shrink-0`}
                      style={{ backgroundColor: pulseColorInfo.previewCss }}
                    />
                  ) : (
                    <div
                      className={`w-9 h-9 rounded-2xl border flex items-center justify-center shrink-0 ${typeMeta[activePulseItem.type].colorClass}`}
                    >
                      {React.createElement(typeMeta[activePulseItem.type].Icon, { className: 'w-4 h-4' })}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span
                        className={`text-[11px] font-semibold px-1.5 py-0.2 rounded-md border ${typeMeta[activePulseItem.type].colorClass}`}
                      >
                        {activePulseItem.source === 'ocr' ? 'OCR 识别' : typeMeta[activePulseItem.type].label}
                      </span>
                      <span className={`text-[11px] ${mutedText}`}>
                        {activePulseItem.charCount > 0 ? `${activePulseItem.charCount} 字符` : activePulseItem.preview}
                      </span>
                    </div>
                    <p
                      className={`text-xs truncate ${
                        activePulseItem.type === 'json' || activePulseItem.type === 'code' || activePulseItem.type === 'url'
                          ? 'font-mono-code'
                          : ''
                      }`}
                    >
                      {activePulseItem.preview}
                    </p>
                  </div>
                </div>

                {/* Right contextual action pills */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {pulseConfirmed ? (
                    <motion.div
                      initial={{ scale: 0.85, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 text-xs font-medium"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{pulseConfirmed}</span>
                    </motion.div>
                  ) : (
                    <>
                      {activePulseItem.type === 'url' && (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          transition={MICRO_SPRING}
                          onClick={() => setPulseQrOpen((v) => !v)}
                          title="手机扫码打开链接"
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-xs font-medium transition-colors ${
                            pulseQrOpen ? accentBtn : accentTint
                          }`}
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>{pulseQrOpen ? '收起' : '扫码'}</span>
                        </motion.button>
                      )}
                      {pulseActions.slice(0, activePulseItem.type === 'url' ? 1 : 2).map((act) => (
                        <motion.button
                          key={act.id}
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          transition={MICRO_SPRING}
                          onClick={() => triggerPulseAction(act.shortLabel || act.label, act.apply)}
                          className={`px-2.5 py-1.5 rounded-full border text-xs font-medium transition-colors ${accentTint}`}
                        >
                          {act.shortLabel || act.label}
                        </motion.button>
                      ))}
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.92 }}
                        transition={MICRO_SPRING}
                        onClick={() => {
                          setSelectedId(activePulseItem.id);
                          setMode('expanded');
                        }}
                        title="打开完整工作台"
                        className={`p-1.5 rounded-full ${mutedText} ${hoverIconBtn} transition-colors`}
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                      </motion.button>
                    </>
                  )}
                </div>
              </div>

              {/* Expanded Instant QR Handoff Drawer inside Pulse */}
              {pulseQrOpen && activePulseItem.type === 'url' && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`mt-2 pt-2.5 border-t ${subtleBorder} flex items-center gap-3.5 flex-1`}
                >
                  <QrCodeSvg value={pulseQrValue} size={132} fgColor={qrInk} />
                  <div className="min-w-0 flex-1 flex flex-col justify-between h-[132px] py-0.5">
                    <div>
                      <div className="text-xs font-semibold flex items-center gap-1.5">
                        <QrCode className={`w-3.5 h-3.5 ${isDopamine ? 'text-[#0EA5E9]' : 'text-[#EB6A95]'}`} />
                        <span>手机扫码即时接力</span>
                      </div>
                      <p className={`mt-1 text-[11px] font-mono-code line-clamp-3 break-all ${mutedText}`}>
                        {pulseQrValue}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {pulseHasQuery && (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          transition={MICRO_SPRING}
                          onClick={() => setPulseQrCleaned((v) => !v)}
                          className={`px-2.5 py-1 rounded-xl border text-[11px] font-medium transition-colors ${
                            pulseQrCleaned
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                              : accentTint
                          }`}
                        >
                          {pulseQrCleaned ? '已去追踪参数 ✓' : '去追踪后扫码'}
                        </motion.button>
                      )}
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        transition={MICRO_SPRING}
                        onClick={() => onCopyText(pulseQrValue, '已复制二维码链接')}
                        className={`px-2.5 py-1 rounded-xl border text-[11px] font-medium ${subtleBorder} ${crispCard} ${hoverSurface} transition-colors`}
                      >
                        复制链接
                      </motion.button>
                    </div>
                  </div>
                </motion.div>
              )}
            </motion.div>
          )}

          {/* ==================== 3. EXPANDED WORKBENCH ==================== */}
          {mode === 'expanded' && (
            <motion.div
              key="expanded"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="relative z-10 w-full h-full flex flex-col"
            >
              {/* Top Command & Search Bar */}
              <div
                onPointerDown={startWindowDrag}
                onDoubleClick={handleDragAreaDoubleClick}
                className={`h-13 px-3.5 flex items-center gap-2.5 border-b ${subtleBorder} cursor-grab active:cursor-grabbing`}
              >
                <div
                  title="拖动工作台 · 双击顶部居中"
                  className={`p-1 rounded-lg ${mutedText} ${
                    isDopamine ? 'hover:text-[#0EA5E9]' : 'hover:text-[#EB6A95]'
                  } transition-colors`}
                >
                  <GripVertical className="w-4 h-4" />
                </div>

                <div className="flex-1 flex items-center gap-2">
                  <Search className={`w-4 h-4 shrink-0 ${mutedText}`} />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="搜索剪贴板历史、置顶片段、链接或色值…"
                    className={`w-full bg-transparent text-sm outline-none ${
                      isDopamine ? 'text-[#1E2430] placeholder:text-[#64748B]/70' : 'text-[#31222A] placeholder:text-[#846B78]/70'
                    }`}
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className={`p-1 rounded-md ${mutedText} ${isDopamine ? 'hover:text-[#0EA5E9]' : 'hover:text-[#EB6A95]'}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    transition={MICRO_SPRING}
                    onClick={onStartOcr}
                    title="屏幕 OCR 截字 (Alt+Shift+S)"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-colors ${accentTint}`}
                  >
                    <ScanText className="w-3.5 h-3.5" />
                    <span>OCR 截字</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.93 }}
                    transition={MICRO_SPRING}
                    onClick={() => onUpdateSettings({ theme: isDopamine ? 'sakura' : 'dopamine' })}
                    title={isDopamine ? '切换到粉白樱透' : '切换到多巴胺晴白'}
                    className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-xl border ${subtleBorder} ${crispCard} text-[11px] font-medium ${hoverSurface} transition-colors`}
                  >
                    {isDopamine ? (
                      <>
                        <Sun className="w-3.5 h-3.5 text-amber-500" />
                        <span>晴白</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5 text-[#EB6A95]" />
                        <span>樱透</span>
                      </>
                    )}
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.93 }}
                    transition={MICRO_SPRING}
                    onClick={() => {
                      setComposerOpen(false);
                      setSettingsOpen((v) => !v);
                    }}
                    title="偏好与 AI 接口设置"
                    className={`p-1.5 rounded-xl transition-colors ${
                      settingsOpen
                        ? isDopamine
                          ? 'bg-sky-100 text-sky-600'
                          : 'bg-[#EB6A95]/18 text-[#B83B68]'
                        : `${mutedText} ${hoverIconBtn}`
                    }`}
                  >
                    <Settings className="w-4 h-4" />
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.93 }}
                    transition={MICRO_SPRING}
                    onClick={() => {
                      setSettingsOpen(false);
                      setComposerOpen(false);
                      setMode('rest');
                    }}
                    title="收起为灵动胶囊 (Esc)"
                    className={`p-1.5 rounded-xl ${mutedText} ${hoverIconBtn} transition-colors`}
                  >
                    <Minimize2 className="w-4 h-4" />
                  </motion.button>
                </div>
              </div>

              {/* Category Tabs */}
              <div className={`px-3.5 py-2 flex items-center justify-between border-b ${subtleBorder}`}>
                <div className="flex items-center gap-1">
                  {CATEGORIES.map((cat) => {
                    const active = category === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategory(cat.id)}
                        className={`relative px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                          active
                            ? isDopamine
                              ? 'text-sky-600 font-semibold'
                              : 'text-[#B83B68] font-semibold'
                            : `${mutedText} hover:opacity-90`
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="active-cat-pill"
                            transition={ISLAND_SPRING}
                            className={`absolute inset-0 rounded-lg border ${
                              isDopamine
                                ? 'bg-sky-100/80 border-sky-200'
                                : 'bg-[#EB6A95]/14 border-[#EB6A95]/30'
                            }`}
                          />
                        )}
                        <span className="relative z-10">{cat.label}</span>
                      </button>
                    );
                  })}
                </div>

                {statusBanner ? (
                  <span
                    className={`text-xs font-medium ${
                      statusBanner.tone === 'warn'
                        ? 'text-amber-600'
                        : statusBanner.tone === 'success'
                          ? 'text-emerald-600'
                          : isDopamine
                            ? 'text-sky-600'
                            : 'text-[#B83B68]'
                    }`}
                  >
                    {statusBanner.text}
                  </span>
                ) : (
                  <span className={`text-[11px] ${mutedText}`}>{filteredItems.length} 条记录</span>
                )}
              </div>

              {/* Dual-Pane Body */}
              <div className="flex-1 min-h-0 flex">
                {/* Left History List */}
                <div className={`w-[288px] shrink-0 border-r ${subtleBorder} flex flex-col min-h-0`}>
                  {/* Quick-Add Snippet Header */}
                  <div className={`px-2.5 py-2 border-b ${subtleBorder} flex items-center justify-between gap-2`}>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.97 }}
                      transition={MICRO_SPRING}
                      onClick={() => {
                        setSettingsOpen(false);
                        setComposerOpen((v) => !v);
                      }}
                      className={`w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                        composerOpen ? accentBtn : accentTint
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{composerOpen ? '正在新建片段…' : '新建常用片段'}</span>
                    </motion.button>
                  </div>

                  <div className="flex-1 overflow-y-auto fc-scroll p-2 space-y-1">
                    {showQuickSectionHeader && (
                      <div className={`px-2 pt-0.5 pb-1 flex items-center justify-between text-[10px] font-medium ${mutedText}`}>
                        <span>置顶速选 · Alt+1~5</span>
                        <span className="font-mono-code opacity-80">{pinnedQuickItems.length}/5</span>
                      </div>
                    )}

                    {filteredItems.length === 0 ? (
                      <div className={`h-full flex flex-col items-center justify-center text-center px-4 py-8 ${mutedText}`}>
                        <FileText className="w-7 h-7 mb-2 opacity-40" />
                        <p className="text-xs font-medium">没有匹配的记录</p>
                        <p className="text-[11px] opacity-75 mt-1">复制内容、点击上方新建片段或按 Alt+Shift+S 截字</p>
                      </div>
                    ) : (
                      filteredItems.map((item) => {
                        const active = selectedItem?.id === item.id && !settingsOpen && !composerOpen;
                        const meta = typeMeta[item.type];
                        const itemColor = item.type === 'color' ? parseColor(item.content) : null;
                        const quickSlot = pinnedIndexMap.get(item.id);

                        return (
                          <div
                            key={item.id}
                            onClick={() => {
                              setSettingsOpen(false);
                              setComposerOpen(false);
                              setSelectedId(item.id);
                            }}
                            onDoubleClick={() => {
                              if (settings.autoPaste) onPasteItem(item);
                              else onCopyItem(item, '已复制到剪贴板');
                            }}
                            className={`group relative px-2.5 py-2 rounded-xl cursor-pointer transition-colors ${
                              active
                                ? isDopamine
                                  ? 'bg-sky-50/95 border border-sky-300/80 shadow-xs'
                                  : 'bg-[#EB6A95]/14 border border-[#EB6A95]/38 shadow-xs'
                                : `border border-transparent ${hoverSurface}`
                            }`}
                          >
                            <div className="flex items-start gap-2">
                              {item.type === 'image' && item.thumbDataUrl ? (
                                <img
                                  src={item.thumbDataUrl}
                                  alt="Thumb"
                                  className={`w-7 h-7 rounded-lg object-cover border ${subtleBorder} shrink-0 mt-0.5`}
                                />
                              ) : itemColor ? (
                                <div
                                  className={`w-6 h-6 rounded-lg border ${subtleBorder} shrink-0 mt-0.5 shadow-xs`}
                                  style={{ backgroundColor: itemColor.previewCss }}
                                />
                              ) : (
                                <div
                                  className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${meta.colorClass}`}
                                >
                                  <meta.Icon className="w-3.5 h-3.5" />
                                </div>
                              )}

                              <div className="min-w-0 flex-1">
                                {item.title && (
                                  <div
                                    className={`text-[11px] font-semibold truncate mb-0.5 ${
                                      isDopamine ? 'text-sky-600' : 'text-[#B83B68]'
                                    }`}
                                  >
                                    {item.title}
                                  </div>
                                )}
                                <p
                                  className={`text-xs leading-snug line-clamp-2 break-all ${
                                    item.type === 'json' || item.type === 'code' || item.type === 'url'
                                      ? 'font-mono-code text-[11px]'
                                      : ''
                                  }`}
                                >
                                  {item.title ? item.content : item.preview}
                                </p>
                                <div className={`mt-1 flex items-center gap-1.5 text-[10px] ${mutedText}`}>
                                  <span>{item.source === 'manual' ? '片段' : meta.label}</span>
                                  <span>·</span>
                                  <span>{formatRelativeTime(item.createdAt)}</span>
                                  {item.pinned && (
                                    <Pin
                                      className={`w-2.5 h-2.5 ${
                                        isDopamine ? 'text-amber-500 fill-amber-500' : 'text-[#EB6A95] fill-[#EB6A95]'
                                      }`}
                                    />
                                  )}
                                  {quickSlot && (
                                    <span
                                      className={`ml-auto font-mono-code text-[9px] px-1 py-0.2 rounded border ${subtleBorder} ${crispCard} ${
                                        isDopamine ? 'text-sky-600' : 'text-[#B83B68]'
                                      }`}
                                    >
                                      {quickSlot}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Hover actions */}
                              <div
                                className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition-opacity"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => onTogglePin(item.id)}
                                  title={item.pinned ? '取消置顶' : '置顶记录'}
                                  className={`p-1 rounded-md ${
                                    item.pinned ? (isDopamine ? 'text-amber-500' : 'text-[#EB6A95]') : mutedText
                                  } hover:bg-amber-100/70`}
                                >
                                  {item.pinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteItem(item.id)}
                                  title="删除"
                                  className={`p-1 rounded-md ${mutedText} hover:text-rose-600 hover:bg-rose-100/80`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Right Inspector OR Composer OR Settings Drawer */}
                <div className="flex-1 min-w-0 flex flex-col">
                  {settingsOpen ? (
                    <div className="flex-1 overflow-y-auto fc-scroll p-4 space-y-3.5">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-semibold">灵动匣设置</h3>
                          <p className={`text-xs ${mutedText}`}>基础剪贴板、OCR 与快捷转换全部本地离线运行</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSettingsOpen(false)}
                          className={`text-xs font-medium hover:underline ${
                            isDopamine ? 'text-[#0EA5E9]' : 'text-[#EB6A95]'
                          }`}
                        >
                          返回预览
                        </button>
                      </div>

                      <div className={`p-3 rounded-2xl border ${subtleBorder} ${subtleCard} space-y-3`}>
                        <label className="flex items-center justify-between cursor-pointer gap-3">
                          <div>
                            <div className="text-xs font-medium">回车自动粘贴回原窗口</div>
                            <div className={`text-[11px] ${mutedText}`}>选中记录按 Enter 时，自动隐藏面板并模拟 Ctrl+V</div>
                          </div>
                          <input
                            type="checkbox"
                            checked={settings.autoPaste}
                            onChange={(e) => onUpdateSettings({ autoPaste: e.target.checked })}
                            className={`w-4 h-4 shrink-0 ${isDopamine ? 'accent-[#0EA5E9]' : 'accent-[#EB6A95]'}`}
                          />
                        </label>

                        <div className={`border-t ${subtleBorder} pt-2.5`}>
                          <label className="flex items-center justify-between cursor-pointer gap-3">
                            <div>
                              <div className="text-xs font-medium">闲置时顶部轻隐（悬停唤醒）</div>
                              <div className={`text-[11px] ${mutedText}`}>静止胶囊收敛为轻盈微条，鼠标靠近自动展开</div>
                            </div>
                            <input
                              type="checkbox"
                              checked={settings.edgePeek}
                              onChange={(e) => onUpdateSettings({ edgePeek: e.target.checked })}
                              className={`w-4 h-4 shrink-0 ${isDopamine ? 'accent-[#0EA5E9]' : 'accent-[#EB6A95]'}`}
                            />
                          </label>
                        </div>
                      </div>

                      <div className={`p-3 rounded-2xl border ${subtleBorder} ${subtleCard} space-y-2.5`}>
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-xs font-medium">可选 AI 能力接口（OpenAI 兼容格式）</div>
                          <div className="flex items-center gap-1">
                            {AI_PRESETS.map((p) => (
                              <button
                                key={p.label}
                                type="button"
                                onClick={() => {
                                  setDraftBaseUrl(p.baseUrl);
                                  setDraftModel(p.model);
                                  onUpdateSettings({ aiBaseUrl: p.baseUrl, aiModel: p.model });
                                }}
                                className={`px-2 py-0.5 rounded-md text-[10px] font-medium border ${accentTint}`}
                              >
                                {p.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <input
                            type="text"
                            value={draftBaseUrl}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftBaseUrl(val);
                              scheduleSettingsUpdate({ aiBaseUrl: val });
                            }}
                            placeholder="Base URL，例如 https://api.deepseek.com/v1"
                            className={`w-full px-2.5 py-1.5 rounded-xl border ${subtleBorder} ${crispCard} text-xs outline-none ${accentFocus}`}
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <div className="flex items-center gap-1">
                              <input
                                type="password"
                                value={draftApiKey}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDraftApiKey(val);
                                  if (val.trim()) {
                                    scheduleSettingsUpdate({ aiApiKey: val });
                                  }
                                }}
                                placeholder={
                                  settings.hasAiApiKey ? '已加密保存（输入新 Key 可覆盖）' : 'API Key（本地 Ollama 可留空）'
                                }
                                className={`w-full px-2.5 py-1.5 rounded-xl border ${subtleBorder} ${crispCard} text-xs outline-none ${accentFocus}`}
                              />
                              {settings.hasAiApiKey && (
                                <button
                                  type="button"
                                  title="清除已保存的 API Key"
                                  onClick={() => {
                                    setDraftApiKey('');
                                    onUpdateSettings({ clearAiApiKey: true });
                                    onShowBanner('已清除保存的 API Key', 'info');
                                  }}
                                  className="px-2 py-1.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-600 text-[10px] font-medium shrink-0 hover:bg-rose-100"
                                >
                                  清除 Key
                                </button>
                              )}
                            </div>
                            <input
                              type="text"
                              value={draftModel}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraftModel(val);
                                scheduleSettingsUpdate({ aiModel: val });
                              }}
                              placeholder="模型名称，如 deepseek-chat"
                              className={`px-2.5 py-1.5 rounded-xl border ${subtleBorder} ${crispCard} text-xs outline-none ${accentFocus}`}
                            />
                          </div>
                          {settings.hasAiApiKey && (
                            <div className="flex items-center gap-1 text-[10px] text-emerald-600">
                              <KeyRound className="w-3 h-3" />
                              <span>API Key 已通过系统安全存储加密保存</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <div className={`text-[11px] ${mutedText}`}>
                          快捷键：<span className="font-mono-code">Alt+Space</span> 展开 ·{' '}
                          <span className="font-mono-code">Alt+Shift+S</span> OCR 截字
                        </div>
                        <button
                          type="button"
                          onClick={onClearUnpinned}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-600 text-xs font-medium hover:bg-rose-100"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> 清空未置顶记录
                        </button>
                      </div>
                    </div>
                  ) : composerOpen ? (
                    <div className="flex-1 flex flex-col p-4 gap-3 min-h-0">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-semibold flex items-center gap-1.5">
                            <Plus className={`w-4 h-4 ${isDopamine ? 'text-[#0EA5E9]' : 'text-[#EB6A95]'}`} />
                            <span>新建常用片段</span>
                          </h3>
                          <p className={`text-[11px] ${mutedText}`}>保存后自动置顶，支持 Alt+1~5 极速调用，不会覆盖当前剪贴板</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setComposerOpen(false)}
                          className={`text-xs ${mutedText} hover:opacity-80`}
                        >
                          取消 (Esc)
                        </button>
                      </div>

                      <input
                        ref={composerTitleRef}
                        type="text"
                        value={snippetTitle}
                        onChange={(e) => setSnippetTitle(e.target.value)}
                        placeholder="可选标题 / 备注，例如：常用会议链接、收件地址…"
                        className={`w-full px-3 py-2 rounded-xl border ${subtleBorder} ${crispCard} text-xs outline-none ${accentFocus}`}
                      />

                      <textarea
                        value={snippetContent}
                        onChange={(e) => setSnippetContent(e.target.value)}
                        placeholder="输入需要常驻置顶的文本、代码片段、链接或色值…"
                        spellCheck={false}
                        className={`flex-1 w-full resize-none rounded-2xl border ${subtleBorder} ${crispCard} p-3 outline-none ${accentFocus} fc-scroll text-[13px] leading-relaxed`}
                      />

                      <div className="flex items-center justify-between pt-1">
                        <span className={`text-[11px] ${mutedText}`}>
                          <span className="font-mono-code">Ctrl+Enter</span> 保存并置顶 ·{' '}
                          <span className="font-mono-code">Esc</span> 取消
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setComposerOpen(false)}
                            className={`px-3 py-1.5 rounded-xl border ${subtleBorder} ${crispCard} text-xs font-medium ${mutedText}`}
                          >
                            取消
                          </button>
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.96 }}
                            transition={MICRO_SPRING}
                            onClick={handleSaveSnippet}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold shadow-sm transition-colors ${accentBtn}`}
                          >
                            <Pin className="w-3.5 h-3.5" />
                            <span>保存并置顶</span>
                          </motion.button>
                        </div>
                      </div>
                    </div>
                  ) : selectedItem ? (
                    <>
                      {/* Inspector Header */}
                      <div className={`px-4 py-2.5 flex items-center justify-between border-b ${subtleBorder}`}>
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${typeMeta[selectedItem.type].colorClass}`}
                          >
                            {typeMeta[selectedItem.type].label}
                          </span>
                          {selectedItem.source === 'ocr' && (
                            <span className={`text-[11px] px-2 py-0.5 rounded-md border ${accentTint}`}>
                              OCR 截字
                            </span>
                          )}
                          {selectedItem.source === 'manual' && (
                            <span className={`text-[11px] px-2 py-0.5 rounded-md border ${accentTint}`}>
                              常用片段
                            </span>
                          )}
                          <span className={`text-[11px] truncate ${mutedText}`}>
                            {selectedItem.type === 'image'
                              ? `${selectedItem.dimensions?.width || 0}×${selectedItem.dimensions?.height || 0}`
                              : `${draftText.length} 字符`}
                          </span>
                        </div>
                        <span className={`text-[11px] shrink-0 ${mutedText}`}>
                          {formatRelativeTime(selectedItem.createdAt)}
                        </span>
                      </div>

                      {/* Inspector Main Content */}
                      <div className="flex-1 min-h-0 p-4 flex flex-col gap-3 overflow-y-auto fc-scroll">
                        {selectedItem.type === 'image' && (selectedItem.imageDataUrl || selectedItem.thumbDataUrl) ? (
                          <div
                            className={`flex-1 rounded-2xl border ${subtleBorder} ${subtleCard} p-3 flex items-center justify-center overflow-hidden`}
                          >
                            <img
                              src={selectedItem.imageDataUrl || selectedItem.thumbDataUrl}
                              alt="Clipboard preview"
                              className="max-h-full max-w-full rounded-xl object-contain shadow-md"
                            />
                          </div>
                        ) : colorInfo ? (
                          <div className="space-y-3">
                            <div
                              className={`h-22 rounded-2xl border ${subtleBorder} shadow-inner flex items-end p-3`}
                              style={{ backgroundColor: colorInfo.previewCss }}
                            >
                              <span className="px-2.5 py-1 rounded-lg bg-white/90 text-[#1E2430] font-mono-code text-xs font-semibold shadow-sm backdrop-blur-md">
                                {colorInfo.hex}
                              </span>
                            </div>
                            {/* Full-width stacked rows so RGB & HSL never truncate */}
                            <div className="grid grid-cols-1 gap-2">
                              {[
                                { label: 'HEX', val: colorInfo.hex },
                                { label: 'RGB', val: colorInfo.rgb },
                                { label: 'HSL', val: colorInfo.hsl },
                              ].map((c) => {
                                const isConfirmed = confirmedActionKey === `color-${c.label}`;
                                return (
                                  <motion.button
                                    key={c.label}
                                    type="button"
                                    whileTap={{ scale: 0.985 }}
                                    transition={MICRO_SPRING}
                                    onClick={() => {
                                      onCopyText(c.val, `已复制 ${c.label}`);
                                      flashConfirmed(`color-${c.label}`);
                                    }}
                                    className={`w-full px-3 py-2 rounded-xl border ${subtleBorder} ${crispCard} flex items-center justify-between gap-3 text-left ${hoverSurface} transition-colors`}
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <span
                                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${subtleCard} ${mutedText} w-9 text-center shrink-0`}
                                      >
                                        {c.label}
                                      </span>
                                      <span className="font-mono-code text-xs font-medium break-all">{c.val}</span>
                                    </div>
                                    <span
                                      className={`text-[11px] shrink-0 inline-flex items-center gap-1 ${
                                        isConfirmed ? 'text-emerald-600 font-medium' : mutedText
                                      }`}
                                    >
                                      {isConfirmed ? (
                                        <>
                                          <Check className="w-3.5 h-3.5" /> 已复制
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="w-3 h-3" /> 复制
                                        </>
                                      )}
                                    </span>
                                  </motion.button>
                                );
                              })}
                            </div>
                          </div>
                        ) : (
                          <>
                            <textarea
                              value={draftText}
                              onChange={(e) => setDraftText(e.target.value)}
                              spellCheck={false}
                              className={`flex-1 min-h-[118px] w-full resize-none rounded-2xl border ${subtleBorder} ${crispCard} p-3 outline-none ${accentFocus} fc-scroll text-[13px] leading-relaxed ${
                                selectedItem.type === 'json' ||
                                selectedItem.type === 'code' ||
                                selectedItem.type === 'url'
                                  ? 'font-mono-code text-xs'
                                  : ''
                              }`}
                            />

                            {/* Inline URL-to-QR Handoff inside Expanded Inspector */}
                            {selectedItem.type === 'url' && (
                              <div className={`p-2.5 rounded-2xl border ${subtleBorder} ${subtleCard} space-y-2`}>
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 text-xs font-medium">
                                    <QrCode className={`w-3.5 h-3.5 ${isDopamine ? 'text-[#0EA5E9]' : 'text-[#EB6A95]'}`} />
                                    <span>手机扫码接力</span>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    {inspectorHasQuery && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setInspectorQrOpen(true);
                                          setInspectorQrCleaned((v) => !v);
                                        }}
                                        className={`px-2 py-0.5 rounded-lg border text-[11px] font-medium transition-colors ${
                                          inspectorQrCleaned
                                            ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                                            : accentTint
                                        }`}
                                      >
                                        {inspectorQrCleaned ? '已去追踪参数 ✓' : '去追踪后扫码'}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setInspectorQrOpen((v) => !v)}
                                      className={`px-2 py-0.5 rounded-lg border ${subtleBorder} ${crispCard} text-[11px] font-medium ${hoverSurface}`}
                                    >
                                      {inspectorQrOpen ? '收起二维码' : '展开二维码'}
                                    </button>
                                  </div>
                                </div>
                                {inspectorQrOpen && (
                                  <div className="flex items-center gap-3 pt-1">
                                    <QrCodeSvg value={inspectorQrValue} size={112} fgColor={qrInk} />
                                    <div className="min-w-0 flex-1 space-y-1.5">
                                      <p className={`text-[11px] font-mono-code line-clamp-3 break-all ${mutedText}`}>
                                        {inspectorQrValue}
                                      </p>
                                      <button
                                        type="button"
                                        onClick={() => onCopyText(inspectorQrValue, '已复制二维码链接')}
                                        className={`px-2.5 py-1 rounded-lg border ${subtleBorder} ${crispCard} text-[11px] font-medium ${hoverSurface}`}
                                      >
                                        复制当前链接
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </>
                        )}

                        {/* Offline Quick Transforms */}
                        {workbenchTransforms.length > 0 && (
                          <div className="space-y-1.5">
                            <div className={`flex items-center gap-1.5 text-[11px] font-medium ${mutedText}`}>
                              <Wand2 className={`w-3 h-3 ${isDopamine ? 'text-[#0EA5E9]' : 'text-[#EB6A95]'}`} />
                              <span>本地即时转换</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {workbenchTransforms.map((t) => {
                                const done = confirmedActionKey === `tf-${t.id}`;
                                return (
                                  <motion.button
                                    key={t.id}
                                    type="button"
                                    whileTap={{ scale: 0.95 }}
                                    transition={MICRO_SPRING}
                                    onClick={() => applyWorkbenchTransform(t.id, t.label, t.apply)}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs transition-colors ${
                                      done
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-600 font-medium'
                                        : `${subtleBorder} ${crispCard} ${hoverSurface}`
                                    }`}
                                  >
                                    {done && <Check className="w-3 h-3" />}
                                    <span>{t.label}</span>
                                  </motion.button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Optional AI Actions */}
                        {selectedItem.type !== 'image' && (
                          <div className="space-y-1.5">
                            <div className={`flex items-center gap-1.5 text-[11px] font-medium ${mutedText}`}>
                              <Sparkles className="w-3 h-3 text-emerald-500" />
                              <span>AI 辅助处理</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {(
                                [
                                  { id: 'translate', label: '中英互译', tone: 'mint' },
                                  { id: 'summarize', label: '精简总结', tone: 'mint' },
                                  { id: 'polish', label: '表达润色', tone: 'violet' },
                                  { id: 'explain', label: '解释代码/概念', tone: 'violet' },
                                ] as { id: AiAction; label: string; tone: 'mint' | 'violet' }[]
                              ).map((ai) => {
                                const done = confirmedActionKey === `ai-${ai.id}`;
                                const pillStyle = done
                                  ? 'border-emerald-300 bg-emerald-100 text-emerald-700 font-medium'
                                  : isDopamine
                                    ? ai.tone === 'violet'
                                      ? 'border-violet-200 bg-violet-50 hover:bg-violet-100 text-violet-700'
                                      : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                                    : 'border-[#28A77A]/28 bg-[#28A77A]/10 hover:bg-[#28A77A]/18 text-[#169C6E]';
                                return (
                                  <motion.button
                                    key={ai.id}
                                    type="button"
                                    whileTap={{ scale: 0.95 }}
                                    transition={MICRO_SPRING}
                                    disabled={aiLoading !== null}
                                    onClick={() => handleAiButton(ai.id)}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs transition-colors disabled:opacity-50 ${pillStyle}`}
                                  >
                                    {done && <Check className="w-3 h-3" />}
                                    <span>{aiLoading === ai.id ? '处理中…' : ai.label}</span>
                                  </motion.button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Footer Action Bar */}
                      <div className={`px-4 py-2.5 border-t ${subtleBorder} flex items-center justify-between`}>
                        <div className={`text-[11px] ${mutedText}`}>
                          <span className="font-mono-code">↑↓</span> 切换 · <span className="font-mono-code">Ctrl+P</span> 置顶 ·{' '}
                          <span className="font-mono-code">Alt+1~5</span> 速选 · <span className="font-mono-code">Esc</span> 收起
                        </div>
                        <div className="flex items-center gap-2">
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.95 }}
                            transition={MICRO_SPRING}
                            onClick={() => {
                              const payload =
                                selectedItem.type === 'image' ? selectedItem : { ...selectedItem, content: draftText };
                              onCopyItem(payload, '已复制到剪贴板');
                              flashConfirmed('footer-copy');
                            }}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                              confirmedActionKey === 'footer-copy'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-600'
                                : `${subtleBorder} ${crispCard} ${hoverSurface}`
                            }`}
                          >
                            {confirmedActionKey === 'footer-copy' ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{confirmedActionKey === 'footer-copy' ? '已复制' : '复制'}</span>
                          </motion.button>
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.95 }}
                            transition={MICRO_SPRING}
                            onClick={() => {
                              const payload =
                                selectedItem.type === 'image' ? selectedItem : { ...selectedItem, content: draftText };
                              if (settings.autoPaste) onPasteItem(payload);
                              else onCopyItem(payload, '已复制到剪贴板');
                            }}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold shadow-sm transition-colors ${accentBtn}`}
                          >
                            <CornerDownLeft className="w-3.5 h-3.5" />
                            <span>{settings.autoPaste ? '回车粘贴' : '回车复制'}</span>
                          </motion.button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className={`flex-1 flex items-center justify-center text-xs ${mutedText}`}>
                      选择左侧一条剪贴板记录以查看或处理
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
};
