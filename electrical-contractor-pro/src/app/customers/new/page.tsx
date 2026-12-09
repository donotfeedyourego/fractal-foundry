"use client";
import { PageHeader } from "@/components/ui";
import { CustomerForm } from "@/components/CustomerForm";

export default function NewCustomerPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="New customer" back="/customers/" />
      <CustomerForm />
    </div>
  );
}
