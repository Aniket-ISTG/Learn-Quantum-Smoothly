"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icon";
import { IconButton } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { useMe } from "@/lib/api/use-resource";
import { toggleTutor, useTutorDock } from "@/lib/ai/tutor-context";
import { openPalette } from "@/lib/shell/palette-store";
import { cn } from "@/lib/ui/cn";
import { NAV } from "./nav";
import { UserMenu } from "./user-menu";

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function TopBar() {
  const pathname = usePathname() ?? "";
  const { role } = useMe();
  const dock = useTutorDock();
  const [menuOpen, setMenuOpen] = useState(false);
  const items = NAV.filter((n) => !n.instructorOnly || role === "instructor");

  return (
    <header className="surface-glass flex h-12 shrink-0 items-center gap-3 border-b border-line bg-bg/80 px-4">
      <IconButton
        icon="menu"
        label="Open navigation"
        size="sm"
        className="md:hidden"
        onClick={() => setMenuOpen(true)}
      />
      <Link href="/" className="flex items-center gap-2 text-body font-semibold text-fg">
        <span aria-hidden="true" className="font-mono text-accent">|ψ⟩</span>
        Qubit Lab
      </Link>
      <nav aria-label="Main" className="ml-4 hidden h-full items-stretch gap-5 md:flex">
        {items.map((n) => {
          const active = isActive(pathname, n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex items-center border-b-2 text-small transition-colors duration-150",
                active ? "border-accent text-fg" : "border-transparent text-fg-muted hover:text-fg",
              )}
            >
              {n.label}
            </Link>
          );
        })}
      </nav>
      <div className="ml-auto flex items-center gap-2">
        <button
          type="button"
          onClick={openPalette}
          aria-label="Open command palette"
          className="hidden h-8 items-center gap-2 rounded-sm border border-line px-2.5 text-small text-fg-muted hover:border-line-strong hover:text-fg sm:inline-flex"
        >
          <Icon name="search" />
          Search
          <Kbd>⌘K</Kbd>
        </button>
        <IconButton icon="search" label="Open command palette" size="sm" className="sm:hidden" onClick={openPalette} />
        <IconButton
          icon="sparkles"
          label="Toggle AI tutor"
          size="sm"
          active={dock.open}
          onClick={toggleTutor}
        />
        <UserMenu />
      </div>
      <Dialog open={menuOpen} onClose={() => setMenuOpen(false)} title="Navigation" size="sm">
        <ul className="flex flex-col gap-1">
          {items.map((n) => (
            <li key={n.href}>
              <Link
                href={n.href}
                onClick={() => setMenuOpen(false)}
                aria-current={isActive(pathname, n.href) ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center gap-3 rounded-sm px-3 text-body hover:bg-bg-sunken",
                  isActive(pathname, n.href) ? "text-fg" : "text-fg-muted",
                )}
              >
                <Icon name={n.icon} />
                {n.label}
              </Link>
            </li>
          ))}
        </ul>
      </Dialog>
    </header>
  );
}
