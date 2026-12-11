import { cn } from "@/lib/ui/cn";

type CellStatus = "not-started" | "in-progress" | "mastered";

export interface HeatGridProps {
  rows: { id: string; label: string }[];
  cols: { id: string; label: string }[];
  cell(rowId: string, colId: string): { status: CellStatus; title: string };
}

const CELL: Record<CellStatus, { cls: string; text: string }> = {
  "not-started": { cls: "bg-raised border-ink/10", text: "Not started" },
  "in-progress": { cls: "bg-ink/30 border-ink/30", text: "In progress" },
  mastered: { cls: "bg-ink border-ink", text: "Mastered" },
};

export function HeatGrid({ rows, cols, cell }: HeatGridProps) {
  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-1 text-meta">
        <thead>
          <tr>
            <td />
            {cols.map((c) => (
              <th key={c.id} scope="col" className="px-1 pb-1 text-center font-mono font-normal text-ink-2">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th scope="row" className="whitespace-nowrap pr-2 text-left font-normal text-ink-2">
                {r.label}
              </th>
              {cols.map((c) => {
                const v = cell(r.id, c.id);
                const s = CELL[v.status];
                return (
                  <td key={c.id} title={v.title} className="p-0">
                    <div className={cn("h-6 min-w-6 rounded-sm border", s.cls)} />
                    <span className="sr-only">
                      {v.title}: {s.text}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
