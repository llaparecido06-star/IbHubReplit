import React, { useCallback, useEffect, useState } from "react";

const NAVY = "#0d1b2a";
const MUTED = "#7a8494";

interface ImageLightboxProps {
  images: string[];
  initialIndex?: number;
  onClose: () => void;
}

export default function ImageLightbox({ images, initialIndex = 0, onClose }: ImageLightboxProps) {
  const [index, setIndex] = useState(initialIndex);
  const [scale, setScale] = useState(1);

  const prev = useCallback(() => {
    setIndex(i => Math.max(0, i - 1));
    setScale(1);
  }, []);

  const next = useCallback(() => {
    setIndex(i => Math.min(images.length - 1, i + 1));
    setScale(1);
  }, [images.length]);

  const zoomIn  = useCallback(() => setScale(s => Math.min(s + 0.5, 5)), []);
  const zoomOut = useCallback(() => setScale(s => Math.max(s - 0.5, 1)), []);

  useEffect(() => {
    setIndex(initialIndex);
    setScale(1);
  }, [initialIndex]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape")      onClose();
      if (e.key === "ArrowLeft")   prev();
      if (e.key === "ArrowRight")  next();
      if (e.key === "+" || e.key === "=") zoomIn();
      if (e.key === "-")           zoomOut();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose, prev, next, zoomIn, zoomOut]);

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.stopPropagation();
    if (e.deltaY < 0) zoomIn();
    else zoomOut();
  }, [zoomIn, zoomOut]);

  const src = images[index];
  if (!src) return null;

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        backgroundColor: "rgba(0,0,0,0.94)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {/* Top bar */}
      <div
        onClick={e => e.stopPropagation()}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "12px 16px",
          zIndex: 1,
          background: "linear-gradient(to bottom, rgba(0,0,0,0.6), transparent)",
        }}
      >
        {/* Counter */}
        <span style={{ color: "#fff", fontSize: 14, fontWeight: 600, opacity: 0.85 }}>
          {images.length > 1 ? `${index + 1} / ${images.length}` : ""}
        </span>

        {/* Zoom controls */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            onClick={zoomOut}
            disabled={scale <= 1}
            style={{
              background: "rgba(255,255,255,0.15)",
              border: "none",
              color: "#fff",
              width: 34,
              height: 34,
              borderRadius: "50%",
              fontSize: 18,
              cursor: scale <= 1 ? "default" : "pointer",
              opacity: scale <= 1 ? 0.4 : 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            −
          </button>
          <span style={{ color: "#fff", fontSize: 13, minWidth: 40, textAlign: "center", opacity: 0.75 }}>
            {Math.round(scale * 100)}%
          </span>
          <button
            onClick={zoomIn}
            disabled={scale >= 5}
            style={{
              background: "rgba(255,255,255,0.15)",
              border: "none",
              color: "#fff",
              width: 34,
              height: 34,
              borderRadius: "50%",
              fontSize: 18,
              cursor: scale >= 5 ? "default" : "pointer",
              opacity: scale >= 5 ? 0.4 : 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            +
          </button>
          <button
            onClick={onClose}
            style={{
              background: "rgba(255,255,255,0.15)",
              border: "none",
              color: "#fff",
              width: 34,
              height: 34,
              borderRadius: "50%",
              fontSize: 20,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              marginLeft: 4,
            }}
          >
            ×
          </button>
        </div>
      </div>

      {/* Image */}
      <div
        onClick={e => { e.stopPropagation(); zoomIn(); }}
        onDoubleClick={e => { e.stopPropagation(); setScale(1); }}
        onWheel={handleWheel}
        style={{
          maxWidth: "90vw",
          maxHeight: "85vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: scale > 1 ? "auto" : "visible",
          cursor: scale >= 5 ? "default" : "zoom-in",
        }}
      >
        <img
          src={src}
          alt=""
          draggable={false}
          style={{
            maxWidth: scale === 1 ? "90vw" : "none",
            maxHeight: scale === 1 ? "85vh" : "none",
            width: scale > 1 ? `${90 * scale}vw` : "auto",
            objectFit: "contain",
            borderRadius: 4,
            userSelect: "none",
            display: "block",
            transition: "width 0.15s ease, max-width 0.15s ease",
          }}
        />
      </div>

      {/* Left arrow */}
      {images.length > 1 && index > 0 && (
        <button
          onClick={e => { e.stopPropagation(); prev(); }}
          style={{
            position: "absolute",
            left: 16,
            top: "50%",
            transform: "translateY(-50%)",
            background: "rgba(255,255,255,0.15)",
            border: "none",
            color: "#fff",
            width: 48,
            height: 48,
            borderRadius: "50%",
            fontSize: 22,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backdropFilter: "blur(4px)",
            transition: "background 0.15s",
          }}
          onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.28)"; }}
          onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.15)"; }}
        >
          ‹
        </button>
      )}

      {/* Right arrow */}
      {images.length > 1 && index < images.length - 1 && (
        <button
          onClick={e => { e.stopPropagation(); next(); }}
          style={{
            position: "absolute",
            right: 16,
            top: "50%",
            transform: "translateY(-50%)",
            background: "rgba(255,255,255,0.15)",
            border: "none",
            color: "#fff",
            width: 48,
            height: 48,
            borderRadius: "50%",
            fontSize: 22,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backdropFilter: "blur(4px)",
            transition: "background 0.15s",
          }}
          onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.28)"; }}
          onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "rgba(255,255,255,0.15)"; }}
        >
          ›
        </button>
      )}

      {/* Thumbnail strip */}
      {images.length > 1 && (
        <div
          onClick={e => e.stopPropagation()}
          style={{
            position: "absolute",
            bottom: 16,
            left: "50%",
            transform: "translateX(-50%)",
            display: "flex",
            gap: 6,
            maxWidth: "90vw",
            overflowX: "auto",
            padding: "4px 8px",
          }}
        >
          {images.map((img, i) => (
            <img
              key={i}
              src={img}
              alt=""
              onClick={() => { setIndex(i); setScale(1); }}
              style={{
                width: 44,
                height: 44,
                objectFit: "cover",
                borderRadius: 6,
                cursor: "pointer",
                border: `2px solid ${i === index ? "#c9a84c" : "rgba(255,255,255,0.3)"}`,
                opacity: i === index ? 1 : 0.6,
                transition: "all 0.15s",
                flexShrink: 0,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
