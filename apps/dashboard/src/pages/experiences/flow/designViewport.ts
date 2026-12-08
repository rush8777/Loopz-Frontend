import { useLayoutEffect, useRef, useState } from "react";

export type CanvasBounds = { x: number; y: number; width: number; height: number };

export const designWidth = 1280;
export const designHeight = 900;

export function validCanvasBounds(bounds: CanvasBounds | undefined, width: number, height: number): bounds is CanvasBounds {
  return !!bounds && [bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite) &&
    bounds.x >= 0 && bounds.y >= 0 && bounds.width > 0 && bounds.height > 0 &&
    bounds.x + bounds.width <= width && bounds.y + bounds.height <= height;
}

export function useDesignViewport(enabled: boolean, bounds?: CanvasBounds) {
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = stage.current;
    if (!enabled || !element) return;
    const resize = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, [enabled]);

  const { x, y, width, height } = bounds ?? { x: 0, y: 0, width: designWidth, height: designHeight };
  // Fit the rendered widget and its editing controls by scaling the iframe
  // externally. Responsive styles inside it still see the desktop viewport.
  const padding = Math.min(100, size.width * 0.16, size.height * 0.2);
  const zoom = Math.min(1, (size.width - padding) / width, (size.height - padding) / height);
  return {
    stage,
    style: {
      width: designWidth, height: designHeight,
      transform: `translate(${(size.width - width * zoom) / 2 - x * zoom}px, ${(size.height - height * zoom) / 2 - y * zoom}px) scale(${zoom})`,
    },
  };
}
