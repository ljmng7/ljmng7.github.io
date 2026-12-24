import { useCallback, useEffect, useState } from 'react';

// Computes a C2-continuous Apple-style superellipse SVG path for CSS clip-path.
function buildSuperellipsePath(
  width: number,
  height: number,
  cornerRadius: number,
  exponent = 4.6,
  stepsPerCorner = 16,
): string {
  if (width <= 0 || height <= 0) return '';
  const r = Math.min(cornerRadius * 1.48, width / 2, height / 2);
  const p = 2 / exponent;
  const f = (n: number) => n.toFixed(2);
  const pts: string[] = [];

  const sampleCorner = (
    cx: number,
    cy: number,
    sx: number,
    sy: number,
    fromAngle: number,
    toAngle: number,
  ) => {
    for (let i = 0; i <= stepsPerCorner; i++) {
      const t = fromAngle + ((toAngle - fromAngle) * i) / stepsPerCorner;
      const dx = Math.pow(Math.abs(Math.cos(t)), p) * r * sx;
      const dy = Math.pow(Math.abs(Math.sin(t)), p) * r * sy;
      pts.push(`${f(cx + dx)} ${f(cy + dy)}`);
    }
  };

  sampleCorner(width - r, r, 1, -1, Math.PI / 2, 0);
  sampleCorner(width - r, height - r, 1, 1, 0, Math.PI / 2);
  sampleCorner(r, height - r, -1, 1, Math.PI / 2, 0);
  sampleCorner(r, r, -1, -1, 0, Math.PI / 2);

  return `path('M ${pts[0]} L ${pts.slice(1).join(' L ')} Z')`;
}

export function useSuperellipse<T extends HTMLElement>(cornerRadius = 18) {
  const [node, setNode] = useState<T | null>(null);
  const [clipPath, setClipPath] = useState<string | undefined>(undefined);

  const ref = useCallback((el: T | null) => {
    setNode(el);
  }, []);

  useEffect(() => {
    if (!node) return;
    const update = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setClipPath(buildSuperellipsePath(rect.width, rect.height, cornerRadius));
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(node);
    return () => ro.disconnect();
  }, [node, cornerRadius]);

  return { ref, style: clipPath ? { clipPath } : undefined };
}
