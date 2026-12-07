export type ClipType = 'text' | 'json' | 'url' | 'color' | 'code' | 'image';

export type IslandMode = 'rest' | 'pulse' | 'expanded';

export type FilterCategory = 'all' | 'pinned' | 'text' | 'url' | 'code' | 'color' | 'image';

export type AiAction = 'translate' | 'summarize' | 'polish' | 'explain';

export type ThemeMode = 'dopamine' | 'sakura';

export interface ClipItem {
  id: string;
  type: ClipType;
  content: string;
  preview: string;
  charCount: number;
  createdAt: number;
  pinned: boolean;
  hash: string;
  title?: string;
  source?: 'clipboard' | 'ocr' | 'transform' | 'manual';
  imageDataUrl?: string;
  thumbDataUrl?: string;
  dimensions?: { width: number; height: number };
}

export interface AppSettings {
  theme: ThemeMode;
  autoPaste: boolean;
  soundCue: boolean;
  edgePeek: boolean;
  aiBaseUrl: string;
  aiApiKey: string;
  hasAiApiKey?: boolean;
  aiModel: string;
}

export type SettingsPatch = Partial<AppSettings> & {
  clearAiApiKey?: boolean;
};

export interface TransformAction {
  id: string;
  label: string;
  shortLabel?: string;
  apply: (text: string) => string;
}

export interface ColorConversions {
  hex: string;
  rgb: string;
  hsl: string;
  previewCss: string;
}

export interface SnipData {
  dataUrl: string;
  width: number;
  height: number;
}

export interface FloatClipBridge {
  isElectron: boolean;
  getInitialData: () => Promise<{ items: ClipItem[]; settings: AppSettings }>;
  copyItem: (item: ClipItem) => Promise<{ ok: boolean }>;
  copyText: (text: string) => Promise<{ ok: boolean; item?: ClipItem }>;
  createSnippet: (payload: { content: string; title?: string; pinned?: boolean }) => Promise<{ ok: boolean; item?: ClipItem; error?: string }>;
  pasteItem: (item: ClipItem) => Promise<{ ok: boolean }>;
  togglePin: (id: string) => Promise<{ ok: boolean; items: ClipItem[] }>;
  deleteItem: (id: string) => Promise<{ ok: boolean; items: ClipItem[] }>;
  clearUnpinned: () => Promise<{ ok: boolean; items: ClipItem[] }>;
  updateSettings: (patch: SettingsPatch) => Promise<{ ok: boolean; settings: AppSettings }>;
  setInteractive: (interactive: boolean) => void;
  focusWindow: () => void;
  dragStart: () => void;
  dragMove: () => void;
  dragEnd: () => void;
  snapTopCenter: () => void;
  notifyLayoutSize?: (dims: { width: number; height: number; radius?: number }) => void;
  startOcrSnip: () => Promise<{ ok: boolean }>;
  getSnipData: () => Promise<SnipData | null>;
  captureOcrRect: (rect: { x: number; y: number; w: number; h: number; viewportW?: number; viewportH?: number }) => Promise<{ ok: boolean; item?: ClipItem; error?: string }>;
  cancelOcrSnip: () => Promise<{ ok: boolean }>;
  runAiProcess: (payload: { action: AiAction; text: string }) => Promise<{ ok: boolean; result?: string; needsConfig?: boolean; error?: string }>;
  onNewClip: (cb: (item: ClipItem) => void) => () => void;
  onToggleExpanded: (cb: (force?: boolean) => void) => () => void;
  onBlurred: (cb: () => void) => () => void;
  onForceRest: (cb: () => void) => () => void;
  onOcrCompleted: (cb: (payload: { ok: boolean; item?: ClipItem; error?: string }) => void) => () => void;
}

declare global {
  interface Window {
    floatClip?: FloatClipBridge;
  }
}
