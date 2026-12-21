"use client";

import { cloneElement, useId } from "react";
import type { ReactElement } from "react";
import { cn } from "@/lib/ui/cn";

const SIDE = {
  top: "bottom-full left-1/2 -translate-x-1/2 mb-1.5",
  bottom: "top-full left-1/2 -translate-x-1/2 mt-1.5",
  left: "right-full top-1/2 -translate-y-1/2 mr-1.5",
  right: "left-full top-1/2 -translate-y-1/2 ml-1.5",
} as const;

export function Tooltip({
  content,
  side = "top",
  children,
}: {
  content: string;
  side?: keyof typeof SIDE;
  children: ReactElement<{ "aria-describedby"?: string }>;
}) {
  const id = useId();
  return (
    <span className="group/tip relative inline-flex">
      {cloneElement(children, {
        "aria-describedby": children.props["aria-describedby"]
          ? `${children.props["aria-describedby"]} ${id}`
          : id,
      })}
      <span
        id={id}
        role="tooltip"
        className={cn(
          "pointer-events-none absolute z-50 whitespace-nowrap rounded-sm border border-line-strong bg-card px-2 py-1 text-meta text-ink shadow-sm opacity-0 transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100",
          SIDE[side],
        )}
      >
        {content}
      </span>
    </span>
  );
}
