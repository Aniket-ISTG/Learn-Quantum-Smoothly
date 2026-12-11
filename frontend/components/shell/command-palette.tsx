"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icon";
import type { IconName } from "@/components/ui/icon";
import { useMe } from "@/lib/api/use-resource";
import { openTutor, toggleTutor } from "@/lib/ai/tutor-context";
import { closePalette, togglePalette, usePaletteOpen } from "@/lib/shell/palette-store";
import { LESSON_OUTLINE, TRACKS, lessonHref } from "@/content/curriculum";
import { cn } from "@/lib/ui/cn";
import { NAV } from "./nav";

const MAX_PER_GROUP = 8;

interface Item {
  id: string;
  label: string;
  icon: IconName;
  run(): void;
}

interface Group {
  id: string;
  label: string;
  items: Item[];
}

function filterItems(items: Item[], query: string): Item[] {
  const q = query.trim().toLowerCase();
  const hits = q ? items.filter((i) => i.label.toLowerCase().includes(q)) : items;
  return hits.slice(0, MAX_PER_GROUP);
}

function PaletteBody() {
  const router = useRouter();
  const { role } = useMe();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  useEffect(() => {
    const t = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(t);
  }, []);

  const groups = useMemo<Group[]>(() => {
    const go = (href: string) => () => {
      closePalette();
      router.push(href);
    };
    const navigate: Item[] = NAV.filter((n) => !n.instructorOnly || role === "instructor").map((n) => ({
      id: `nav-${n.href}`,
      label: n.label,
      icon: n.icon,
      run: go(n.href),
    }));
    const trackTitle = new Map(TRACKS.map((t) => [t.id, t.title]));
    const lessons: Item[] = LESSON_OUTLINE.map((l) => ({
      id: `lesson-${l.id}`,
      label: `${trackTitle.get(l.trackId) ?? l.trackId} · ${l.title}`,
      icon: "book",
      run: go(lessonHref(l.id)),
    }));
    const actions: Item[] = [
      {
        id: "act-ask",
        label: "Ask tutor",
        icon: "message",
        run: () => {
          closePalette();
          openTutor();
        },
      },
      {
        id: "act-explain",
        label: "Explain current circuit",
        icon: "circuit",
        run: () => {
          closePalette();
          openTutor({ mode: "explain" });
        },
      },
      { id: "act-new", label: "New circuit", icon: "plus", run: go("/lab#new") },
    ];
    return [
      { id: "navigate", label: "Navigate", items: filterItems(navigate, query) },
      { id: "lessons", label: "Lessons", items: filterItems(lessons, query) },
      { id: "actions", label: "Actions", items: filterItems(actions, query) },
    ].filter((g) => g.items.length > 0);
  }, [query, role, router]);

  const flat = groups.flatMap((g) => g.items);
  const current = Math.min(active, Math.max(flat.length - 1, 0));
  const optionId = (item: Item) => `${listId}-${item.id}`;

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (flat.length) setActive((current + 1) % flat.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (flat.length) setActive((current - 1 + flat.length) % flat.length);
    } else if (e.key === "Home") {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActive(Math.max(flat.length - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      flat[current]?.run();
    }
  }

  return (
    <div>
      <div className="flex items-center gap-2 rounded-md border border-line bg-raised px-3">
        <Icon name="search" className="text-ink-3" />
        <input
          ref={inputRef}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={flat[current] ? optionId(flat[current]) : undefined}
          aria-autocomplete="list"
          aria-label="Search commands and lessons"
          placeholder="Search pages, lessons, actions"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="h-9 w-full bg-transparent text-body text-ink outline-none placeholder:text-ink-3"
        />
      </div>
      <div id={listId} role="listbox" aria-label="Results" className="mt-3 max-h-[50dvh] overflow-y-auto rounded-lg bg-card">
        {flat.length === 0 && (
          <p role="status" className="px-2 py-6 text-center text-small text-ink-2">
            No results
          </p>
        )}
        {groups.map((g) => (
          <div key={g.id} role="group" aria-labelledby={`${listId}-g-${g.id}`} className="mb-2 transition-opacity duration-[180ms]">
            <div id={`${listId}-g-${g.id}`} className="px-2 py-1 text-small text-ink-2">
              {g.label}
            </div>
            {g.items.map((item) => {
              const selected = flat[current] === item;
              return (
                <div
                  key={item.id}
                  id={optionId(item)}
                  role="option"
                  aria-selected={selected}
                  onMouseMove={() => setActive(flat.indexOf(item))}
                  onClick={() => item.run()}
                  className={cn(
                    "flex h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-body transition-colors duration-150",
                    selected ? "bg-accent-soft text-ink" : "text-ink-2",
                  )}
                >
                  <Icon name={item.icon} className={selected ? "text-accent-ink" : undefined} />
                  <span className="truncate">{item.label}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CommandPalette() {
  const open = usePaletteOpen();

  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229) return;
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      const key = e.key.toLowerCase();
      if (key === "k") {
        e.preventDefault();
        togglePalette();
      } else if (key === "i") {
        e.preventDefault();
        toggleTutor();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <Dialog open={open} onClose={closePalette} title="Command palette" size="md">
      {open && <PaletteBody />}
    </Dialog>
  );
}
