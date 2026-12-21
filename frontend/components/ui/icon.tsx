import type { ReactNode } from "react";

export type IconName =
  | "play" | "stop" | "plus" | "minus" | "x" | "check" | "chevron-right" | "chevron-left"
  | "chevron-down" | "search" | "sparkles" | "message" | "code" | "circuit" | "book" | "trophy" | "chart"
  | "users" | "log-out" | "copy" | "download" | "upload" | "undo" | "redo" | "trash" | "menu"
  | "panel-left" | "panel-right" | "panel-bottom" | "alert" | "info" | "external" | "command"
  | "bolt" | "refresh" | "flask" | "grip" | "send"
  | "share" | "link" | "image" | "comment" | "calendar" | "target" | "map" | "moon" | "file";

const PATHS: Record<IconName, ReactNode> = {
  play: <path d="M7 5l12 7-12 7z" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="1.5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  "chevron-right": <path d="M9 6l6 6-6 6" />,
  "chevron-left": <path d="M15 6l-6 6 6 6" />,
  "chevron-down": <path d="M6 9l6 6 6-6" />,
  search: (<><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>),
  message: <path d="M5.5 5h13A1.5 1.5 0 0120 6.5v8a1.5 1.5 0 01-1.5 1.5H11l-4.5 3.5V16h-1A1.5 1.5 0 014 14.5v-8A1.5 1.5 0 015.5 5z" />,
  sparkles: <path d="M5.5 5h13A1.5 1.5 0 0120 6.5v8a1.5 1.5 0 01-1.5 1.5H11l-4.5 3.5V16h-1A1.5 1.5 0 014 14.5v-8A1.5 1.5 0 015.5 5z" />,
  code: <path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5M13.5 5l-3 14" />,
  circuit: (<><path d="M3 8h5M16 8h5M3 16h5M16 16h5" /><rect x="8" y="5.5" width="8" height="5" rx="1.5" /><rect x="8" y="13.5" width="8" height="5" rx="1.5" /></>),
  book: (<><path d="M4 5.5A1.5 1.5 0 015.5 4H11v15H5.5A1.5 1.5 0 004 20.5z" /><path d="M20 5.5A1.5 1.5 0 0018.5 4H13v15h5.5a1.5 1.5 0 011.5 1.5z" /></>),
  trophy: (<><path d="M8 4h8v5a4 4 0 01-8 0z" /><path d="M8 6H5v1.5A3 3 0 008 10.5M16 6h3v1.5a3 3 0 01-3 3M12 13v4M8.5 20h7M10 17h4" /></>),
  chart: <path d="M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6" />,
  users: (<><circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 19.5c0-3.3 2.9-5.5 6.5-5.5s6.5 2.2 6.5 5.5" /><path d="M16 5.2a3.5 3.5 0 010 6.6M18 14.4c2 .7 3.5 2.3 3.5 5.1" /></>),
  "log-out": <path d="M10 4H5.5A1.5 1.5 0 004 5.5v13A1.5 1.5 0 005.5 20H10M15 8l4 4-4 4M19 12H9" />,
  copy: (<><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 012-2h9" /></>),
  download: <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14" />,
  upload: <path d="M12 16V5M7.5 9.5L12 5l4.5 4.5M5 20h14" />,
  undo: <path d="M9 7L4.5 11.5 9 16M5 11.5h9a5.5 5.5 0 010 11" />,
  redo: <path d="M15 7l4.5 4.5L15 16M19 11.5h-9a5.5 5.5 0 000 11" />,
  trash: <path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  "panel-left": (<><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M9.5 4.5v15" /></>),
  "panel-right": (<><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M14.5 4.5v15" /></>),
  "panel-bottom": (<><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M3.5 14.5h17" /></>),
  alert: (<><path d="M12 4l9 16H3z" /><path d="M12 10v4.5M12 17.5v.01" /></>),
  info: (<><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8v.01" /></>),
  external: <path d="M14 4h6v6M20 4l-9 9M18 14v4.5a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 014 18.5v-11A1.5 1.5 0 015.5 6H10" />,
  command: <path d="M9 9V6.5A2.5 2.5 0 106.5 9H9zm0 0h6m-6 0v6m6-6V6.5A2.5 2.5 0 1117.5 9H15zm0 0v6m0 0H9m6 0h2.5A2.5 2.5 0 1115 17.5V15zm-6 0H6.5A2.5 2.5 0 109 17.5V15z" />,
  bolt: <path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" />,
  refresh: <path d="M19.5 12a7.5 7.5 0 11-2.2-5.3M19.5 4.5v4h-4" />,
  flask: <path d="M9.5 4h5M10 4v5.5L5 18.5A1.5 1.5 0 006.3 20.7h11.4A1.5 1.5 0 0019 18.5l-5-9V4M7.5 15h9" />,
  grip: (<><circle cx="9" cy="6" r=".5" /><circle cx="15" cy="6" r=".5" /><circle cx="9" cy="12" r=".5" /><circle cx="15" cy="12" r=".5" /><circle cx="9" cy="18" r=".5" /><circle cx="15" cy="18" r=".5" /></>),
  send: <path d="M20.5 3.5L10 14M20.5 3.5L14 20.5l-4-6.5-6.5-4z" />,
  share: (<><circle cx="6.5" cy="12" r="2.5" /><circle cx="17.5" cy="6" r="2.5" /><circle cx="17.5" cy="18" r="2.5" /><path d="M8.7 10.8l6.6-3.6M8.7 13.2l6.6 3.6" /></>),
  link: <path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" />,
  image: (<><rect x="4" y="5" width="16" height="14" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="M20 16l-4.5-4.5L7 19" /></>),
  comment: <path d="M5.5 5h13A1.5 1.5 0 0120 6.5v9a1.5 1.5 0 01-1.5 1.5H9l-4 3v-3h0A1.5 1.5 0 014 15.5v-9A1.5 1.5 0 015.5 5zM8 10h8M8 13h5" />,
  calendar: (<><rect x="4" y="5.5" width="16" height="14.5" rx="2" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></>),
  target: (<><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r=".5" /></>),
  map: <path d="M4 6.5l5-2 6 2 5-2v13l-5 2-6-2-5 2zM9 4.5v13M15 6.5v13" />,
  moon: <path d="M19.5 14.5A8 8 0 019.5 4.5a8 8 0 1010 10z" />,
  file: <path d="M6.5 3.5H14l4.5 4.5v11A1.5 1.5 0 0117 20.5H6.5A1.5 1.5 0 015 19V5a1.5 1.5 0 011.5-1.5zM14 3.5V8h4.5M8.5 13h7M8.5 16.5h5" />,
};

export function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {PATHS[name]}
    </svg>
  );
}
