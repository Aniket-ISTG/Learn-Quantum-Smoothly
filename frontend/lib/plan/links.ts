import { lessonHref } from "../../content/curriculum";
import type { PlanItem } from "../api/types";

/** Where a plan item sends the learner. Review and practice items have no page of their own. */
export function planItemHref(item: PlanItem): string {
  switch (item.kind) {
    case "lesson":
      return lessonHref(item.ref);
    case "quiz":
      return `/learn/${item.ref}/quiz`;
    case "challenge":
      return `/challenges/${item.ref}`;
    case "review":
    case "practice":
      return "/dashboard#reviews";
  }
}
