import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScanText, Check, X } from 'lucide-react';
import type { SnipData } from '../types';

export const SnipOverlay: React.FC = () => {
  const [snipData, setSnipData] = useState<SnipData | null>(null);
  const [startPt, setStartPt] = useState<{ x: number; y: number } | null>(null);
  const [currentPt, setCurrentPt] = useState<{ x: number; y: number } | null>(null);
  const [recognizing, setRecognizing] = useState(false);
  const draggingRef = useRef(false);

  useEffect(() => {
    window.floatClip
      ?.getSnipData()
      .then((data) => {
        if (data) setSnipData(data);
      })
      .catch(() => {});

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        window.floatClip?.cancelOcrSnip().catch(() => {});
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const rect = React.useMemo(() => {
    if (!startPt || !currentPt) return null;
    const x = Math.min(startPt.x, currentPt.x);
    const y = Math.min(startPt.y, currentPt.y);
    const w = Math.abs(currentPt.x - startPt.x);
    const h = Math.abs(currentPt.y - startPt.y);
    return { x, y, w, h };
  }, [startPt, currentPt]);

  const handleConfirm = useCallback(
    async (targetRect: { x: number; y: number; w: number; h: number } | null) => {
      if (!targetRect || targetRect.w < 8 || targetRect.h < 8 || recognizing) return;
      setRecognizing(true);
      try {
        await window.floatClip?.captureOcrRect({
          ...targetRect,
          viewportW: window.innerWidth,
          viewportH: window.innerHeight,
        });
      } catch {
        // Closed or failed; main process reports via ocr:completed
      } finally {
        setRecognizing(false);
      }
    },
    [recognizing],
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) {
      window.floatClip?.cancelOcrSnip().catch(() => {});
      return;
    }
    if (e.button !== 0 || recognizing) return;
    draggingRef.current = true;
    const pt = { x: e.clientX, y: e.clientY };
    setStartPt(pt);
    setCurrentPt(pt);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || recognizing) return;
    setCurrentPt({ x: e.clientX, y: e.clientY });
  };

  const onPointerUp = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (rect && rect.w >= 12 && rect.h >= 12) {
      handleConfirm(rect);
    }
  };

  return (
    <div
      className="relative w-screen h-screen overflow-hidden cursor-crosshair select-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onContextMenu={(e) => {
        e.preventDefault();
        window.floatClip?.cancelOcrSnip().catch(() => {});
      }}
    >
      {snipData && (
        <img
          src={snipData.dataUrl}
          alt="Screen capture"
          draggable={false}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        />
      )}

      {/* Soft warm veil */}
      <div className="absolute inset-0 bg-black/25 pointer-events-none" />

      {/* Top clean white glass instruction capsule */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2.5 px-4 py-2 rounded-full fc-glass-dopamine text-[#1E2430] text-xs pointer-events-none">
        <ScanText className="w-4 h-4 text-[#0EA5E9]" />
        <span className="font-medium">框选屏幕区域自动识别文字</span>
        <span className="text-[#64748B]/60">·</span>
        <span className="font-mono-code text-[11px] text-[#64748B]">ESC / 右键取消</span>
      </div>

      {/* Clear window inside selection */}
      {rect && rect.w > 2 && rect.h > 2 && snipData && (
        <div
          className="absolute z-20 overflow-hidden border border-[#0EA5E9] shadow-[0_0_0_9999px_rgba(15,23,42,0.28)]"
          style={{
            left: rect.x,
            top: rect.y,
            width: rect.w,
            height: rect.h,
          }}
        >
          <img
            src={snipData.dataUrl}
            alt="Selected area"
            draggable={false}
            className="max-w-none pointer-events-none"
            style={{
              width: snipData.width,
              height: snipData.height,
              transform: `translate(${-rect.x}px, ${-rect.y}px)`,
            }}
          />

          {/* Cyan-mint GPU-composited laser sweep */}
          <div className="fc-ocr-beam" />

          {/* L-shaped corner reticles */}
          <div className="absolute top-0 left-0 w-3.5 h-3.5 border-t-2 border-l-2 border-[#0EA5E9]" />
          <div className="absolute top-0 right-0 w-3.5 h-3.5 border-t-2 border-r-2 border-[#0EA5E9]" />
          <div className="absolute bottom-0 left-0 w-3.5 h-3.5 border-b-2 border-l-2 border-[#0EA5E9]" />
          <div className="absolute bottom-0 right-0 w-3.5 h-3.5 border-b-2 border-r-2 border-[#0EA5E9]" />
        </div>
      )}

      {/* Dimension badge & manual controls */}
      {rect && rect.w > 12 && rect.h > 12 && (
        <div
          className="absolute z-30 flex items-center gap-2 px-2.5 py-1 rounded-full fc-glass-dopamine text-[11px] text-[#1E2430] font-mono-code"
          style={{
            left: Math.min(window.innerWidth - 180, rect.x),
            top: rect.y + rect.h + 10 < window.innerHeight - 40 ? rect.y + rect.h + 10 : Math.max(12, rect.y - 34),
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span>
            {Math.round(rect.w)} × {Math.round(rect.h)}
          </span>
          {recognizing ? (
            <span className="text-[#0EA5E9] font-medium">识别中…</span>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleConfirm(rect)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0EA5E9] text-white hover:bg-sky-600 transition-colors"
              >
                <Check className="w-3 h-3" /> 识别
              </button>
              <button
                type="button"
                onClick={() => window.floatClip?.cancelOcrSnip().catch(() => {})}
                className="inline-flex items-center p-0.5 rounded-full text-[#64748B] hover:text-[#1E2430] transition-colors"
              >
                <X className="w-3 h-3" />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
