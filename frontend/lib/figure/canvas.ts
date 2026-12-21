import { FIGURE_COLOURS, type FigureModel, type Prim, type Tone } from "./layout";

const DEFAULT_FONT = "'IBM Plex Mono', ui-monospace, monospace";

type Paint = Tone | "paper" | "card" | "line" | "accent" | "ink";

function colour(name: Paint): string {
  return FIGURE_COLOURS[name];
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

function dashOf(d: string | undefined): number[] {
  return d ? d.split(/\s+/).map(Number).filter((n) => Number.isFinite(n)) : [];
}

function draw(ctx: CanvasRenderingContext2D, p: Prim, font: string) {
  ctx.setLineDash([]);
  switch (p.k) {
    case "line":
      ctx.strokeStyle = colour(p.tone);
      ctx.lineWidth = p.w;
      ctx.setLineDash(dashOf(p.dash));
      ctx.beginPath();
      ctx.moveTo(p.x1, p.y1);
      ctx.lineTo(p.x2, p.y2);
      ctx.stroke();
      break;
    case "rect":
      roundRect(ctx, p.x, p.y, p.w, p.h, p.r);
      if (p.fill !== "none") {
        ctx.fillStyle = colour(p.fill);
        ctx.fill();
      }
      if (p.stroke !== "none") {
        ctx.strokeStyle = colour(p.stroke);
        ctx.lineWidth = 1.5;
        ctx.setLineDash(dashOf(p.dash));
        ctx.stroke();
      }
      break;
    case "circle":
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, p.r, 0, Math.PI * 2);
      if (p.fill !== "none") {
        ctx.fillStyle = colour(p.fill);
        ctx.fill();
      }
      if (p.stroke !== "none") {
        ctx.strokeStyle = colour(p.stroke);
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      break;
    case "text":
      ctx.fillStyle = colour(p.tone);
      ctx.font = `${p.size}px ${font}`;
      ctx.textAlign = p.anchor === "middle" ? "center" : p.anchor === "end" ? "right" : "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(p.s, p.x, p.y);
      break;
    case "path":
      ctx.strokeStyle = colour(p.tone);
      ctx.lineWidth = p.w;
      ctx.lineCap = "round";
      ctx.stroke(new Path2D(p.d));
      ctx.lineCap = "butt";
      break;
  }
}

/** Draws the model's primitives on a canvas at `scale` and returns a PNG. */
export async function figureToPng(
  m: FigureModel,
  o: { scale?: number; fontFamily?: string } = {},
): Promise<Blob> {
  const scale = o.scale ?? 2;
  const font = o.fontFamily ?? DEFAULT_FONT;
  if (typeof document === "undefined") throw new Error("PNG export needs a browser");
  await document.fonts.ready;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(m.width * scale);
  canvas.height = Math.ceil(m.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.scale(scale, scale);
  for (const p of m.prims) draw(ctx, p, font);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode the PNG"))), "image/png");
  });
}
