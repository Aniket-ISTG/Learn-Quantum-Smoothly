"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icon";
import { Button, IconButton } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Wordmark } from "@/components/ui/wordmark";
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
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-card px-4">
      <IconButton
        icon="menu"
        label="Open navigation"
        size="sm"
        className="md:hidden"
        onClick={() => setMenuOpen(true)}
      />
      <Link href="/" aria-label="qMentor home" className="flex items-center">
        <Wordmark />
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
                "inline-flex items-center border-b-2 text-body transition-colors duration-150",
                active ? "border-accent text-ink" : "border-transparent text-ink-2 hover:text-ink",
              )}
            >
              {n.label}
            </Link>
          );
        })}
      </nav>
      <div className="ml-auto flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          icon="search"
          onClick={openPalette}
          aria-label="Open command palette"
          className="hidden sm:inline-flex"
        >
          Search
          <Kbd>⌘K</Kbd>
        </Button>
        <IconButton icon="search" label="Open command palette" size="sm" className="sm:hidden" onClick={openPalette} />
        <IconButton
          icon="message"
          label="Tutor"
          size="sm"
          active={dock.open}
          onClick={toggleTutor}
        />
        <UserMenu />
      </div>
      <Dialog open={menuOpen} onClose={() => setMenuOpen(false)} title="Navigation" size="sm">
        <ul className="flex flex-col gap-0.5">
          {items.map((n) => (
            <li key={n.href}>
              <Link
                href={n.href}
                onClick={() => setMenuOpen(false)}
                aria-current={isActive(pathname, n.href) ? "page" : undefined}
                className={cn(
                  "flex h-9 items-center gap-2 rounded-md px-3 text-body transition-colors duration-150 hover:bg-raised",
                  isActive(pathname, n.href) ? "bg-accent-soft text-ink" : "text-ink-2",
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
