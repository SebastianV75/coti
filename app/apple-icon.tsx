import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// Mismo ícono que app/icon.svg: una "c" abierta con el punto terracota de la marca.
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#bc4a1f" }}>
        <svg width="180" height="180" viewBox="0 0 64 64">
          <path
            d="M41 22.5a13 13 0 1 0 0 19"
            fill="none"
            stroke="#fff8f2"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <circle cx="47" cy="32" r="4" fill="#fff8f2" />
        </svg>
      </div>
    ),
    size
  );
}
