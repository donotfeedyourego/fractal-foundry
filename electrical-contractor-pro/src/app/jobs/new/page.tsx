"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { PageHeader } from "@/components/ui";
import { JobForm } from "@/components/JobForm";
import { Page } from "@/components/Page";
import { db } from "@/lib/db";
import { blankJob } from "@/lib/repo";
import { loadSettings } from "@/lib/settings";
import { useParam } from "@/lib/hooks";
import { JOB_STATUSES, JOB_TYPES, type JobStatus, type JobType } from "@/lib/types";

function Inner() {
  const customerId = useParam("customerId");
  const vehicleId = useParam("vehicleId");
  const type = useParam("type");
  const status = useParam("status");
  const date = useParam("date");
  const draft = useLiveQuery(async () => {
    const s = await loadSettings();
    const c = customerId ? await db.customers.get(customerId) : undefined;
    const d = blankJob(s, c);
    if (vehicleId) d.vehicle_id = vehicleId;
    if (type && (JOB_TYPES as readonly string[]).includes(type)) d.job_type = type as JobType;
    if (status && (JOB_STATUSES as readonly string[]).includes(status)) d.status = status as JobStatus;
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      d.scheduled_date = date;
      if (!status) d.status = "Scheduled";
    }
    if (d.job_type === "Maintenance" && !d.title) d.title = "Scheduled maintenance";
    return d;
  }, [customerId, vehicleId, type, status, date]);
  if (!draft) return null;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={draft.job_type === "Maintenance" ? "Schedule maintenance" : draft.status === "Scheduled" ? "Schedule appointment" : "New job"} back />
      <JobForm initial={draft} />
    </div>
  );
}
export default function NewJobPage() {
  return <Page><Inner /></Page>;
}
