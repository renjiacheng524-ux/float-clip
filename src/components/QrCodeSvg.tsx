import React, { useMemo } from 'react';
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  fgColor?: string;
  bgColor?: string;
  className?: string;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 132,
  fgColor = '#1E2430',
  bgColor = '#FFFFFF',
  className = '',
}) => {
  const qr = useMemo(() => {
    const trimmed = value.trim();
    if (!trimmed) return null;
    try {
      const generated = QRCode.create(trimmed, { errorCorrectionLevel: 'M' });
      const count = generated.modules.size;
      const margin = 2;
      const parts: string[] = [];

      for (let r = 0; r < count; r += 1) {
        for (let c = 0; c < count; c += 1) {
          if (generated.modules.get(r, c)) {
            parts.push(`M${c + margin},${r + margin}h1v1h-1z`);
          }
        }
      }

      return {
        viewBoxSize: count + margin * 2,
        pathData: parts.join(''),
      };
    } catch {
      return null;
    }
  }, [value]);

  if (!qr) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`rounded-xl border border-sky-200 bg-white flex items-center justify-center text-[10px] text-[#64748B] text-center px-2 ${className}`}
      >
        链接过长无法生成二维码
      </div>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${qr.viewBoxSize} ${qr.viewBoxSize}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="链接二维码"
      className={`rounded-xl shadow-sm border border-sky-200/75 shrink-0 ${className}`}
      style={{ backgroundColor: bgColor }}
    >
      <rect width={qr.viewBoxSize} height={qr.viewBoxSize} fill={bgColor} />
      <path d={qr.pathData} fill={fgColor} />
    </svg>
  );
};
