<div align="center">

<img src="docs/images/hero.png" alt="FloatClip 灵动匣 Hero Showcase" width="100%" />

# FloatClip · 灵动匣

**常驻 Windows 桌面顶部的灵动胶囊效率工作台**

集 **实时剪贴板历史 · 回车极速回贴 · 本地文本净化工坊 · 高清二维码接力 · WinRT 离线截字 OCR · DPAPI 加密可选 AI** 于一体

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-0EA5E9?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011-2563EB?style=flat-square" alt="Windows 10/11" />
  <img src="https://img.shields.io/badge/Runtime-Python%203.10%2B%20%2B%20Edge%20WebView2-10B981?style=flat-square" alt="Python + WebView2" />
  <img src="https://img.shields.io/badge/Frontend-React%2019%20%2B%20TypeScript%20%2B%20Tailwind%20v4-EC4899?style=flat-square" alt="React 19 + TypeScript" />
  <a href="https://github.com/renjiacheng524-ux/petal-shelf"><img src="https://img.shields.io/badge/Sister%20Project-PetalShelf%20%E8%BD%BB%E6%A0%96%E5%8C%A3-F43F5E?style=flat-square" alt="PetalShelf 轻栖匣" /></a>
</p>

<p>
  <a href="#-为什么选择-floatclip">设计理念</a> ·
  <a href="#-核心功能与界面展示">核心功能</a> ·
  <a href="#-双胶囊桌面生态">双胶囊生态</a> ·
  <a href="#-快捷键速查">快捷键</a> ·
  <a href="#-快速开始">快速开始</a> ·
  <a href="#-技术架构与目录结构">技术架构</a> ·
  <a href="https://github.com/renjiacheng524-ux/float-clip/releases/tag/v1.0.0">🎬 观看 v1.0.0 1080p60 宣传片</a>
</p>

</div>

---

> [!TIP]
> **姉妹项目推荐 · 桌面文件效率伴侣 [PetalShelf · 轻栖匣](https://github.com/renjiacheng524-ux/petal-shelf)**
> **FloatClip 灵动匣** 常驻屏幕**顶部中央**专注剪贴板、文本与 OCR；**PetalShelf 轻栖匣** 贴靠屏幕**左/右边缘**专注文件暂存、批量重命名压图与下载整理。两颗胶囊天然空间解耦、各自响应独立热键，同屏常驻互不遮挡。

---

## ✨ 为什么选择 FloatClip

| 设计支柱 | 核心体验 |
| :--- | :--- |
| **🚀 原生 WebView2 秒级轻启** | 告别动辄数百 MB 的臃肿 Chromium 壳，基于 `Python + pywebview (Edge WebView2)` 与 WinForms 无边框圆角视窗，秒级冷启、常驻零负担（同时保留 `electron/` 目录供扩展）。 |
| **⌨️ 键盘流回车极速回贴** | `Alt + Space` / `Ctrl + Shift + V` 呼出，`↑` / `↓` 选中，`Enter` 自动收起工作台并直接将内容粘贴回上一个活动窗口；置顶片段支持 `Alt + 1~5` 秒调用。 |
| **🔒 100% 本地离线 + DPAPI 加密** | 剪贴板历史、文本清洗、二维码转码与 WinRT 截字 OCR 全部纯本地执行，零云端上传；可选接入 AI 时，API Key 通过 Windows `CryptProtectData` (DPAPI) 系统级加密落盘。 |
| **🎨 明亮通透双主题美学** | 拒绝压抑暗沉黑蓝，提供「多巴胺亮白」与「樱花粉白」两套高辨识度浅色主题，支持边缘微露（Edge Peek）与全胶囊自由拖拽归位。 |

---

## 🎯 核心功能与界面展示

### 1. 顶部灵动胶囊 & 回车极速粘贴

<img src="docs/images/capsule.png" alt="FloatClip 顶部灵动胶囊与极速粘贴" width="100%" />

- **智能类型识别**：自动识别普通文本、JSON、URL 链接、色值（HEX / RGB / HSL）、代码片段与截图图片，并支持按分类快速筛选（全部 / 置顶 / 文本 / 链接 / 代码 / 色值 / 图片）。
- **丝滑回贴流**：选中条目按下 `Enter`，自动隐藏胶囊并把内容写回剪贴板后模拟 `Ctrl + V` 粘贴回原窗口，写作、写代码零中断。
- **置顶常用片段**：支持新建/置顶常用片段（`Ctrl + P`），前 5 条置顶内容支持工作台内 `1~5` 或 `Alt + 1~5` 一键上屏。
- **胶囊贴靠与拖拽**：按住左侧呼吸灯区域自由拖动；双击顶部区域一键居中归位。

---

### 2. 本地文本净化工坊 & 高清二维码接力

<img src="docs/images/text-qr.png" alt="FloatClip 本地文本工坊与扫码接力" width="100%" />

无需再打开各种在线网页工具，复制即在本地毫秒级完成转换：

- **URL 净化工坊**：一键剥离 `utm_*`、`spm`、`fbclid` 等常见追踪尾巴，支持提取全部链接、URL 编解码。
- **JSON 与文本批处理**：JSON 瞬间格式化 / 压缩、纯文本清洗、去除空行、合为单行、按行去重、按行排序、提取邮箱与手机号、Base64 编解码、大小写转换。
- **色值色域互转**：自动识别 `#HEX`、`rgb()`、`hsl()` 并提供一键格式互转与色块预览。
- **高清二维码即时生成**：任意长链接或文本内容本地生成高清晰度 SVG 二维码，手机一扫即可接力带走，免去微信“文件传输助手”来回折腾。

---

### 3. WinRT 系统原生离线 OCR 截字

<img src="docs/images/ocr.png" alt="FloatClip WinRT 离线 OCR 截字" width="100%" />

- **全局框选截字**：按下 `Alt + Shift + S` 进入全屏框选，拖拽任意禁止复制的视频字幕、网页图片或 PDF 区域。
- **Windows 原生识别引擎**：直接调用系统自带的 `Windows.Media.Ocr` WinRT API（`electron/ocr.ps1`），支持中英文混排、自动分段。
- **免联网零成本**：无需安装沉重的第三方 OCR 模型，不走云端接口，识别结果自动写入剪贴板与历史流。

---

### 4. 可选 AI 文本助手（DPAPI 系统级密钥加密）

想对剪贴板里的英文报错、外文资料或长段落进行智能处理时，可按需开启内置 AI 助手（**翻译 / 总结 / 润色 / 解释**）：

- 支持 **阿里云百炼（Qwen）**、**Google Gemini**、**Pollinations 免费公共通道（无需密钥）** 以及任意 OpenAI 兼容 `Base URL`。
- 双击根目录 `AI配置.bat` 即可交互式选择预设通道；API Key 使用 Windows **DPAPI (`CryptProtectData`)** 加密后存储于 `%APPDATA%\FloatClip\floatclip-data.json`，不以明文形式保存。

---

### 5. 原生轻量架构 & 双主题实时切换

<img src="docs/images/architecture.png" alt="FloatClip 原生轻量架构与双主题" width="100%" />

- **双主题实时切换**：内置「多巴胺亮白」与「樱花粉白」主题，支持边缘微露（Edge Peek）、自动粘贴与提示音开关。

---

## 🧩 双胶囊桌面生态

> 将 **FloatClip 灵动匣** 与 **[PetalShelf 轻栖匣](https://github.com/renjiacheng524-ux/petal-shelf)** 同时常驻桌面，分别接管 **信息流（文本/代码/OCR）** 与 **文件流（暂存/压图/归档）**：

| 维度 | FloatClip · 灵动匣（本仓库） | [PetalShelf · 轻栖匣](https://github.com/renjiacheng524-ux/petal-shelf) |
| :--- | :--- | :--- |
| **桌面停靠位置** | 屏幕**顶部中央**灵动胶囊 | 屏幕**左/右边缘**磁吸胶囊（或自由悬浮球） |
| **核心能力** | 剪贴板历史、回车自动粘贴、16 项文本净化工坊、本地二维码、WinRT 离线 OCR、可选 AI | 跨目录文件暂存与原生 `CF_HDROP` 拖出、模板批量重命名与撤销、WebP 压图与中文水印、下载文件夹自动管家 |
| **呼出快捷键** | `Alt + Space` / `Ctrl + Shift + V` / `Alt + Shift + S` | `Alt + D` / `Ctrl + Shift + D` |
| **共同底座** | `Python 3.12 + pywebview (Edge WebView2) + React 19 + TypeScript` | `Python 3.12 + pywebview (Edge WebView2) + React 19 + TypeScript` |

---

## ⌨️ 快捷键速查

| 快捷键 | 作用域 | 功能说明 |
| :--- | :--- | :--- |
| `Alt + Space` / `Ctrl + Shift + V` | 全局 | 展开 / 收起灵动匣工作台 |
| `Alt + Shift + S` | 全局 | 启动屏幕框选 WinRT 离线 OCR 截字 |
| `↑` / `↓` | 工作台展开时 | 上下切换剪贴板历史条目 |
| `Enter` | 工作台展开时 | 自动收起并粘贴选中条目回原活动窗口 |
| `Alt + 1~5`（或聚焦列表时 `1~5`） | 工作台展开时 | 极速调用前 5 条置顶常用片段 |
| `Ctrl + P` | 工作台展开时 | 置顶 / 取消置顶当前选中条目 |
| `Esc` | 工作台展开时 | 收起工作台为顶部灵动胶囊 |
| 拖动左侧呼吸灯 / 双击顶部区域 | 胶囊态 | 自由拖动位置 / 一键归位顶部居中 |

---

## 🚀 快速开始

### 环境要求
- **操作系统**：Windows 10 / 11（内置 Edge WebView2 运行时；WinRT OCR 依赖系统自带语言包）
- **Python**：3.10+（推荐 3.12）
- **Node.js**：18+（用于首次构建前端静态资源）

### 1. 克隆并安装依赖

```powershell
git clone https://github.com/renjiacheng524-ux/float-clip.git
cd float-clip

# 安装 Python 桌面宿主机依赖
pip install -r requirements.txt

# 安装前端依赖并构建 dist/
npm install
npm run build
```

### 2. 启动运行

- **日常无黑框后台启动（推荐）**：直接双击项目根目录的 `启动灵动匣.bat`（若未生成 `dist/index.html` 会自动执行 `npm run build`，并通过 `pythonw` 无控制台拉起 `desktop/app.py`）。
- **终端调试启动（带运行日志）**：
  ```powershell
  python desktop/app.py
  ```
- **可选配置 AI 通道**：双击运行 `AI配置.bat`（或执行 `python ai_config.py`），按提示选择预设通道。
- **仅预览前端 UI**：
  ```powershell
  npm run dev
  # 浏览器访问 http://localhost:5178
  ```

### 3. 开发检查命令

```powershell
npm run typecheck
npm run build
```

---

## 🏗️ 技术架构与目录结构

```mermaid
flowchart LR
    A["Windows 系统层<br/>剪贴板 · 全局热键 · 系统托盘"] --> B["Python 桌面宿主机<br/>desktop/app.py (pywebview + WinForms)"]
    C["WinRT 离线 OCR<br/>electron/ocr.ps1 (Windows.Media.Ocr)"] --> B
    D["DPAPI 加密配置 & 存储<br/>%APPDATA%/FloatClip/floatclip-data.json"] <--> B
    B <-->|JS Bridge| E["React 19 + TypeScript 前端<br/>src/ (DynamicIsland · SnipOverlay · Transforms)"]
```

```text
float-clip/
├── desktop/
│   └── app.py                  # Python + pywebview + WinForms 原生桌面宿主机与热键/托盘/AI 通道
├── electron/
│   ├── ocr.ps1                 # WinRT Windows.Media.Ocr 离线文字识别脚本
│   ├── main.cjs                # Electron 备选宿主机入口
│   └── preload.cjs             # Electron Preload 桥接
├── src/
│   ├── components/
│   │   ├── DynamicIsland.tsx   # 灵动胶囊主交互面板、双主题与 AI/转换动作条
│   │   ├── QrCodeSvg.tsx       # 本地高清二维码生成器
│   │   └── SnipOverlay.tsx     # 全屏 OCR 框选遮罩层
│   ├── utils/
│   │   ├── transforms.ts       # 16 项本地文本清洗、URL 净化、JSON、色值转换引擎
│   │   ├── pywebviewBridge.ts  # Python WebView2 桥接封装
│   │   └── mockBridge.ts       # 浏览器预览模式 Mock 桥接
│   ├── App.tsx
│   └── types.ts
├── docs/images/                # README 展示图
├── ai_config.py                # 独立 DPAPI 加密 AI 通道配置工具
├── 启动灵动匣.bat               # Windows 一键无黑框启动脚本
├── AI配置.bat                  # AI 通道配置快捷入口
├── requirements.txt            # Python 依赖声明
├── package.json
└── LICENSE                     # MIT 开源协议
```

---

## 🔐 隐私与安全

- **零遥测与本地优先**：剪贴板记录、图片缩略图、文本转换、二维码生成与 OCR 识别均在本地运行，不向任何第三方收集数据。
- **系统级密钥保护**：`ai_config.py` 与 `desktop/app.py` 均使用 Windows DPAPI (`CryptProtectData`) 加密存储 AI API Key。
- **请勿提交个人配置**：运行数据仅保存在用户目录 `%APPDATA%\FloatClip\`，与代码仓库完全隔离。

---

## 🤝 参与贡献 & 开源协议

欢迎提交 Issue 或 Pull Request，详情请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。

本项目基于 **[MIT License](LICENSE)** 开源。如果 **FloatClip · 灵动匣** 对你的日常效率有所帮助，欢迎点一颗 ⭐ **Star** 支持！
