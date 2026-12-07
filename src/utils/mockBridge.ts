import type { AppSettings, ClipItem } from '../types';
import { classifyTextClient } from './transforms';

const now = Date.now();

export const INITIAL_DEMO_ITEMS: ClipItem[] = [
  {
    id: 'demo-1',
    type: 'json',
    content: '{"project":"FloatClip","mode":"DynamicIsland","shortcuts":["Alt+Space","Alt+Shift+S"],"offlineOcr":true}',
    preview: '{"project":"FloatClip","mode":"DynamicIsland","shortcuts":["Alt+Space","Alt+Shift+S"],"offlineOcr":true}',
    charCount: 103,
    createdAt: now - 15 * 1000,
    pinned: true,
    hash: 'demo-hash-1',
  },
  {
    id: 'demo-2',
    type: 'url',
    content: 'https://github.com/trending/typescript?utm_source=newsletter&utm_medium=email&spm=1001.2014',
    preview: 'https://github.com/trending/typescript?utm_source=newsletter&utm_medium=email&spm=1001.2014',
    charCount: 88,
    createdAt: now - 4 * 60 * 1000,
    pinned: false,
    hash: 'demo-hash-2',
  },
  {
    id: 'demo-3',
    type: 'color',
    content: '#0EA5E9',
    preview: '#0EA5E9',
    charCount: 7,
    createdAt: now - 14 * 60 * 1000,
    pinned: true,
    hash: 'demo-hash-3',
  },
  {
    id: 'demo-4',
    type: 'code',
    content: `const springConfig = {\n  type: 'spring',\n  stiffness: 420,\n  damping: 32,\n  mass: 0.75,\n};`,
    preview: "const springConfig = { type: 'spring', stiffness: 420, damping: 32, mass: 0.75 };",
    charCount: 92,
    createdAt: now - 36 * 60 * 1000,
    pinned: false,
    hash: 'demo-hash-4',
  },
  {
    id: 'demo-5',
    type: 'text',
    content: '周四产品评审纪要：\n\n1. 灵动胶囊支持顶部居中磁吸与自由拖拽\n\n2. 新增本地 WinRT 离线中文 OCR 截字\n\n3. 回车自动隐藏并粘贴回上一个活动窗口',
    preview: '周四产品评审纪要：1. 灵动胶囊支持顶部居中磁吸与自由拖拽 2. 新增本地 WinRT 离线中文 OCR 截字',
    charCount: 74,
    createdAt: now - 2 * 60 * 60 * 1000,
    pinned: false,
    source: 'ocr',
    hash: 'demo-hash-5',
  },
];

export const INITIAL_DEMO_SETTINGS: AppSettings = {
  theme: 'dopamine',
  autoPaste: true,
  soundCue: false,
  edgePeek: false,
  aiBaseUrl: '',
  aiApiKey: '',
  hasAiApiKey: false,
  aiModel: '',
};

export function buildDemoClip(
  content: string,
  options?: { title?: string; pinned?: boolean; source?: ClipItem['source'] },
): ClipItem {
  const cleanTitle = options?.title?.trim() || undefined;
  return {
    id: `demo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: classifyTextClient(content),
    content,
    preview: cleanTitle || content.replace(/\s+/g, ' ').trim().slice(0, 140),
    charCount: content.length,
    createdAt: Date.now(),
    pinned: Boolean(options?.pinned),
    title: cleanTitle,
    source: options?.source,
    hash: `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  };
}
