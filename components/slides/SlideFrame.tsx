"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * Scales a fixed-size slide canvas to its container with a CSS transform, so
 * a slide looks identical in a thumbnail, the editor preview, the projector
 * and the PDF. `fit="width"` follows the container's width (height follows
 * the aspect ratio); `fit="contain"` fits inside both dimensions.
 */
export function SlideFrame({
  width,
  height,
  fit = "width",
  children,
  className = "",
}: {
  width: number;
  height: number;
  fit?: "width" | "contain";
  children: ReactNode;
  className?: string;
}) {
  const outerRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);

  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scale = box ? (fit === "contain" ? Math.min(box.w / width, box.h / height) : box.w / width) : 0;
  const scaledW = width * scale;
  const scaledH = height * scale;

  return (
    <div
      ref={outerRef}
      className={`relative overflow-hidden ${className}`}
      style={fit === "width" ? { aspectRatio: `${width} / ${height}` } : undefined}
    >
      {box && scale > 0 && (
        <div
          className="absolute"
          style={{
            width,
            height,
            left: fit === "contain" ? (box.w - scaledW) / 2 : 0,
            top: fit === "contain" ? (box.h - scaledH) / 2 : 0,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
