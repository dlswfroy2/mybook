'use client';

import { useEffect, useRef, useState } from 'react';
import type { Firestore } from 'firebase/firestore';
import { Loader2 } from 'lucide-react';
import { GalleryImage, isFirestoreVideoUrl, resolveGalleryVideoUrl } from '@/lib/gallery-data';
import { cn } from '@/lib/utils';

interface GalleryVideoProps {
    item: Pick<GalleryImage, 'url' | 'chunkCount' | 'mimeType' | 'title'>;
    db: Firestore | null | undefined;
    className?: string;
    autoPlay?: boolean;
    muted?: boolean;
    controls?: boolean;
    loop?: boolean;
    playsInline?: boolean;
    preload?: 'none' | 'metadata' | 'auto';
    onEnded?: () => void;
    onError?: () => void;
}

export function GalleryVideo({
    item,
    db,
    className,
    autoPlay = false,
    muted = true,
    controls = false,
    loop = false,
    playsInline = true,
    preload = 'metadata',
    onEnded,
    onError,
}: GalleryVideoProps) {
    const needsResolve = isFirestoreVideoUrl(item.url);
    const [resolvedUrl, setResolvedUrl] = useState<string>(() => (needsResolve ? '' : item.url));
    const [isResolving, setIsResolving] = useState<boolean>(needsResolve);
    const onErrorRef = useRef(onError);
    onErrorRef.current = onError;

    useEffect(() => {
        let cancelled = false;

        if (!isFirestoreVideoUrl(item.url)) {
            setResolvedUrl(item.url);
            setIsResolving(false);
            return;
        }

        setIsResolving(true);
        resolveGalleryVideoUrl(db, item)
            .then((url) => {
                if (cancelled) return;
                setResolvedUrl(url);
                setIsResolving(false);
            })
            .catch((err) => {
                console.warn('Gallery video resolve error:', err);
                if (cancelled) return;
                setResolvedUrl('');
                setIsResolving(false);
                onErrorRef.current?.();
            });

        return () => {
            cancelled = true;
        };
    }, [db, item.url, item.chunkCount, item.mimeType]);

    if (isResolving) {
        return (
            <div className={cn('flex items-center justify-center bg-black/80 text-white', className)}>
                <Loader2 className="h-6 w-6 animate-spin opacity-80" />
            </div>
        );
    }

    if (!resolvedUrl) {
        return null;
    }

    return (
        <video
            src={resolvedUrl}
            autoPlay={autoPlay}
            muted={muted}
            controls={controls}
            loop={loop}
            playsInline={playsInline}
            preload={preload}
            onEnded={onEnded}
            onError={onError}
            className={className}
        />
    );
}
