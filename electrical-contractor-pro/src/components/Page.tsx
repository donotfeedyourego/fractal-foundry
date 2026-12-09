"use client";
import { Suspense, type ReactNode } from "react";

/** Pages that read ?id= etc. must render inside Suspense for static export. */
export function Page({ children }: { children: ReactNode }) {
  return <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-slate-200" />}>{children}</Suspense>;
}

export function NotFound({ what }: { what: string }) {
  return (
    <div className="card p-8 text-center text-slate-600">
      This {what} could not be found. It may have been deleted.
    </div>
  );
}
