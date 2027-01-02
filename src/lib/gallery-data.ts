
'use client';
/**
 * @fileOverview Dashboard Gallery data services.
 * Handles fetching and updating gallery images and display settings.
 */

import { doc, getDoc, setDoc, deleteDoc, Firestore } from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL, deleteObject, FirebaseStorage } from 'firebase/storage';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';

export type GalleryMediaType = 'image' | 'video';

export interface GalleryImage {
    id: string;
    url: string;
    title: string;
    isActive: boolean;
    type?: GalleryMediaType;
    storagePath?: string;
    chunkCount?: number;
    mimeType?: string;
}

export interface GalleryConfig {
    images: GalleryImage[];
    duration: number; // in seconds
}

export interface GalleryVideoUploadResult {
    url: string;
    provider: 'storage' | 'firestore';
    storagePath?: string;
    chunkCount?: number;
    mimeType?: string;
}

export const MAX_GALLERY_VIDEO_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB (Firebase Storage)
export const MAX_FIRESTORE_VIDEO_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB (Firestore chunk fallback)
export const FIRESTORE_VIDEO_PREFIX = 'firestore-video://';
const VIDEO_CHUNK_BINARY_BYTES = 450 * 1024; // ~600 KB base64 per doc (well under 1 MB Firestore limit)
const VIDEO_CACHE_NAME = 'gallery-videos-v1';

const firestoreBlobUrlCache = new Map<string, string>();
const firestoreInFlightLoads = new Map<string, Promise<string>>();

export const defaultGalleryConfig: GalleryConfig = {
    images: [
        { id: '1', url: 'https://picsum.photos/seed/school1/400/300', title: 'আমাদের বিদ্যালয়', isActive: true, type: 'image' },
        { id: '2', url: 'https://picsum.photos/seed/school2/400/300', title: 'লাইব্রেরি', isActive: true, type: 'image' },
        { id: '3', url: 'https://picsum.photos/seed/school3/400/300', title: 'খেলার মাঠ', isActive: true, type: 'image' }
    ],
    duration: 5
};

const GALLERY_DOC_PATH = 'school/gallery';

const VIDEO_EXT_REGEX = /\.(mp4|webm|ogg|ogv|mov|m4v)(\?.*|#.*)?$/i;

export const isFirestoreVideoUrl = (url: string): boolean => {
    return typeof url === 'string' && url.startsWith(FIRESTORE_VIDEO_PREFIX);
};

export const extractFirestoreVideoId = (url: string): string | null => {
    if (!isFirestoreVideoUrl(url)) return null;
    const id = url.slice(FIRESTORE_VIDEO_PREFIX.length).trim();
    return /^[a-zA-Z0-9_-]+$/.test(id) ? id : null;
};

export const extractYouTubeVideoId = (url: string): string | null => {
    const trimmed = (url || '').trim();
    if (!trimmed) return null;
    try {
        const parsed = new URL(trimmed);
        const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
        if (host === 'youtu.be') {
            const id = parsed.pathname.split('/').filter(Boolean)[0];
            return id && /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
        }
        if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
            if (parsed.pathname === '/watch') {
                const id = parsed.searchParams.get('v');
                return id && /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
            }
            const parts = parsed.pathname.split('/').filter(Boolean);
            if ((parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') && parts[1]) {
                return /^[a-zA-Z0-9_-]{6,20}$/.test(parts[1]) ? parts[1] : null;
            }
        }
    } catch {
        return null;
    }
    return null;
};

export const isYouTubeUrl = (url: string): boolean => Boolean(extractYouTubeVideoId(url));

export const getYouTubeEmbedUrl = (
    url: string,
    options?: { autoplay?: boolean; controls?: boolean; muted?: boolean; loop?: boolean }
): string | null => {
    const id = extractYouTubeVideoId(url);
    if (!id) return null;
    const autoplay = options?.autoplay ?? true;
    const controls = options?.controls ?? false;
    const muted = options?.muted ?? true;
    const loop = options?.loop ?? true;
    const params = new URLSearchParams({
        autoplay: autoplay ? '1' : '0',
        mute: muted ? '1' : '0',
        controls: controls ? '1' : '0',
        playsinline: '1',
        rel: '0',
        modestbranding: '1',
    });
    if (loop) {
        params.set('loop', '1');
        params.set('playlist', id);
    }
    return `https://www.youtube-nocookie.com/embed/${id}?${params.toString()}`;
};

export const isVideoUrl = (url: string): boolean => {
    const trimmed = (url || '').trim();
    if (!trimmed) return false;
    if (isFirestoreVideoUrl(trimmed)) return true;
    if (trimmed.startsWith('data:video/')) return true;
    if (isYouTubeUrl(trimmed)) return true;
    if (VIDEO_EXT_REGEX.test(trimmed)) return true;
    return false;
};

export const isVideoFile = (file: File): boolean => {
    if (file.type && file.type.startsWith('video/')) return true;
    return VIDEO_EXT_REGEX.test(file.name);
};

export const getGalleryItemType = (item: Partial<GalleryImage> | null | undefined): GalleryMediaType => {
    if (!item) return 'image';
    if (item.type === 'video') return 'video';
    if (item.type === 'image') return 'image';
    return isVideoUrl(item.url || '') ? 'video' : 'image';
};

const bytesToBase64 = (bytes: Uint8Array): string => {
    const sliceSize = 0x8000;
    const parts: string[] = [];
    for (let i = 0; i < bytes.length; i += sliceSize) {
        parts.push(String.fromCharCode(...bytes.subarray(i, i + sliceSize)));
    }
    return btoa(parts.join(''));
};

const base64ToBytes = (base64: string): Uint8Array => {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
};

const videoMetaDocId = (videoId: string) => `gallery_vid_${videoId}`;
const videoChunkDocId = (videoId: string, index: number) => `gallery_vid_${videoId}_${index}`;

export const uploadGalleryVideo = async (
    storage: FirebaseStorage,
    file: File,
    onProgress?: (percent: number) => void
): Promise<{ url: string; storagePath: string }> => {
    if (!isVideoFile(file)) {
        throw new Error('শুধু ভিডিও ফাইল (MP4, WebM, MOV, OGG) আপলোড করা যাবে।');
    }
    if (file.size > MAX_GALLERY_VIDEO_SIZE_BYTES) {
        throw new Error('ভিডিও ফাইল সাইজ ৫০ মেগাবাইটের বেশি হতে পারবে না।');
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || 'gallery_video.mp4';
    const storagePath = `gallery/videos/${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${safeName}`;
    const storageRef = ref(storage, storagePath);
    const contentType = file.type || 'video/mp4';

    return new Promise((resolve, reject) => {
        const task = uploadBytesResumable(storageRef, file, { contentType });
        task.on(
            'state_changed',
            (snapshot) => {
                if (snapshot.totalBytes > 0) {
                    const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
                    onProgress?.(pct);
                }
            },
            (err) => {
                reject(err);
            },
            async () => {
                try {
                    const url = await getDownloadURL(task.snapshot.ref);
                    onProgress?.(100);
                    resolve({ url, storagePath });
                } catch (err) {
                    reject(err);
                }
            }
        );
    });
};

export const uploadGalleryVideoToFirestore = async (
    db: Firestore,
    file: File,
    onProgress?: (percent: number) => void
): Promise<GalleryVideoUploadResult> => {
    if (!isVideoFile(file)) {
        throw new Error('শুধু ভিডিও ফাইল (MP4, WebM, MOV, OGG) আপলোড করা যাবে।');
    }
    if (file.size > MAX_FIRESTORE_VIDEO_SIZE_BYTES) {
        throw new Error('ফায়ারবেস স্টোরেজ সক্রিয় না থাকায় সরাসরি সর্বোচ্চ ১৫ মেগাবাইটের ভিডিও আপলোড করা যাবে। বড় ভিডিওর জন্য YouTube বা সরাসরি MP4 লিংক ব্যবহার করুন।');
    }

    const buffer = await file.arrayBuffer();
    const allBytes = new Uint8Array(buffer);
    const chunkCount = Math.max(1, Math.ceil(allBytes.length / VIDEO_CHUNK_BINARY_BYTES));
    const mimeType = file.type || 'video/mp4';
    const videoId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const writtenChunkIds: string[] = [];
    try {
        for (let i = 0; i < chunkCount; i++) {
            const start = i * VIDEO_CHUNK_BINARY_BYTES;
            const end = Math.min(start + VIDEO_CHUNK_BINARY_BYTES, allBytes.length);
            const encoded = bytesToBase64(allBytes.subarray(start, end));
            const docId = videoChunkDocId(videoId, i);
            await setDoc(doc(db, 'school', docId), {
                videoId,
                index: i,
                chunkCount,
                mimeType,
                data: encoded,
            });
            writtenChunkIds.push(docId);
            onProgress?.(Math.round(((i + 1) / (chunkCount + 1)) * 100));
        }

        await setDoc(doc(db, 'school', videoMetaDocId(videoId)), {
            id: videoId,
            chunkCount,
            mimeType,
            size: file.size,
            createdAt: Date.now(),
        });

        const url = `${FIRESTORE_VIDEO_PREFIX}${videoId}`;
        try {
            const blob = new Blob([buffer], { type: mimeType });
            const blobUrl = URL.createObjectURL(blob);
            firestoreBlobUrlCache.set(videoId, blobUrl);
            if (typeof caches !== 'undefined') {
                const cache = await caches.open(VIDEO_CACHE_NAME);
                await cache.put(
                    `https://local-gallery-video.invalid/${videoId}`,
                    new Response(blob, { headers: { 'Content-Type': mimeType } })
                );
            }
        } catch {
            // ignore cache API errors
        }

        onProgress?.(100);
        return { url, provider: 'firestore', chunkCount, mimeType };
    } catch (err) {
        void Promise.allSettled(writtenChunkIds.map(id => deleteDoc(doc(db, 'school', id))));
        throw err;
    }
};

export const uploadGalleryVideoWithFallback = async (
    db: Firestore | null,
    storage: FirebaseStorage | null,
    file: File,
    onProgress?: (percent: number) => void
): Promise<GalleryVideoUploadResult> => {
    if (!isVideoFile(file)) {
        throw new Error('শুধু ভিডিও ফাইল (MP4, WebM, MOV, OGG) আপলোড করা যাবে।');
    }
    if (file.size > MAX_GALLERY_VIDEO_SIZE_BYTES) {
        throw new Error('ভিডিও ফাইল সাইজ ৫০ মেগাবাইটের বেশি হতে পারবে না।');
    }

    let storageError: any = null;
    if (storage) {
        try {
            const { url, storagePath } = await uploadGalleryVideo(storage, file, onProgress);
            return { url, provider: 'storage', storagePath, mimeType: file.type || 'video/mp4' };
        } catch (err: any) {
            storageError = err;
            console.warn('Firebase Storage gallery video upload failed, attempting Firestore chunk fallback:', err?.code || err?.message);
        }
    }

    if (db) {
        if (file.size <= MAX_FIRESTORE_VIDEO_SIZE_BYTES) {
            onProgress?.(0);
            return uploadGalleryVideoToFirestore(db, file, onProgress);
        }
        throw new Error('ফায়ারবেস স্টোরেজ সক্রিয় নেই, তাই সরাসরি আপলোডের জন্য সর্বোচ্চ ১৫ মেগাবাইটের ভিডিও দিন। বড় ভিডিওর জন্য YouTube বা সরাসরি MP4 লিংক ব্যবহার করুন।');
    }

    throw storageError || new Error('ভিডিও আপলোড করা সম্ভব হয়নি। অনুগ্রহ করে YouTube বা সরাসরি MP4 লিংক ব্যবহার করুন।');
};

export const resolveGalleryVideoUrl = async (
    db: Firestore | null | undefined,
    item: Pick<GalleryImage, 'url' | 'chunkCount' | 'mimeType'>
): Promise<string> => {
    if (!item?.url) return '';
    if (!isFirestoreVideoUrl(item.url)) return item.url;

    const videoId = extractFirestoreVideoId(item.url);
    if (!videoId) return '';

    const cachedMem = firestoreBlobUrlCache.get(videoId);
    if (cachedMem) return cachedMem;

    const inFlight = firestoreInFlightLoads.get(videoId);
    if (inFlight) return inFlight;

    const loader = (async () => {
        const cacheRequestKey = `https://local-gallery-video.invalid/${videoId}`;
        if (typeof caches !== 'undefined') {
            try {
                const cache = await caches.open(VIDEO_CACHE_NAME);
                const cachedRes = await cache.match(cacheRequestKey);
                if (cachedRes) {
                    const blob = await cachedRes.blob();
                    const blobUrl = URL.createObjectURL(blob);
                    firestoreBlobUrlCache.set(videoId, blobUrl);
                    return blobUrl;
                }
            } catch {
                // ignore cache API errors
            }
        }

        if (!db) throw new Error('Firestore পাওয়া যায়নি।');

        let chunkCount = item.chunkCount || 0;
        let mimeType = item.mimeType || 'video/mp4';

        if (!chunkCount) {
            const metaSnap = await getDoc(doc(db, 'school', videoMetaDocId(videoId)));
            if (!metaSnap.exists()) {
                throw new Error('ভিডিও ডেটা পাওয়া যায়নি।');
            }
            const meta = metaSnap.data() as { chunkCount?: number; mimeType?: string };
            chunkCount = Number(meta.chunkCount) || 0;
            mimeType = meta.mimeType || mimeType;
        }

        if (chunkCount <= 0) {
            throw new Error('ভিডিও ফাইলটি অসম্পূর্ণ।');
        }

        const buffers: Uint8Array[] = new Array(chunkCount);
        const batchSize = 4;
        for (let start = 0; start < chunkCount; start += batchSize) {
            const end = Math.min(start + batchSize, chunkCount);
            const indices = Array.from({ length: end - start }, (_, k) => start + k);
            const snaps = await Promise.all(
                indices.map(idx => getDoc(doc(db, 'school', videoChunkDocId(videoId, idx))))
            );
            snaps.forEach((snap, offset) => {
                if (!snap.exists()) {
                    throw new Error(`ভিডিও অংশ #${indices[offset] + 1} পাওয়া যায়নি।`);
                }
                const data = (snap.data() as { data?: string }).data || '';
                buffers[indices[offset]] = base64ToBytes(data);
            });
        }

        const blob = new Blob(buffers as BlobPart[], { type: mimeType });
        const blobUrl = URL.createObjectURL(blob);
        firestoreBlobUrlCache.set(videoId, blobUrl);

        if (typeof caches !== 'undefined') {
            try {
                const cache = await caches.open(VIDEO_CACHE_NAME);
                await cache.put(cacheRequestKey, new Response(blob, { headers: { 'Content-Type': mimeType } }));
            } catch {
                // ignore cache API errors
            }
        }

        return blobUrl;
    })();

    firestoreInFlightLoads.set(videoId, loader);
    try {
        return await loader;
    } finally {
        firestoreInFlightLoads.delete(videoId);
    }
};

export const deleteGalleryVideoChunks = async (
    db: Firestore | null | undefined,
    url: string,
    knownChunkCount?: number
): Promise<void> => {
    if (!db || !isFirestoreVideoUrl(url)) return;
    const videoId = extractFirestoreVideoId(url);
    if (!videoId) return;

    const cachedMem = firestoreBlobUrlCache.get(videoId);
    if (cachedMem) {
        try { URL.revokeObjectURL(cachedMem); } catch { /* ignore */ }
        firestoreBlobUrlCache.delete(videoId);
    }
    if (typeof caches !== 'undefined') {
        try {
            const cache = await caches.open(VIDEO_CACHE_NAME);
            await cache.delete(`https://local-gallery-video.invalid/${videoId}`);
        } catch {
            // ignore
        }
    }

    try {
        let count = knownChunkCount || 0;
        if (!count) {
            const metaSnap = await getDoc(doc(db, 'school', videoMetaDocId(videoId)));
            if (metaSnap.exists()) {
                count = Number((metaSnap.data() as { chunkCount?: number }).chunkCount) || 0;
            }
        }
        const tasks: Promise<void>[] = [deleteDoc(doc(db, 'school', videoMetaDocId(videoId)))];
        for (let i = 0; i < count; i++) {
            tasks.push(deleteDoc(doc(db, 'school', videoChunkDocId(videoId, i))));
        }
        await Promise.allSettled(tasks);
    } catch (err) {
        console.warn('Gallery Firestore video cleanup warning:', err);
    }
};

export const deleteGalleryStorageFile = async (
    storage: FirebaseStorage | null | undefined,
    storagePath?: string
): Promise<void> => {
    if (!storage || !storagePath) return;
    try {
        await deleteObject(ref(storage, storagePath));
    } catch (err) {
        console.warn('Gallery storage cleanup warning:', err);
    }
};

const sanitizeGalleryConfigForSave = (config: GalleryConfig): GalleryConfig => ({
    duration: Number(config.duration) > 0 ? Number(config.duration) : 5,
    images: (Array.isArray(config.images) ? config.images : []).map((item) => {
        const cleaned: GalleryImage = {
            id: item.id,
            url: item.url,
            title: item.title,
            isActive: Boolean(item.isActive),
            type: getGalleryItemType(item),
        };
        if (item.storagePath) {
            cleaned.storagePath = item.storagePath;
        }
        if (typeof item.chunkCount === 'number' && item.chunkCount > 0) {
            cleaned.chunkCount = item.chunkCount;
        }
        if (item.mimeType) {
            cleaned.mimeType = item.mimeType;
        }
        return cleaned;
    }),
});

/**
 * Fetches the gallery configuration from Firestore.
 */
export const getGalleryConfig = async (db: Firestore): Promise<GalleryConfig> => {
    const docRef = doc(db, GALLERY_DOC_PATH);
    try {
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
            return { ...defaultGalleryConfig, ...docSnap.data() } as GalleryConfig;
        }
        return defaultGalleryConfig;
    } catch (e: any) {
        if (e.code === 'permission-denied') {
            errorEmitter.emit('permission-error', new FirestorePermissionError({
                path: GALLERY_DOC_PATH,
                operation: 'get',
            }));
        }
        console.error("Error getting gallery config:", e);
        return defaultGalleryConfig;
    }
};

/**
 * Saves the gallery configuration to Firestore.
 */
export const saveGalleryConfig = async (db: Firestore, config: GalleryConfig): Promise<void> => {
    const docRef = doc(db, GALLERY_DOC_PATH);
    const payload = sanitizeGalleryConfigForSave(config);
    return setDoc(docRef, payload, { merge: true })
        .catch(async (serverError) => {
            const permissionError = new FirestorePermissionError({
                path: GALLERY_DOC_PATH,
                operation: 'write',
                requestResourceData: payload,
            });
            errorEmitter.emit('permission-error', permissionError);
            throw serverError;
        });
};
