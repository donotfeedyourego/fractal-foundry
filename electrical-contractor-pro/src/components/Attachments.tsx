"use client";
import { useRef, useState } from "react";
import { Button, Modal, SyncBadge, TextInput, useToast } from "./ui";
import { Icon } from "./Icon";
import { useAttachments, useBlobUrl } from "@/lib/hooks";
import { addAttachment, saveRecord, softDelete } from "@/lib/repo";
import { compressImage, downloadBlob } from "@/lib/files";
import { ensureBlob } from "@/lib/sync";
import { cloudEnabled } from "@/lib/supabase";
import type { Attachment, AttachmentKind, EntityType } from "@/lib/types";

const MAX_BYTES = 20 * 1024 * 1024;
const ALLOWED = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;

/** Photo / file section with camera capture. Files are kept on the device and synced. */
export function AttachmentSection({
  entityType,
  entityId,
  kind,
  title,
  accept = "image/*",
  capture = true,
  readOnly,
}: {
  entityType: EntityType;
  entityId: string;
  kind: AttachmentKind;
  title: string;
  accept?: string;
  capture?: boolean;
  readOnly?: boolean;
}) {
  const all = useAttachments(entityType, entityId);
  const items = all.filter((a) => a.kind === kind);
  const input = useRef<HTMLInputElement>(null);
  const [viewing, setViewing] = useState<Attachment | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const f of Array.from(files)) {
        const type = f.type || (f.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "");
        if (!ALLOWED.test(type)) {
          toast(`${f.name}: only photos and PDF files are allowed`, "error");
          continue;
        }
        if (f.size > MAX_BYTES) {
          toast(`${f.name} is larger than 20 MB`, "error");
          continue;
        }
        const blob = type.startsWith("image/") ? await compressImage(f) : f;
        await addAttachment({ entity_type: entityType, entity_id: entityId, kind, blob, file_name: f.name });
      }
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-700">
          {title} <span className="font-normal text-slate-400">({items.length})</span>
        </h3>
        {!readOnly && (
          <Button variant="secondary" icon={accept.includes("image") ? "camera" : "file"} className="!min-h-10 !px-3 text-sm" busy={busy} onClick={() => input.current?.click()}>
            Add
          </Button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple
        {...(capture && accept === "image/*" ? { capture: "environment" as const } : {})}
        className="hidden"
        data-testid={`upload-${kind}`}
        onChange={(e) => void onFiles(e.target.files)}
      />
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-3 py-4 text-center text-sm text-slate-400">None yet</p>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {items.map((a) => (
            <Thumb key={a.id} a={a} onClick={() => setViewing(a)} />
          ))}
        </div>
      )}
      <Viewer a={viewing} onClose={() => setViewing(null)} readOnly={readOnly} />
    </div>
  );
}

function Thumb({ a, onClick }: { a: Attachment; onClick: () => void }) {
  const url = useBlobUrl(a.mime.startsWith("image/") ? a : null);
  return (
    <button type="button" onClick={onClick} className="relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-100" aria-label={`Open ${a.file_name}`}>
      {url ? (
        <img src={url} alt={a.caption || a.file_name} className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full flex-col items-center justify-center gap-1 p-1 text-xs text-slate-500">
          <Icon name="file" />
          <span className="line-clamp-2 break-all">{a.file_name}</span>
        </span>
      )}
      {cloudEnabled && a._sync && a._sync !== "synced" && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-white" title="Pending sync" />}
    </button>
  );
}

function Viewer({ a, onClose, readOnly }: { a: Attachment | null; onClose: () => void; readOnly?: boolean }) {
  const url = useBlobUrl(a);
  const [caption, setCaption] = useState("");
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  if (a && loadedFor !== a.id) {
    setLoadedFor(a.id);
    setCaption(a.caption || "");
  }
  if (!a) return null;
  return (
    <Modal
      open
      onClose={onClose}
      title={a.file_name}
      footer={
        <>
          {!readOnly && (
            <Button
              variant="danger"
              icon="trash"
              onClick={async () => {
                if (!confirm("Delete this file?")) return;
                await softDelete("attachments", a.id);
                onClose();
              }}
            >
              Delete
            </Button>
          )}
          <Button
            variant="secondary"
            icon="download"
            onClick={async () => {
              const b = await ensureBlob(a);
              if (b) downloadBlob(b, a.file_name);
            }}
          >
            Download
          </Button>
          {!readOnly && (
            <Button
              className="flex-1"
              onClick={async () => {
                await saveRecord("attachments", { ...a, caption });
                onClose();
              }}
            >
              Save
            </Button>
          )}
        </>
      }
    >
      {url && a.mime.startsWith("image/") ? (
        <img src={url} alt={a.caption || a.file_name} className="max-h-[55vh] w-full rounded-xl object-contain" />
      ) : url ? (
        <iframe src={url} title={a.file_name} className="h-[55vh] w-full rounded-xl border" />
      ) : (
        <p className="text-sm text-slate-500">File not downloaded to this device yet. Connect to the internet to view it.</p>
      )}
      <div className="mt-3 flex items-center gap-2">
        <SyncBadge state={a._sync} />
        <span className="text-xs text-slate-500">{Math.round(a.size / 1024)} KB</span>
      </div>
      {!readOnly && <TextInput className="mt-3" placeholder="Caption (optional)" value={caption} onChange={(e) => setCaption(e.target.value)} aria-label="Caption" />}
    </Modal>
  );
}
