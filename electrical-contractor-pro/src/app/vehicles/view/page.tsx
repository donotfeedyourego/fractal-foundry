"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, EmptyState, KV, LinkButton, List, ListRow, PageHeader, useToast } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { AttachmentSection } from "@/components/Attachments";
import { NotFound, Page } from "@/components/Page";
import { useAll, useParam, useRecord } from "@/lib/hooks";
import { fmtDate, fmtQty } from "@/lib/format";
import { softDelete } from "@/lib/repo";
import type { Customer, Job, Vehicle } from "@/lib/types";

function Inner() {
  const id = useParam("id");
  const router = useRouter();
  const toast = useToast();
  const v = useRecord<Vehicle>("vehicles", id);
  const c = useRecord<Customer>("customers", v?.customer_id);
  const jobs = (useAll<Job>("jobs") || []).filter((j) => j.vehicle_id === id).sort((a, b) => (b.completion_date || b.date_received).localeCompare(a.completion_date || a.date_received));
  if (v === undefined) return null;
  if (!v || v.deleted_at) return <NotFound what="vehicle" />;
  return (
    <div>
      <PageHeader
        title={v.registration}
        subtitle={<Link className="text-electric-600" href={`/customers/view/?id=${v.customer_id}`}>{c?.name}</Link>}
        back={`/customers/view/?id=${v.customer_id}`}
        actions={
          <Link href={`/vehicles/edit/?id=${v.id}`} aria-label="Edit vehicle" className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-300 bg-white">
            <Icon name="edit" />
          </Link>
        }
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Vehicle">
          <dl className="divide-y divide-slate-100">
            <KV label="Fleet number">{v.fleet_number}</KV>
            <KV label="Make / model">{[v.make, v.model].filter(Boolean).join(" ")}</KV>
            <KV label="VIN">{v.vin}</KV>
            <KV label="Odometer">{v.odometer ? `${v.odometer} km` : undefined}</KV>
            <KV label="Notes">{v.notes}</KV>
          </dl>
          <LinkButton href={`/jobs/new/?customerId=${v.customer_id}&vehicleId=${v.id}`} icon="plus" className="mt-3 w-full">
            New job for this bus
          </LinkButton>
        </Card>
        <Card title="Photos">
          <AttachmentSection entityType="vehicle" entityId={v.id} kind="photo" title="Vehicle photos" />
        </Card>
      </div>
      <h2 className="mb-2 mt-6 text-lg font-bold text-navy-900">Electrical maintenance history</h2>
      {jobs.length === 0 ? (
        <EmptyState icon="bus" title="No work recorded on this vehicle yet" />
      ) : (
        <List>
          {jobs.map((j) => (
            <ListRow
              key={j.id}
              href={`/jobs/view/?id=${j.id}`}
              title={j.title}
              subtitle={[j.job_number, fmtDate(j.completion_date || j.date_received), j.fault_reported && `Fault: ${j.fault_reported}`, j.labour_hours ? `${fmtQty(j.labour_hours)} h` : ""]
                .filter(Boolean)
                .join(" · ")}
              right={<Badge>{j.status}</Badge>}
            />
          ))}
        </List>
      )}
      <Button
        variant="danger"
        icon="trash"
        className="mt-6 w-full"
        onClick={async () => {
          if (jobs.length) return toast("This vehicle has job history and cannot be deleted.", "error");
          if (!confirm("Delete this vehicle?")) return;
          await softDelete("vehicles", v.id);
          router.replace(`/customers/view/?id=${v.customer_id}`);
        }}
      >
        Delete vehicle
      </Button>
    </div>
  );
}
export default function VehicleViewPage() {
  return <Page><Inner /></Page>;
}
