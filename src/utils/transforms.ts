import type { ClipItem, ClipType, ColorConversions, TransformAction } from '../types';

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'spm',
  'spm_id_from',
  'fbclid',
  'gclid',
  'yclid',
  'mc_cid',
  'mc_eid',
  'vd_source',
  'from_spmid',
  'share_source',
  'share_medium',
  'igsh',
  'si',
]);

export function classifyTextClient(text: string): ClipType {
  const trimmed = text.trim();
  if (!trimmed) return 'text';
  if (parseColor(trimmed)) return 'color';
  if (/^https?:\/\/[^\s]+$/i.test(trimmed)) return 'url';
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed !== null && typeof parsed === 'object') return 'json';
    } catch {
      // ignore
    }
  }
  const lines = trimmed.split(/\r?\n/);
  if (
    lines.length >= 2 &&
    (/^\s*(import|export|const|let|var|function|class|def|async|return|SELECT|INSERT)\b/m.test(trimmed) ||
      /=>|\{\s*$|;\s*$/m.test(trimmed))
  ) {
    return 'code';
  }
  return 'text';
}

export function formatJson(text: string): string {
  const parsed = JSON.parse(text.trim());
  return JSON.stringify(parsed, null, 2);
}

export function minifyJson(text: string): string {
  const parsed = JSON.parse(text.trim());
  return JSON.stringify(parsed);
}

export function stripUrlTracking(text: string): string {
  return text.replace(/https?:\/\/[^\s"'<>(),]+/gi, (rawUrl) => {
    try {
      const u = new URL(rawUrl);
      for (const key of Array.from(u.searchParams.keys())) {
        if (TRACKING_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith('utm_')) {
          u.searchParams.delete(key);
        }
      }
      return u.toString();
    } catch {
      return rawUrl;
    }
  });
}

export function extractUrls(text: string): string {
  const matches = text.match(/https?:\/\/[^\s"'<>()]+/gi);
  if (!matches || matches.length === 0) return text;
  return Array.from(new Set(matches)).join('\n');
}

export function cleanPlainText(text: string): string {
  return text
    .replace(/\u200B|\u200C|\u200D|\uFEFF/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function removeBlankLines(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0)
    .join('\n');
}

export function joinSingleLine(text: string): string {
  return text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ');
}

export function dedupeLines(text: string): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!seen.has(line)) {
      seen.add(line);
      out.push(line);
    }
  }
  return out.join('\n');
}

export function sortLines(text: string): string {
  return text
    .split(/\r?\n/)
    .filter((l) => l.length > 0)
    .sort((a, b) => a.localeCompare(b, 'zh-CN'))
    .join('\n');
}

export function extractContacts(text: string): string {
  const emails = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
  const phones = text.match(/(?:\+?86[-\s]?)?1[3-9]\d{9}/g) || [];
  const found = Array.from(new Set([...emails, ...phones]));
  return found.length > 0 ? found.join('\n') : text;
}

export function encodeBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function decodeBase64(text: string): string {
  const cleaned = text.trim();
  const binary = atob(cleaned);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function parseColor(input: string): ColorConversions | null {
  const s = input.trim();
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 1;
  let matched = false;

  const hexMatch = s.match(/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
  if (hexMatch) {
    let hex = hexMatch[1];
    if (hex.length === 3 || hex.length === 4) {
      hex = hex
        .split('')
        .map((ch) => ch + ch)
        .join('');
    }
    r = parseInt(hex.slice(0, 2), 16);
    g = parseInt(hex.slice(2, 4), 16);
    b = parseInt(hex.slice(4, 6), 16);
    if (hex.length === 8) {
      a = Math.round((parseInt(hex.slice(6, 8), 16) / 255) * 100) / 100;
    }
    matched = true;
  }

  const rgbMatch = s.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/i);
  if (!matched && rgbMatch) {
    const rVal = Number(rgbMatch[1]);
    const gVal = Number(rgbMatch[2]);
    const bVal = Number(rgbMatch[3]);
    if (rVal > 255 || gVal > 255 || bVal > 255) return null;
    r = rVal;
    g = gVal;
    b = bVal;
    a = rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1;
    matched = true;
  }

  const hslMatch = s.match(/^hsla?\(\s*(\d{1,3})(?:deg)?\s*,\s*(\d{1,3})%\s*,\s*(\d{1,3})%(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/i);
  if (!matched && hslMatch) {
    const hDeg = Number(hslMatch[1]);
    const satPct = Number(hslMatch[2]);
    const ligPct = Number(hslMatch[3]);
    if (hDeg > 360 || satPct > 100 || ligPct > 100) return null;
    const h = (hDeg % 360) / 360;
    const sat = satPct / 100;
    const lig = ligPct / 100;
    a = hslMatch[4] !== undefined ? Number(hslMatch[4]) : 1;
    if (sat === 0) {
      r = g = b = Math.round(lig * 255);
    } else {
      const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
      const p = 2 * lig - q;
      const hue2rgb = (t: number) => {
        let tt = t;
        if (tt < 0) tt += 1;
        if (tt > 1) tt -= 1;
        if (tt < 1 / 6) return p + (q - p) * 6 * tt;
        if (tt < 1 / 2) return q;
        if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
        return p;
      };
      r = Math.round(hue2rgb(h + 1 / 3) * 255);
      g = Math.round(hue2rgb(h) * 255);
      b = Math.round(hue2rgb(h - 1 / 3) * 255);
    }
    matched = true;
  }

  if (!matched) return null;

  const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  const hexOut = a < 1 ? `#${toHex(r)}${toHex(g)}${toHex(b)}${toHex(Math.round(a * 255))}` : `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  const rgbOut = a < 1 ? `rgba(${r}, ${g}, ${b}, ${a})` : `rgb(${r}, ${g}, ${b})`;

  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let sat = 0;
  const lig = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    sat = lig > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  const hslOut =
    a < 1
      ? `hsla(${Math.round(h * 360)}, ${Math.round(sat * 100)}%, ${Math.round(lig * 100)}%, ${a})`
      : `hsl(${Math.round(h * 360)}, ${Math.round(sat * 100)}%, ${Math.round(lig * 100)}%)`;

  return {
    hex: hexOut,
    rgb: rgbOut,
    hsl: hslOut,
    previewCss: rgbOut,
  };
}

export const ALL_TRANSFORMS: TransformAction[] = [
  { id: 'format-json', label: '格式化 JSON', shortLabel: '格式化', apply: formatJson },
  { id: 'minify-json', label: '压缩 JSON', shortLabel: '压缩', apply: minifyJson },
  { id: 'strip-url', label: '去追踪参数', shortLabel: '去参数', apply: stripUrlTracking },
  { id: 'extract-url', label: '提取全部链接', shortLabel: '提链接', apply: extractUrls },
  {
    id: 'decode-url',
    label: 'URL 解码',
    shortLabel: '解码',
    apply: (t) => decodeURIComponent(t.trim()),
  },
  {
    id: 'encode-url',
    label: 'URL 编码',
    shortLabel: '编码',
    apply: (t) => encodeURIComponent(t.trim()),
  },
  { id: 'clean-text', label: '纯文本清洗', shortLabel: '清洗', apply: cleanPlainText },
  { id: 'remove-blank', label: '去除空行', shortLabel: '去空行', apply: removeBlankLines },
  { id: 'single-line', label: '合为单行', shortLabel: '单行', apply: joinSingleLine },
  { id: 'dedupe-lines', label: '按行去重', shortLabel: '去重', apply: dedupeLines },
  { id: 'sort-lines', label: '按行排序', shortLabel: '排序', apply: sortLines },
  { id: 'extract-contacts', label: '提取邮箱/手机', shortLabel: '提联络', apply: extractContacts },
  { id: 'b64-encode', label: 'Base64 编码', shortLabel: 'B64+', apply: encodeBase64 },
  { id: 'b64-decode', label: 'Base64 解码', shortLabel: 'B64-', apply: decodeBase64 },
  { id: 'to-upper', label: '转大写', shortLabel: 'ABC', apply: (t) => t.toUpperCase() },
  { id: 'to-lower', label: '转小写', shortLabel: 'abc', apply: (t) => t.toLowerCase() },
];

export function getContextualActions(item: ClipItem): TransformAction[] {
  if (item.type === 'json') {
    return [ALL_TRANSFORMS[0], ALL_TRANSFORMS[1]];
  }
  if (item.type === 'url') {
    const hasQuery = item.content.includes('?');
    return hasQuery ? [ALL_TRANSFORMS[2], ALL_TRANSFORMS[4]] : [ALL_TRANSFORMS[4], ALL_TRANSFORMS[5]];
  }
  if (item.type === 'color') {
    const color = parseColor(item.content);
    if (!color) return [];
    const target = item.content.trim().startsWith('#') ? color.rgb : color.hex;
    const altLabel = item.content.trim().startsWith('#') ? '转 RGB' : '转 HEX';
    return [
      {
        id: 'convert-color',
        label: altLabel,
        shortLabel: altLabel,
        apply: () => target,
      },
      {
        id: 'convert-hsl',
        label: '转 HSL',
        shortLabel: 'HSL',
        apply: () => color.hsl,
      },
    ];
  }
  if (item.type === 'code') {
    return [ALL_TRANSFORMS[7], ALL_TRANSFORMS[6]];
  }
  if (item.type === 'text') {
    const hasMultiLines = item.content.includes('\n');
    const hasUrl = /https?:\/\//i.test(item.content);
    if (hasUrl) return [ALL_TRANSFORMS[3], ALL_TRANSFORMS[2]];
    if (hasMultiLines) return [ALL_TRANSFORMS[7], ALL_TRANSFORMS[8]];
    return [ALL_TRANSFORMS[6], ALL_TRANSFORMS[12]];
  }
  return [];
}

export function getWorkbenchTransforms(item: ClipItem): TransformAction[] {
  if (item.type === 'image' || item.type === 'color') return [];
  if (item.type === 'json') {
    return [ALL_TRANSFORMS[0], ALL_TRANSFORMS[1], ALL_TRANSFORMS[12], ALL_TRANSFORMS[13]];
  }
  if (item.type === 'url') {
    return [ALL_TRANSFORMS[2], ALL_TRANSFORMS[4], ALL_TRANSFORMS[5], ALL_TRANSFORMS[3]];
  }
  return [
    ALL_TRANSFORMS[6],
    ALL_TRANSFORMS[7],
    ALL_TRANSFORMS[8],
    ALL_TRANSFORMS[9],
    ALL_TRANSFORMS[10],
    ALL_TRANSFORMS[11],
    ALL_TRANSFORMS[3],
    ALL_TRANSFORMS[12],
    ALL_TRANSFORMS[13],
    ALL_TRANSFORMS[14],
    ALL_TRANSFORMS[15],
  ];
}

export function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 10) return '刚刚';
  if (diffSec < 60) return `${diffSec}秒前`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}小时前`;
  return `${Math.floor(diffHour / 24)}天前`;
}
