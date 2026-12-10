import type { HTMLAttributes } from "react";
import { cn } from "@/lib/ui/cn";

export function Card({
  interactive = false,
  className,
  children,
  ...rest
}: { interactive?: boolean } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-md border border-line bg-bg-raised p-4",
        interactive &&
          "transition-colors duration-150 ease-out hover:border-line-strong hover:bg-bg-raised cursor-pointer",
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}
