'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

interface PermissionNoticeProps {
  title?: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
}

/**
 * Shared Bengali access-denied notice shown when a user opens a section
 * without the required module or view permission.
 */
export function PermissionNotice({
  title = 'এই সেকশনটি দেখার অনুমতি নেই',
  description = 'এই মডিউল বা অপশনটি ব্যবহারের জন্য অনুগ্রহ করে অ্যাডমিনের কাছ থেকে পারমিশন (সেটিংস → ইউজার ও পারমিশন) সংগ্রহ করুন।',
  backHref = '/',
  backLabel = 'হোমে ফিরে যান',
}: PermissionNoticeProps) {
  return (
    <div className="max-w-xl mx-auto py-16 px-4 font-kalpurush">
      <Card className="border-2 border-rose-200 bg-rose-50/40 shadow-lg rounded-2xl">
        <CardContent className="p-8 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto border border-rose-200">
            <ShieldAlert className="w-9 h-9" />
          </div>
          <h2 className="text-xl font-black text-rose-900">{title}</h2>
          <p className="text-sm font-bold text-slate-600 leading-relaxed">{description}</p>
          <div className="pt-2">
            <Link href={backHref}>
              <Button className="font-black gap-2">
                <ArrowLeft className="w-4 h-4" />
                {backLabel}
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}


export function PermissionGate({
  perms,
  title,
  children,
}: {
  perms: string[];
  title?: string;
  children: React.ReactNode;
}) {
  const { hasAnyPermission, loading } = useAuth();
  if (!loading && !hasAnyPermission(perms)) {
    return <PermissionNotice title={title} />;
  }
  return <>{children}</>;
}
