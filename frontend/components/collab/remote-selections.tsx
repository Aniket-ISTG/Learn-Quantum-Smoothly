"use client";

import { useEffect, useState } from "react";
import type { RefObject } from "react";
import { PEER_COLOURS } from "@/lib/collab/types";
import type { Peer } from "@/lib/collab/types";

interface Box {
  key: string;
  name: string;
  colour: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function RemoteSelections({
  containerRef,
  peers,
  revision,
}: {
  containerRef: RefObject<HTMLElement | null>;
  peers: Peer[];
  revision: number;
}) {
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null);
  const [boxes, setBoxes] = useState<Box[]>([]);

  useEffect(() => {
    const container = containerRef.current;
    if (!overlay || !container) return;

    function measure() {
      if (!container || !overlay) return;
      const origin = overlay.getBoundingClientRect();
      const next: Box[] = [];
      for (const p of peers) {
        if (!p.selection) continue;
        const cell = container.querySelector<HTMLElement>(
          `[data-cell-col="${p.selection.col}"][data-cell-wire="${p.selection.wire}"]`,
        );
        if (!cell) continue;
        const r = cell.getBoundingClientRect();
        next.push({
          key: p.userId,
          name: p.name,
          colour: PEER_COLOURS[p.colour % PEER_COLOURS.length],
          x: r.left - origin.left,
          y: r.top - origin.top,
          w: r.width,
          h: r.height,
        });
      }
      setBoxes(next);
    }

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    window.addEventListener("resize", measure);
    container.addEventListener("scroll", measure, true);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
      container.removeEventListener("scroll", measure, true);
    };
    // revision is a trigger: the grid may have changed under the same peers
  }, [overlay, containerRef, peers, revision]);

  return (
    <div ref={setOverlay} aria-hidden="true" className="pointer-events-none absolute inset-0 z-40">
      {boxes.map((b) => (
        <div
          key={b.key}
          className="absolute rounded-sm"
          style={{
            left: b.x,
            top: b.y,
            width: b.w,
            height: b.h,
            outline: `2px solid ${b.colour}`,
            outlineOffset: -1,
          }}
        >
          <span
            className="absolute bottom-full left-0 mb-0.5 max-w-32 truncate rounded-sm px-1 text-meta text-card"
            style={{ backgroundColor: b.colour }}
          >
            {b.name}
          </span>
        </div>
      ))}
    </div>
  );
}
