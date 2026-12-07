@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "dist\index.html" (
  call npm run build
)
where pythonw >nul 2>&1
if %errorlevel%==0 (
  start "" pythonw "%~dp0desktop\app.py"
  exit /b 0
)
where pyw >nul 2>&1
if %errorlevel%==0 (
  start "" pyw -3 "%~dp0desktop\app.py"
  exit /b 0
)
echo [FloatClip] 未检测到 pythonw 或 pyw，请先安装 Python 3.10+ 并确保已加入 PATH。
pause
