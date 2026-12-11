"use client";

import { Group, Panel, Separator, useDefaultLayout, usePanelRef } from "react-resizable-panels";
import type { LayoutStorage, PanelImperativeHandle } from "react-resizable-panels";
import type { ReactNode, RefObject } from "react";
import { cn } from "@/lib/ui/cn";

export { usePanelRef };

const safeStorage: LayoutStorage = {
  getItem(key) {
    try {
      return typeof window === "undefined" ? null : window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      if (typeof window !== "undefined") window.localStorage.setItem(key, value);
    } catch {
      /* storage unavailable: layout just won't persist */
    }
  },
};

export function ResizableGroup({
  id,
  orientation,
  className,
  children,
}: {
  id: string;
  orientation: "horizontal" | "vertical";
  className?: string;
  children: ReactNode;
}) {
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id,
    storage: safeStorage,
    onlySaveAfterUserInteractions: true,
  });
  return (
    <Group
      id={id}
      orientation={orientation}
      defaultLayout={defaultLayout}
      onLayoutChanged={onLayoutChanged}
      className={cn("h-full w-full", className)}
    >
      {children}
    </Group>
  );
}

export function ResizablePanel({
  id,
  defaultSize,
  minSize,
  maxSize,
  unit = "%",
  collapsible,
  panelRef,
  className,
  children,
}: {
  id: string;
  defaultSize: number;
  minSize?: number;
  maxSize?: number;
  unit?: "%" | "px";
  collapsible?: boolean;
  panelRef?: RefObject<PanelImperativeHandle | null>;
  className?: string;
  children: ReactNode;
}) {
  const size = (n: number) => (unit === "px" ? n : `${n}%`);
  return (
    <Panel
      id={id}
      defaultSize={size(defaultSize)}
      minSize={minSize === undefined ? undefined : size(minSize)}
      maxSize={maxSize === undefined ? undefined : size(maxSize)}
      collapsible={collapsible}
      panelRef={panelRef}
      className={className}
    >
      {children}
    </Panel>
  );
}

export function ResizeHandle({ label }: { label: string }) {
  return (
    <Separator
      aria-label={label}
      className={cn(
        "group relative flex shrink-0 items-center justify-center bg-line outline-none",
        "aria-[orientation=vertical]:w-px aria-[orientation=horizontal]:h-px",
        "data-[separator=hover]:bg-accent data-[separator=active]:bg-accent",
        "focus-visible:bg-accent",
      )}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 -inset-x-1 min-h-2 min-w-2 group-aria-[orientation=horizontal]:inset-x-0 group-aria-[orientation=horizontal]:-inset-y-1"
      />
    </Separator>
  );
}
