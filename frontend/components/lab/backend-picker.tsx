"use client";

import { api } from "@/lib/api";
import type { BackendId, BackendsResponse } from "@/lib/api/types";
import { useResource } from "@/lib/api/use-resource";
import { Select } from "@/components/ui/field";
import { cn } from "@/lib/ui/cn";

export function useBackends() {
  return useResource<BackendsResponse>("run-backends", () => api.run.backends());
}

interface CommonProps {
  backends: BackendsResponse | null;
  deviceId?: string;
  onDeviceChange?(id: string): void;
  className?: string;
}

export type BackendPickerProps = CommonProps &
  (
    | { mode: "single"; value: BackendId | BackendId[]; onChange(v: BackendId): void }
    | { mode: "multi"; value: BackendId | BackendId[]; onChange(v: BackendId[]): void }
  );

export function BackendPicker(props: BackendPickerProps) {
  const { backends, deviceId, onDeviceChange, className } = props;
  const selected = Array.isArray(props.value) ? props.value : [props.value];
  const items = backends?.backends ?? [];
  const qbraid = items.find((b) => b.id === "qbraid");
  const showDevices = !!qbraid && qbraid.available && selected.includes("qbraid") && qbraid.devices.length > 0;

  const noQbraidDevice =
    !!qbraid && qbraid.available && selected.includes("qbraid") && qbraid.devices.length === 0;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {props.mode === "single" ? (
        <Select
          aria-label="Backend"
          value={selected[0] ?? ""}
          onChange={(e) => props.onChange(e.target.value as BackendId)}
          disabled={!backends}
        >
          {items.map((b) => (
            <option key={b.id} value={b.id} disabled={!b.available}>
              {b.label}
              {!b.available && b.reason ? ` (${b.reason})` : ""}
            </option>
          ))}
        </Select>
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Backends</legend>
          {items.map((b) => {
            const checked = selected.includes(b.id);
            const id = `backend-pick-${b.id}`;
            return (
              <label
                key={b.id}
                htmlFor={id}
                className={cn("flex items-start gap-2 text-small", b.available ? "text-ink" : "text-ink-3")}
              >
                <input
                  id={id}
                  type="checkbox"
                  className="mt-1 accent-accent"
                  checked={checked}
                  disabled={!b.available}
                  onChange={() =>
                    props.onChange(checked ? selected.filter((s) => s !== b.id) : [...selected, b.id])
                  }
                />
                <span>
                  {b.label}
                  {!b.available && b.reason && <span className="block text-meta text-ink-3">{b.reason}</span>}
                </span>
              </label>
            );
          })}
        </fieldset>
      )}
      {showDevices && qbraid && (
        <Select
          aria-label="qBraid device"
          value={deviceId ?? ""}
          onChange={(e) => onDeviceChange?.(e.target.value)}
        >
          <option value="">Choose a device</option>
          {qbraid.devices.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
      )}
      {noQbraidDevice && (
        <p role="status" className="text-meta text-warning">
          No qBraid simulator is available right now
        </p>
      )}
    </div>
  );
}
