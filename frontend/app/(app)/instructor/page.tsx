"use client";

import { useState } from "react";
import { PageHeader, ReadingPage } from "@/components/shell/page-header";
import { ClassList } from "@/components/instructor/class-list";
import { CreateClassDialog } from "@/components/instructor/create-class-dialog";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { errorMessage } from "@/lib/api/client";
import { useMe } from "@/lib/api/use-resource";

export default function InstructorPage() {
  const me = useMe();
  const [creating, setCreating] = useState(false);
  const [version, setVersion] = useState(0);

  const isInstructor = me.role === "instructor";

  let body;
  if (me.status === "idle" || me.status === "loading") {
    body = <Skeleton className="h-40 w-full" />;
  } else if (me.status === "error") {
    body = <ErrorState message={errorMessage(me.error)} code={me.error?.code} onRetry={me.reload} />;
  } else if (!isInstructor) {
    body = (
      <EmptyState
        icon={<Icon name="users" size={24} />}
        title="Instructor access is granted by an administrator"
        description="Ask an administrator to promote your account to see classes here."
      />
    );
  } else {
    body = <ClassList version={version} onNew={() => setCreating(true)} />;
  }

  return (
    <ReadingPage>
      <PageHeader
        title="Classes"
        actions={
          isInstructor ? (
            <Button icon="plus" onClick={() => setCreating(true)}>
              New class
            </Button>
          ) : undefined
        }
      />
      {body}
      {isInstructor && (
        <CreateClassDialog
          open={creating}
          onClose={() => setCreating(false)}
          onCreated={() => setVersion((v) => v + 1)}
        />
      )}
    </ReadingPage>
  );
}
