# 参与贡献 / Contributing to FloatClip

感谢你对 **FloatClip（灵动匣）** 的兴趣！欢迎提交 Issue、功能建议或 Pull Request。

## 本地开发环境搭建 / Development Setup

### 环境要求 / Prerequisites
- **Windows 10 / 11**（含系统内置 Edge WebView2 运行时）
- **Python 3.10+**（建议 Python 3.12）
- **Node.js 18+** & npm

### 安装与运行 / Install & Run
```powershell
pip install -r requirements.txt
npm install
npm run build
python desktop/app.py
```

### 仅预览前端 UI / Frontend Preview
```powershell
npm run dev
# 访问 http://localhost:5178
```

## 代码检查 / Quality Checks
提交 PR 前，请确认以下检查全部通过：
```powershell
npm run typecheck
npm run build
```

## 提交规范 / Commit Convention
推荐使用清晰的语义化提交信息：
- `feat: ...` 新功能
- `fix: ...` 问题修复
- `docs: ...` 文档更新
- `refactor: ...` 重构优化
- `chore: ...` 构建或依赖维护
