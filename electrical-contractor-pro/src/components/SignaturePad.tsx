"use client";
import { useEffect, useRef, useState } from "react";
import { Button, Field, Modal, TextInput } from "./ui";

/** Captures a finger/stylus signature and the signer's name. */
export function SignatureModal({
  open,
  onClose,
  onSave,
  title = "Customer signature",
  statement,
  defaultName = "",
}: {
  open: boolean;
  onClose: () => void;
  onSave: (r: { name: string; blob: Blob }) => Promise<void> | void;
  title?: string;
  statement: string;
  defaultName?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [empty, setEmpty] = useState(true);
  const [name, setName] = useState(defaultName);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setEmpty(true);
    setName(defaultName);
    const c = canvas.current;
    if (!c) return;
    const ratio = window.devicePixelRatio || 1;
    const rect = c.getBoundingClientRect();
    c.width = rect.width * ratio;
    c.height = rect.height * ratio;
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f1b33";
  }, [open, defaultName]);

  const pos = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    canvas.current!.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = pos(e);
    const ctx = canvas.current!.getContext("2d")!;
    ctx.beginPath();
    ctx.arc(last.current.x, last.current.y, 1.2, 0, Math.PI * 2);
    ctx.fillStyle = "#0f1b33";
    ctx.fill();
    setEmpty(false);
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    const p = pos(e);
    const ctx = canvas.current!.getContext("2d")!;
    ctx.beginPath();
    ctx.moveTo(last.current!.x, last.current!.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  };
  const up = () => {
    drawing.current = false;
  };
  const clear = () => {
    const c = canvas.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setEmpty(true);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={clear}>
            Clear
          </Button>
          <Button
            className="flex-1"
            busy={busy}
            disabled={empty || !name.trim()}
            onClick={async () => {
              setBusy(true);
              const blob = await new Promise<Blob | null>((res) => canvas.current!.toBlob(res, "image/png"));
              if (blob) await onSave({ name: name.trim(), blob });
              setBusy(false);
            }}
          >
            Save signature
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-600">{statement}</p>
      <Field label="Signed by (full name)" htmlFor="signer">
        <TextInput id="signer" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      </Field>
      <div className="mt-3 text-sm font-medium text-slate-700">Sign below</div>
      <canvas
        ref={canvas}
        data-testid="signature-canvas"
        className="mt-1 h-48 w-full touch-none rounded-2xl border-2 border-dashed border-slate-300 bg-[#fbf8f4]"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
      />
      <p className="mt-2 text-xs text-slate-500">
        The date and time are recorded with the signature. A captured signature is a record of acknowledgement; it may not meet every legal requirement for an
        advanced electronic signature.
      </p>
    </Modal>
  );
}
