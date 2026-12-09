"use client";
import { PageHeader } from "@/components/ui";
import { JobForm } from "@/components/JobForm";
import { NotFound, Page } from "@/components/Page";
import { useParam, useRecord } from "@/lib/hooks";
import type { Job } from "@/lib/types";

function Inner() {
  const id = useParam("id");
  const j = useRecord<Job>("jobs", id);
  if (j === undefined) return null;
  if (!j || j.deleted_at) return <NotFound what="job" />;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Edit job" subtitle={j.job_number} back={`/jobs/view/?id=${j.id}`} />
      <JobForm initial={j} />
    </div>
  );
}
export default function EditJobPage() {
  return <Page><Inner /></Page>;
}
