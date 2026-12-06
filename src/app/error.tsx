'use client';

import React, { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { RefreshCw, ArrowLeft } from 'lucide-react';

export default function AppErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    const msg = String(error?.message || error || '');
    const isChunkError =
      msg.includes('ChunkLoadError') ||
      msg.includes('Loading chunk') ||
      msg.includes('Failed to fetch dynamically imported module') ||
      msg.includes('Importing a module script failed');

    if (isChunkError && typeof window !== 'undefined') {
      const key = 'chunk_reload_attempted';
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        window.location.reload();
        return;
      }
    }
    console.error('[AppErrorBoundary]', error);
  }, [error]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-6 font-kalpurush">
      <div className="max-w-md w-full bg-white border-2 border-indigo-200 rounded-2xl p-6 shadow-xl text-center space-y-4">
        <h2 className="text-lg font-black text-indigo-950">পৃষ্ঠা লোড করতে সাময়িক সমস্যা হয়েছে</h2>
        <p className="text-xs text-slate-600 font-bold leading-relaxed">
          সার্ভার আপডেটের কারণে পুরোনো ক্যাশ আটকে গিয়ে থাকতে পারে। নিচের বাটনে চাপ দিলে ঠিক হয়ে যাবে।
        </p>
        <div className="flex items-center justify-center gap-2 pt-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.history.back()}
            className="font-bold text-xs gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> ফিরে যান
          </Button>
          <Button
            size="sm"
            onClick={() => {
              if (typeof window !== 'undefined') {
                sessionStorage.removeItem('chunk_reload_attempted');
                window.location.reload();
              } else {
                reset();
              }
            }}
            className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" /> রিলোড করুন
          </Button>
        </div>
      </div>
    </div>
  );
}
