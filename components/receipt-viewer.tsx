"use client";

import { ChevronLeft, ChevronRight, Download, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReceiptView } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";

export function ReceiptViewer({
  receipts,
  index,
  onIndex,
  onClose,
}: {
  receipts: ReceiptView[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const receipt = receipts[index];
  const [scale, setScale] = useState(1);
  const pinch = useRef<{ distance: number; scale: number } | null>(null);
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setScale(1);
  }, [receipt?.id]);

  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setScale((current) => clamp(current + (event.deltaY < 0 ? 0.15 : -0.15)));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [receipt?.id]);

  if (!receipt) return null;

  function clamp(value: number) {
    return Math.min(4, Math.max(1, Number(value.toFixed(2))));
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent title={receipt.fileName || "Receipt"} description={`${index + 1} of ${receipts.length}. Double-click the photo to zoom.`} className="w-[min(96vw,960px)]">
        <div className="mb-3 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setScale((current) => clamp(current + 0.25))} aria-label="Zoom in">
            <ZoomIn className="h-4 w-4" aria-hidden />
          </Button>
          <Button size="sm" variant="outline" onClick={() => setScale((current) => clamp(current - 0.25))} aria-label="Zoom out">
            <ZoomOut className="h-4 w-4" aria-hidden />
          </Button>
          <Button size="sm" variant="outline" onClick={() => setScale(1)}>
            Reset
          </Button>
          <a className="inline-flex h-9 items-center gap-2 rounded-md border border-line px-3 text-sm font-semibold" href={receipt.url} download={receipt.fileName || "receipt.jpg"}>
            <Download className="h-4 w-4" aria-hidden />
            Download
          </a>
          {receipts.length > 1 ? (
            <>
              <Button size="sm" variant="outline" onClick={() => onIndex((index - 1 + receipts.length) % receipts.length)} aria-label="Previous receipt">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button size="sm" variant="outline" onClick={() => onIndex((index + 1) % receipts.length)} aria-label="Next receipt">
                <ChevronRight className="h-4 w-4" />
              </Button>
            </>
          ) : null}
        </div>
        <div
          ref={frame}
          className="max-h-[65vh] overflow-auto rounded-md bg-[#1c211e]"
          onDoubleClick={() => setScale((current) => (current > 1 ? 1 : 2))}
          onTouchStart={(event) => {
            if (event.touches.length !== 2) return;
            pinch.current = { distance: touchDistance(event.touches), scale };
          }}
          onTouchMove={(event) => {
            if (event.touches.length !== 2 || !pinch.current) return;
            const next = pinch.current.scale * (touchDistance(event.touches) / pinch.current.distance);
            setScale(clamp(next));
          }}
          onTouchEnd={() => {
            pinch.current = null;
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={receipt.url}
            alt={`Receipt image ${receipt.fileName || index + 1}`}
            className="mx-auto max-h-[65vh] w-auto max-w-full origin-center"
            style={{ transform: `scale(${scale})` }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function touchDistance(touches: { item: (index: number) => { clientX: number; clientY: number } | null }): number {
  const a = touches.item(0);
  const b = touches.item(1);
  if (!a || !b) return 1;
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}
