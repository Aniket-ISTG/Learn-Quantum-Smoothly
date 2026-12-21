import { FIGURE_COLOURS, type FigureModel, type Prim } from "./layout";

const DEFAULT_FONT = "'IBM Plex Mono', ui-monospace, monospace";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** A colour as paint attributes. rgba() becomes hex plus opacity for old renderers. */
function paint(attr: "fill" | "stroke", name: string): string {
  if (name === "none") return `${attr}="none"`;
  const value = FIGURE_COLOURS[name as keyof typeof FIGURE_COLOURS];
  const m = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(value);
  if (m) {
    const hex = [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("");
    return `${attr}="#${hex}" ${attr}-opacity="${m[4]}"`;
  }
  return `${attr}="${value}"`;
}

function prim(p: Prim, font: string): string {
  switch (p.k) {
    case "line": {
      const dash = p.dash ? ` stroke-dasharray="${esc(p.dash)}"` : "";
      return `<line x1="${p.x1}" y1="${p.y1}" x2="${p.x2}" y2="${p.y2}" ${paint("stroke", p.tone)} stroke-width="${p.w}"${dash}/>`;
    }
    case "rect": {
      const dash = p.dash ? ` stroke-dasharray="${esc(p.dash)}"` : "";
      const stroke = p.stroke === "none" ? 'stroke="none"' : `${paint("stroke", p.stroke)} stroke-width="1.5"`;
      return `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="${p.r}" ${paint("fill", p.fill)} ${stroke}${dash}/>`;
    }
    case "circle": {
      const stroke = p.stroke === "none" ? 'stroke="none"' : `${paint("stroke", p.stroke)} stroke-width="1.5"`;
      return `<circle cx="${p.cx}" cy="${p.cy}" r="${p.r}" ${paint("fill", p.fill)} ${stroke}/>`;
    }
    case "text":
      return `<text x="${p.x}" y="${p.y}" font-family="${esc(font)}" font-size="${p.size}" text-anchor="${p.anchor}" ${paint("fill", p.tone)}>${esc(p.s)}</text>`;
    case "path":
      return `<path d="${esc(p.d)}" fill="none" ${paint("stroke", p.tone)} stroke-width="${p.w}" stroke-linecap="round"/>`;
  }
}

/** A standalone SVG document: explicit size, viewBox, inline attributes only. */
export function figureToSvg(m: FigureModel, o: { fontFamily?: string; title?: string } = {}): string {
  const font = o.fontFamily ?? DEFAULT_FONT;
  const title = o.title ?? "Quantum circuit";
  const body = m.prims.map((p) => prim(p, font)).join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${m.width}" height="${m.height}" viewBox="0 0 ${m.width} ${m.height}" role="img">` +
    `<title>${esc(title)}</title>${body}</svg>`
  );
}
