
'use client';
/**
 * @fileOverview Dashboard Gallery data services.
 * Handles fetching and updating gallery images and display settings.
 */

import { doc, getDoc, setDoc, Firestore } from 'firebase/firestore';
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
}

export interface GalleryConfig {
    images: GalleryImage[];
    duration: number; // in seconds
}

export const MAX_GALLERY_VIDEO_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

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
