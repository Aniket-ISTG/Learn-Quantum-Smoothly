"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";

export function CreateClassDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose(): void;
  onCreated(): void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const close = () => {
    if (busy) return;
    setName("");
    setError(undefined);
    onClose();
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setError("Class name must be 1 to 80 characters.");
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      const { class: created } = await api.classes.create(trimmed);
      toast({ title: "Class created", description: created.name, tone: "success" });
      setName("");
      onCreated();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="New class"
      description="Learners join with the code generated for this class."
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="create-class-form" loading={busy}>
            Create class
          </Button>
        </>
      }
    >
      <form id="create-class-form" onSubmit={submit}>
        <Field label="Class name" htmlFor="class-name" error={error}>
          <Input
            id="class-name"
            value={name}
            maxLength={80}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}
