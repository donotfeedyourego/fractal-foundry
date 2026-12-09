"use client";
import { PageHeader } from "@/components/ui";
import { CustomerForm } from "@/components/CustomerForm";
import { NotFound, Page } from "@/components/Page";
import { useParam, useRecord } from "@/lib/hooks";
import type { Customer } from "@/lib/types";

function Inner() {
  const id = useParam("id");
  const c = useRecord<Customer>("customers", id);
  if (c === undefined) return null;
  if (!c || c.deleted_at) return <NotFound what="customer" />;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Edit customer" subtitle={c.ref_no} back={`/customers/view/?id=${c.id}`} />
      <CustomerForm initial={c} />
    </div>
  );
}
export default function EditCustomerPage() {
  return <Page><Inner /></Page>;
}
