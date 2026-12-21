import { poseFor } from "@/lib/ket/pose";
import type { KetMood } from "@/lib/ket/store";

interface KetFigureProps {
  mood?: KetMood;
  size?: number;
  label?: string;
  className?: string;
}

const CX = 24;
const CY = 26;
const R = 18;
const ARROW = 11;

export function KetFigure({ mood = "idle", size = 32, label, className }: KetFigureProps) {
  const pose = poseFor(mood);
  const rad = (pose.arrowDeg * Math.PI) / 180;
  const tipX = CX + ARROW * Math.sin(rad);
  const tipY = CY - ARROW * Math.cos(rad);
  const head = 3.5;
  const back = rad + Math.PI;
  const wing = 0.5;
  const h1x = tipX + head * Math.sin(back - wing);
  const h1y = tipY - head * Math.cos(back - wing);
  const h2x = tipX + head * Math.sin(back + wing);
  const h2y = tipY - head * Math.cos(back + wing);

  const eyeY = pose.eyes === "raised" ? 20 : 22;
  const eyes =
    pose.eyes === "arc" ? (
      <g fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round">
        <path d="M14.5 23 Q17 19.5 19.5 23" />
        <path d="M28.5 23 Q31 19.5 33.5 23" />
      </g>
    ) : (
      <g className={pose.blink ? "ket-blink" : undefined} fill="currentColor">
        <circle cx={17} cy={eyeY} r={1.75} />
        <circle cx={31} cy={eyeY} r={1.75} />
      </g>
    );

  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      className={["shrink-0 text-ink", className].filter(Boolean).join(" ")}
      fill="none"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <circle cx={CX} cy={CY} r={R} stroke="currentColor" strokeWidth={1.5} />
      <path
        d={`M${CX - R} ${CY} A${R} 5 0 0 0 ${CX + R} ${CY}`}
        stroke="currentColor"
        strokeWidth={1}
        opacity={0.6}
      />
      <path
        d={`M${CX - R} ${CY} A${R} 5 0 0 1 ${CX + R} ${CY}`}
        stroke="currentColor"
        strokeWidth={1}
        strokeDasharray="2 2.5"
        opacity={0.6}
      />
      {pose.ticks && (
        <g stroke="currentColor" strokeWidth={1.5} strokeLinecap="round">
          <path d="M24 3.5 V0.8" />
          <path d="M14.5 6 L13 3.7" />
          <path d="M33.5 6 L35 3.7" />
        </g>
      )}
      {pose.brows && (
        <g stroke="currentColor" strokeWidth={1.5} strokeLinecap="round">
          <path d="M14 17 L19.5 18.8" />
          <path d="M34 17 L28.5 18.8" />
        </g>
      )}
      {eyes}
      <g className="text-accent" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
        <path d={`M${CX} ${CY} L${tipX.toFixed(2)} ${tipY.toFixed(2)}`} />
        <path d={`M${h1x.toFixed(2)} ${h1y.toFixed(2)} L${tipX.toFixed(2)} ${tipY.toFixed(2)} L${h2x.toFixed(2)} ${h2y.toFixed(2)}`} />
      </g>
      <circle cx={CX} cy={CY} r={1.5} fill="currentColor" className="text-accent" />
    </svg>
  );
}
