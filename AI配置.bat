@echo off
chcp 65001 >nul
title FloatClip AI Config
where python >nul 2>&1
if %errorlevel%==0 (
  python "%~dp0ai_config.py"
  exit /b %errorlevel%
)
where py >nul 2>&1
if %errorlevel%==0 (
  py -3 "%~dp0ai_config.py"
  exit /b %errorlevel%
)
echo [FloatClip] 未检测到 python 或 py，请先安装 Python 3.10+ 并确保已加入 PATH。
pause
