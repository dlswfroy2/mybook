'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Crop, ChevronLeft, ChevronRight, Check, X } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { toBengaliNumber } from '@/lib/utils';

export interface NormalizedBox {
  ymin: number; // 0..1000
  xmin: number; // 0..1000
  ymax: number; // 0..1000
  xmax: number; // 0..1000
}

/**
 * Crops a verbatim diagram region from a high-res PDF page data URL using 0..1000 coordinates.
 */
export function cropImageByNormBox(
  pageDataUrl: string,
  box: NormalizedBox,
  paddingRatio = 0.012
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) {
        reject(new Error('ইমেজ সাইজ পাওয়া যায়নি'));
        return;
      }

      const boxW = ((box.xmax - box.xmin) / 1000) * w;
      const boxH = ((box.ymax - box.ymin) / 1000) * h;
      const padX = Math.max(4, boxW * paddingRatio);
      const padY = Math.max(4, boxH * paddingRatio);

      const sx = Math.max(0, Math.floor((box.xmin / 1000) * w - padX));
      const sy = Math.max(0, Math.floor((box.ymin / 1000) * h - padY));
      const ex = Math.min(w, Math.ceil((box.xmax / 1000) * w + padX));
      const ey = Math.min(h, Math.ceil((box.ymax / 1000) * h + padY));

      const sw = Math.max(10, ex - sx);
      const sh = Math.max(10, ey - sy);

      const maxOutWidth = 560;
      const scale = sw > maxOutWidth ? maxOutWidth / sw : 1;
      const dw = Math.max(10, Math.round(sw * scale));
      const dh = Math.max(10, Math.round(sh * scale));

      const canvas = document.createElement('canvas');
      canvas.width = dw;
      canvas.height = dh;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('ক্যানভাস তৈরি করা যায়নি'));
        return;
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, dw, dh);
      ctx.filter = 'grayscale(100%) contrast(1.55) brightness(1.03)';
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
      ctx.filter = 'none';

      let dataUrl = canvas.toDataURL('image/webp', 0.86);
      if (!dataUrl.startsWith('data:image/webp')) {
        dataUrl = canvas.toDataURL('image/jpeg', 0.86);
      }
      resolve(dataUrl);
    };
    img.onerror = () => reject(new Error('চিত্র লোড করা যায়নি'));
    img.src = pageDataUrl;
  });
}

interface DiagramCropModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pages: string[];
  initialPageIdx?: number;
  onCropped: (croppedDataUrl: string, pageIndex: number) => void;
}

export function DiagramCropModal({
  open,
  onOpenChange,
  pages,
  initialPageIdx = 0,
  onCropped,
}: DiagramCropModalProps) {
  const [pageIdx, setPageIdx] = useState(initialPageIdx);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (open) {
      setPageIdx(Math.min(Math.max(0, initialPageIdx), Math.max(0, pages.length - 1)));
      setDragStart(null);
      setDragCurrent(null);
    }
  }, [open, initialPageIdx, pages.length]);

  const getRelativePct = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = imgRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    return { x, y };
  };

  const selectionRect =
    dragStart && dragCurrent
      ? {
          left: Math.min(dragStart.x, dragCurrent.x),
          top: Math.min(dragStart.y, dragCurrent.y),
          width: Math.abs(dragCurrent.x - dragStart.x),
          height: Math.abs(dragCurrent.y - dragStart.y),
        }
      : null;

  const hasValidSelection = Boolean(selectionRect && selectionRect.width >= 2 && selectionRect.height >= 2);

  const handleConfirmCrop = async () => {
    if (!selectionRect || !hasValidSelection || !pages[pageIdx]) return;
    setIsApplying(true);
    try {
      const box: NormalizedBox = {
        xmin: selectionRect.left * 10,
        ymin: selectionRect.top * 10,
        xmax: (selectionRect.left + selectionRect.width) * 10,
        ymax: (selectionRect.top + selectionRect.height) * 10,
      };
      const cropped = await cropImageByNormBox(pages[pageIdx], box, 0);
      onCropped(cropped, pageIdx);
      onOpenChange(false);
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl font-kalpurush bg-white border-2 border-indigo-200 max-h-[92vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="px-5 py-3 bg-indigo-50 border-b border-indigo-100 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <DialogTitle className="text-base font-black flex items-center gap-2 text-indigo-950">
              <Crop className="w-4 h-4 text-indigo-600" /> PDF পৃষ্ঠা থেকে হুবহু চিত্র ক্রপ করুন
            </DialogTitle>
            {pages.length > 1 && (
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pageIdx <= 0}
                  onClick={() => {
                    setPageIdx(p => Math.max(0, p - 1));
                    setDragStart(null);
                    setDragCurrent(null);
                  }}
                  className="h-7 px-2 text-xs font-bold"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </Button>
                <span className="text-xs font-black text-indigo-900 px-1">
                  পৃষ্ঠা {toBengaliNumber(pageIdx + 1)}/{toBengaliNumber(pages.length)}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pageIdx >= pages.length - 1}
                  onClick={() => {
                    setPageIdx(p => Math.min(pages.length - 1, p + 1));
                    setDragStart(null);
                    setDragCurrent(null);
                  }}
                  className="h-7 px-2 text-xs font-bold"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            )}
          </div>
          <p className="text-[11px] font-bold text-slate-600">
            ছবির ওপর মাউস বা আঙুল দিয়ে টেনে কাঙ্ক্ষিত চিত্রটি সিলেক্ট করুন, তারপর “সেভ করুন” ক্লিক করুন
          </p>
        </DialogHeader>

        <div className="flex-1 overflow-auto bg-slate-200 p-4 flex justify-center items-start">
          {pages[pageIdx] ? (
            <div
              className="relative inline-block select-none touch-none cursor-crosshair shadow-lg border-2 border-slate-400 bg-white"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                const pt = getRelativePct(e);
                if (pt) {
                  setDragStart(pt);
                  setDragCurrent(pt);
                }
              }}
              onPointerMove={(e) => {
                if (!dragStart || !(e.buttons & 1)) return;
                const pt = getRelativePct(e);
                if (pt) setDragCurrent(pt);
              }}
              onPointerUp={(e) => {
                const pt = getRelativePct(e);
                if (pt && dragStart) setDragCurrent(pt);
              }}
            >
              <img
                ref={imgRef}
                src={pages[pageIdx]}
                alt={`PDF page ${pageIdx + 1}`}
                draggable={false}
                className="max-w-full max-h-[64vh] w-auto h-auto block pointer-events-none select-none"
              />
              {selectionRect && (
                <div
                  className="absolute border-2 border-indigo-600 bg-indigo-500/20 pointer-events-none"
                  style={{
                    left: `${selectionRect.left}%`,
                    top: `${selectionRect.top}%`,
                    width: `${selectionRect.width}%`,
                    height: `${selectionRect.height}%`,
                  }}
                />
              )}
            </div>
          ) : (
            <div className="py-12 text-xs font-bold text-slate-500">পৃষ্ঠার ইমেজ পাওয়া যায়নি।</div>
          )}
        </div>

        <DialogFooter className="px-5 py-3 bg-slate-50 border-t border-slate-200 gap-2 shrink-0">
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)} className="text-xs font-bold gap-1">
            <X className="w-3.5 h-3.5" /> বাতিল
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!hasValidSelection || isApplying}
            onClick={handleConfirmCrop}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-4 gap-1"
          >
            <Check className="w-3.5 h-3.5" /> এই চিত্রটি সেভ করুন
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
