import type { IconName } from "@/components/ui/icon";

export const NAV: { href: string; label: string; icon: IconName; instructorOnly?: boolean }[] = [
  { href: "/learn", label: "Learn", icon: "book" },
  { href: "/lab", label: "Lab", icon: "circuit" },
  { href: "/code", label: "Code", icon: "code" },
  { href: "/challenges", label: "Challenges", icon: "trophy" },
  { href: "/dashboard", label: "Dashboard", icon: "chart" },
  { href: "/instructor", label: "Instructor", icon: "users", instructorOnly: true },
];
