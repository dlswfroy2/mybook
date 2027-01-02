'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Image from 'next/image';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { 
    Trash2, Upload, Info, Database, Calculator, Clock, Loader2, ChevronRight, ChevronDown, User, School, 
    Calendar, Users, HardDriveDownload, Monitor, ShieldAlert, Search,
    FileSpreadsheet, FileJson, Download, ImageIcon, Plus, CheckCircle2, Save, Eye, EyeOff, Bell, FilePen, Sparkles, Printer, FileText, ExternalLink, Camera, Film, Video
} from 'lucide-react';
import { addHoliday, getHolidays, deleteHoliday, Holiday, NewHolidayData, createInitialHolidays } from '@/lib/holiday-data';
import {
    getGalleryConfig,
    saveGalleryConfig,
    GalleryConfig,
    GalleryImage,
    GalleryMediaType,
    defaultGalleryConfig,
    getGalleryItemType,
    isVideoUrl,
    isYouTubeUrl,
    isFirestoreVideoUrl,
    getYouTubeEmbedUrl,
    uploadGalleryVideoWithFallback,
    deleteGalleryStorageFile,
    deleteGalleryVideoChunks,
} from '@/lib/gallery-data';
import { GalleryVideo } from '@/components/GalleryVideo';
import { useSchoolInfo } from '@/context/SchoolInfoContext';
import type { SchoolInfo } from '@/lib/school-info';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { useFirestore, useStorage } from '@/firebase';
import { collection, onSnapshot, query, orderBy, doc, updateDoc, getDocs, where, limit, FirestoreError } from 'firebase/firestore';
import { DatePicker } from '@/components/ui/date-picker';
import { useAuth } from '@/hooks/useAuth';
import { User as SystemUser, userFromDoc, UserRole } from '@/lib/user';
import { updateUserPermissions, updateUserRole, deleteUserRecord } from '@/lib/user-management';
import { changePassword } from '@/lib/auth';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger, DialogClose } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import {
    availablePermissions,
    defaultPermissions,
    permissionSections,
    expandUserPermissionsForEditor,
    getAllIdsInSection,
    GRANULAR_PERMISSIONS_VERSION,
    type PermissionSection,
    type PermissionOption,
} from '@/lib/permissions';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Staff, staffFromDoc } from '@/lib/staff-data';
import { cn } from '@/lib/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { getSubjects } from '@/lib/subjects';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import * as XLSX from 'xlsx';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { useToast, toast } from "@/hooks/use-toast";
import { format } from "date-fns";
import { bn } from "date-fns/locale";

// --- Utility Functions ---
const toBengaliNumber = (str: string | number | undefined | null) => {
    if (!str && str !== 0) return '';
    const bengaliDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
    return String(str).replace(/[0-9]/g, (w) => bengaliDigits[parseInt(w, 10)]);
};

const classNamesMap: Record<string, string> = {
    '6': '৬ষ্ঠ', '7': '৭ম', '8': '৮ম', '9': '৯ম', '10': '১০ম'
};

async function processGalleryImage(file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('ফাইল সাইজ ৫ মেগাবাইটের বেশি হতে পারবে না।');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new window.Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        const maxWidth = 1200;
        const maxHeight = 800;

        if (width > height) {
          if (width > maxWidth) {
            height *= maxWidth / width;
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width *= maxHeight / height;
            height = maxHeight;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.7));
      };
      img.onerror = () => reject(new Error('ছবি লোড করা সম্ভব হয়নি।'));
      img.src = e.target?.result as string;
    };
    reader.onerror = () => reject(new Error('ফাইল পড়া সম্ভব হয়নি।'));
    reader.readAsDataURL(file);
  });
}

// --- Sub Components ---

export function GalleryManagementSettings() {
    const db = useFirestore();
    const storage = useStorage();
    const { toast } = useToast();
    const [config, setConfig] = useState<GalleryConfig>(defaultGalleryConfig);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);

    const [newImgUrl, setNewImgUrl] = useState('');
    const [newImgTitle, setNewImgTitle] = useState('');
    const [newMediaType, setNewMediaType] = useState<GalleryMediaType>('image');
    const [newStoragePath, setNewStoragePath] = useState<string | undefined>(undefined);
    const [newChunkCount, setNewChunkCount] = useState<number | undefined>(undefined);
    const [newMimeType, setNewMimeType] = useState<string | undefined>(undefined);

    const fileInputRef = useRef<HTMLInputElement>(null);
    const videoInputRef = useRef<HTMLInputElement>(null);
    const removedStoragePathsRef = useRef<string[]>([]);
    const removedFirestoreVideosRef = useRef<Array<{ url: string; chunkCount?: number }>>([]);
    const [isProcessing, setIsProcessing] = useState(false);
    const [isUploadingVideo, setIsUploadingVideo] = useState(false);
    const [videoUploadProgress, setVideoUploadProgress] = useState(0);

    useEffect(() => {
        if (!db) return;
        getGalleryConfig(db).then(data => {
            setConfig(data);
            setIsLoading(false);
        });
    }, [db]);

    const handleSave = async () => {
        if (!db) return;
        setIsSaving(true);
        try {
            await Promise.race([
                saveGalleryConfig(db, config),
                new Promise<void>((resolve) => setTimeout(resolve, 5000)),
            ]);
            const pathsToClean = [...removedStoragePathsRef.current];
            const firestoreVideosToClean = [...removedFirestoreVideosRef.current];
            removedStoragePathsRef.current = [];
            removedFirestoreVideosRef.current = [];
            if (pathsToClean.length > 0 && storage) {
                void Promise.allSettled(pathsToClean.map(p => deleteGalleryStorageFile(storage, p)));
            }
            if (firestoreVideosToClean.length > 0) {
                void Promise.allSettled(
                    firestoreVideosToClean.map(v => deleteGalleryVideoChunks(db, v.url, v.chunkCount))
                );
            }
            toast({ title: 'গ্যালারি সেটিংস সংরক্ষিত হয়েছে ✓' });
        } catch (e: any) {
            console.error(e);
            toast({ variant: 'destructive', title: 'গ্যালারি সেভ ব্যর্থ হয়েছে', description: e?.message || 'আবার চেষ্টা করুন।' });
        } finally {
            setIsSaving(false);
        }
    };

    const handleUrlChange = (value: string) => {
        setNewImgUrl(value);
        setNewStoragePath(undefined);
        setNewChunkCount(undefined);
        setNewMimeType(undefined);
        if (isVideoUrl(value)) {
            setNewMediaType('video');
        } else if (value.trim() && !value.startsWith('data:video/')) {
            setNewMediaType('image');
        }
    };

    const handleAddImage = () => {
        const trimmedUrl = newImgUrl.trim();
        if (!trimmedUrl) {
            toast({ variant: 'destructive', title: 'ছবি বা ভিডিওর লিংক অথবা ফাইল দিন' });
            return;
        }
        const resolvedType: GalleryMediaType = isVideoUrl(trimmedUrl) ? 'video' : newMediaType;
        const newItem: GalleryImage = {
            id: Math.random().toString(36).slice(2, 11),
            url: trimmedUrl,
            title: newImgTitle.trim() || (resolvedType === 'video' ? 'নতুন ভিডিও' : 'নতুন ছবি'),
            isActive: true,
            type: resolvedType,
            ...(newStoragePath ? { storagePath: newStoragePath } : {}),
            ...(newChunkCount ? { chunkCount: newChunkCount } : {}),
            ...(newMimeType ? { mimeType: newMimeType } : {}),
        };
        setConfig(prev => ({ ...prev, images: [...prev.images, newItem] }));
        setNewImgUrl('');
        setNewImgTitle('');
        setNewMediaType('image');
        setNewStoragePath(undefined);
        setNewChunkCount(undefined);
        setNewMimeType(undefined);
        setVideoUploadProgress(0);
    };

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setIsProcessing(true);
        try {
            const base64 = await processGalleryImage(file);
            setNewImgUrl(base64);
            setNewMediaType('image');
            setNewStoragePath(undefined);
            setNewChunkCount(undefined);
            setNewMimeType(undefined);
            toast({ title: 'ছবি প্রসেস করা হয়েছে', description: 'এখন শিরোনাম দিয়ে তালিকায় যুক্ত করুন।' });
        } catch (err: any) {
            toast({ variant: 'destructive', title: 'ত্রুটি', description: err.message });
        } finally {
            setIsProcessing(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const handleVideoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!storage && !db) {
            toast({
                variant: 'destructive',
                title: 'স্টোরেজ পাওয়া যায়নি',
                description: 'ভিডিও আপলোডের জন্য সরাসরি ভিডিও বা YouTube লিংক ব্যবহার করুন।',
            });
            if (videoInputRef.current) videoInputRef.current.value = '';
            return;
        }

        setIsUploadingVideo(true);
        setVideoUploadProgress(0);
        try {
            const result = await uploadGalleryVideoWithFallback(db, storage, file, (pct) => {
                setVideoUploadProgress(pct);
            });
            setNewImgUrl(result.url);
            setNewMediaType('video');
            setNewStoragePath(result.storagePath);
            setNewChunkCount(result.chunkCount);
            setNewMimeType(result.mimeType);
            if (!newImgTitle.trim()) {
                setNewImgTitle(file.name.replace(/\.[^/.]+$/, '').slice(0, 60));
            }
            toast({
                title: 'ভিডিও আপলোড সম্পন্ন হয়েছে ✓',
                description: 'এখন "তালিকায় যুক্ত করুন" এবং শেষে "পরিবর্তন সেভ করুন" ক্লিক করুন।',
            });
        } catch (err: any) {
            console.error('Gallery video upload error:', err);
            toast({
                variant: 'destructive',
                title: 'ভিডিও আপলোড ব্যর্থ হয়েছে',
                description: err?.message || 'সরাসরি ভিডিও (সর্বোচ্চ ১৫MB) অথবা YouTube / MP4 লিংক ব্যবহার করুন।',
            });
            setVideoUploadProgress(0);
        } finally {
            setIsUploadingVideo(false);
            if (videoInputRef.current) videoInputRef.current.value = '';
        }
    };

    const handleRemoveImage = (id: string) => {
        const target = config.images.find(img => img.id === id);
        if (target?.storagePath) {
            removedStoragePathsRef.current.push(target.storagePath);
        }
        if (target && isFirestoreVideoUrl(target.url)) {
            removedFirestoreVideosRef.current.push({ url: target.url, chunkCount: target.chunkCount });
        }
        setConfig(prev => ({ ...prev, images: prev.images.filter(img => img.id !== id) }));
    };

    const handleToggleActive = (id: string, val: boolean) => {
        setConfig(prev => ({
            ...prev,
            images: prev.images.map(img => img.id === id ? { ...img, isActive: val } : img)
        }));
    };

    const imageCount = config.images.filter(item => getGalleryItemType(item) === 'image').length;
    const videoCount = config.images.filter(item => getGalleryItemType(item) === 'video').length;

    if (isLoading) return <div className="flex justify-center p-20"><Loader2 className="h-10 w-10 animate-spin text-primary" /></div>;

    return (
        <Card className="border-none shadow-none bg-transparent">
            <CardHeader className="px-0 pt-0">
                <CardTitle className="text-2xl font-black flex items-center gap-2">
                    <ImageIcon className="h-6 w-6 text-primary" /> ড্যাশবোর্ড গ্যালারি ব্যবস্থাপনা
                </CardTitle>
                <CardDescription>ড্যাশবোর্ডে প্রদর্শিত ছবি, ভিডিও এবং স্লাইডার সেটিংস নিয়ন্ত্রণ করুন</CardDescription>
            </CardHeader>
            <CardContent className="px-0 pt-6 space-y-8">
                {/* Global Slider Settings */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-6 border-2 border-dashed rounded-2xl bg-primary/5">
                    <div className="space-y-2">
                        <Label className="font-bold flex items-center gap-2">
                            <Clock className="h-4 w-4" /> স্লাইড ডিউরেশন (সেকেন্ড)
                        </Label>
                        <div className="flex flex-wrap items-center gap-3">
                            <Input
                                type="number"
                                min={1}
                                value={config.duration}
                                onChange={e => setConfig(prev => ({ ...prev, duration: parseInt(e.target.value, 10) || 5 }))}
                                className="w-32 h-11 text-lg font-black text-center"
                            />
                            <span className="text-sm font-bold text-muted-foreground">সেকেন্ড পর ছবি/স্লাইড পরিবর্তন হবে</span>
                        </div>
                    </div>
                </div>

                {/* Add New Image or Video Form */}
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-black text-lg text-slate-800">নতুন ছবি বা ভিডিও যোগ করুন</h3>
                        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                            <button
                                type="button"
                                onClick={() => setNewMediaType('image')}
                                className={cn(
                                    "flex items-center gap-1 rounded-md px-3 py-1 text-xs font-bold transition-colors",
                                    newMediaType === 'image' ? "bg-white text-primary shadow-sm" : "text-slate-600 hover:text-slate-900"
                                )}
                            >
                                <ImageIcon className="h-3.5 w-3.5" /> ছবি
                            </button>
                            <button
                                type="button"
                                onClick={() => setNewMediaType('video')}
                                className={cn(
                                    "flex items-center gap-1 rounded-md px-3 py-1 text-xs font-bold transition-colors",
                                    newMediaType === 'video' ? "bg-white text-primary shadow-sm" : "text-slate-600 hover:text-slate-900"
                                )}
                            >
                                <Film className="h-3.5 w-3.5" /> ভিডিও
                            </button>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                        <div className="space-y-2">
                            <Label className="text-xs font-black uppercase">ছবি/ভিডিওর লিংক বা আপলোড</Label>
                            <div className="flex gap-2">
                                <Input
                                    value={
                                        newImgUrl.startsWith('data:')
                                            ? 'ছবির ফাইল সিলেক্ট করা হয়েছে'
                                            : newStoragePath || isFirestoreVideoUrl(newImgUrl)
                                                ? 'ভিডিও আপলোড সম্পন্ন হয়েছে ✓'
                                                : newImgUrl
                                    }
                                    onChange={e => handleUrlChange(e.target.value)}
                                    placeholder={newMediaType === 'video' ? 'MP4 বা YouTube লিংক (https://...)' : 'ছবি বা ভিডিও লিংক (https://...)'}
                                    className="flex-1 font-bold"
                                    disabled={isUploadingVideo}
                                />
                                <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleFileChange} />
                                <input
                                    type="file"
                                    ref={videoInputRef}
                                    className="hidden"
                                    accept="video/mp4,video/webm,video/ogg,video/quicktime,video/*"
                                    onChange={handleVideoFileChange}
                                />
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    title="ছবি আপলোড করুন"
                                    aria-label="ছবি আপলোড করুন"
                                    className="h-10 w-10 shrink-0 border-2 border-primary bg-blue-50/80 text-primary hover:bg-blue-100"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={isProcessing || isUploadingVideo}
                                >
                                    {isProcessing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    title="ভিডিও আপলোড করুন"
                                    aria-label="ভিডিও আপলোড করুন"
                                    className="h-10 w-10 shrink-0 border-2 border-rose-600 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                    onClick={() => videoInputRef.current?.click()}
                                    disabled={isProcessing || isUploadingVideo}
                                >
                                    {isUploadingVideo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />}
                                </Button>
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label className="text-xs font-black uppercase">শিরোনাম</Label>
                            <Input
                                value={newImgTitle}
                                onChange={e => setNewImgTitle(e.target.value)}
                                placeholder={newMediaType === 'video' ? 'উদা: বিদ্যালয় পরিচিতি ভিডিও' : 'উদা: আমাদের মাঠ'}
                                className="font-bold"
                            />
                        </div>
                        <Button
                            type="button"
                            onClick={handleAddImage}
                            disabled={isUploadingVideo || isProcessing}
                            variant="outline"
                            className="h-10 border-primary text-primary font-black hover:bg-primary/5"
                        >
                            <Plus className="h-4 w-4 mr-2" /> তালিকায় যুক্ত করুন
                        </Button>
                    </div>

                    {isUploadingVideo && (
                        <div className="space-y-1.5 rounded-xl border border-rose-200 bg-rose-50 p-3">
                            <div className="flex items-center justify-between text-xs font-bold text-rose-700">
                                <span className="flex items-center gap-1.5">
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> ভিডিও আপলোড হচ্ছে...
                                </span>
                                <span>{toBengaliNumber(videoUploadProgress)}%</span>
                            </div>
                            <Progress value={videoUploadProgress} className="h-2" />
                        </div>
                    )}

                    <p className="text-xs font-medium text-muted-foreground">
                        ছবি (সর্বোচ্চ ৫MB) বা ভিডিও (MP4, WebM, MOV, OGG — সরাসরি আপলোড সর্বোচ্চ ১৫MB, Firebase Storage চালু থাকলে ৫০MB) অথবা YouTube / সরাসরি ভিডিও লিংক দিন।
                    </p>
                </div>

                {/* Media List */}
                <div className="space-y-4 pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-black text-lg text-slate-800">ছবি ও ভিডিওর তালিকা</h3>
                        <div className="flex items-center gap-2">
                            <Badge variant="outline" className="font-black">{toBengaliNumber(imageCount)} টি ছবি</Badge>
                            <Badge variant="outline" className="font-black border-rose-200 text-rose-700">{toBengaliNumber(videoCount)} টি ভিডিও</Badge>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {config.images.map((item) => {
                            const itemType = getGalleryItemType(item);
                            const ytEmbed = itemType === 'video' && isYouTubeUrl(item.url)
                                ? getYouTubeEmbedUrl(item.url, { autoplay: false, controls: true, muted: false, loop: false })
                                : null;

                            return (
                                <div key={item.id} className={cn(
                                    "group relative border-2 rounded-xl overflow-hidden bg-white shadow-sm transition-all hover:shadow-md",
                                    !item.isActive && "opacity-60 grayscale-[0.5]"
                                )}>
                                    <div className="aspect-video relative bg-slate-900">
                                        {itemType === 'video' ? (
                                            ytEmbed ? (
                                                <iframe
                                                    src={ytEmbed}
                                                    title={item.title || 'Gallery Video'}
                                                    className="w-full h-full border-0"
                                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                                    allowFullScreen
                                                />
                                            ) : (
                                                <GalleryVideo
                                                    item={item}
                                                    db={db}
                                                    controls
                                                    playsInline
                                                    preload="metadata"
                                                    className="w-full h-full object-cover bg-black"
                                                />
                                            )
                                        ) : (
                                            <Image src={item.url} alt={item.title} fill unoptimized className="object-cover" />
                                        )}
                                        <div className="absolute top-2 left-2 z-10 pointer-events-none">
                                            <Badge className={cn(
                                                "font-black text-[9px] shadow-lg flex items-center gap-1",
                                                itemType === 'video' ? "bg-rose-600" : "bg-blue-600"
                                            )}>
                                                {itemType === 'video' ? <Film className="h-2.5 w-2.5" /> : <ImageIcon className="h-2.5 w-2.5" />}
                                                {itemType === 'video' ? 'ভিডিও' : 'ছবি'}
                                            </Badge>
                                        </div>
                                        <div className="absolute top-2 right-2 z-10 flex gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                                            <Button
                                                variant="destructive"
                                                size="icon"
                                                className="h-7 w-7 shadow-lg"
                                                onClick={() => handleRemoveImage(item.id)}
                                                aria-label="মুছে ফেলুন"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                        </div>
                                        <div className="absolute bottom-2 left-2 z-10 pointer-events-none">
                                            <Badge className={cn("font-black text-[9px] shadow-lg", item.isActive ? "bg-emerald-600" : "bg-slate-500")}>
                                                {item.isActive ? 'প্রদর্শিত হচ্ছে' : 'লুকানো'}
                                            </Badge>
                                        </div>
                                    </div>
                                    <div className="p-3 space-y-3">
                                        <div className="flex items-center justify-between gap-2">
                                            <Input
                                                value={item.title}
                                                onChange={e => {
                                                    const next = config.images.map(i => i.id === item.id ? { ...i, title: e.target.value } : i);
                                                    setConfig(prev => ({ ...prev, images: next }));
                                                }}
                                                className="h-8 text-[11px] font-bold bg-muted/20 border-transparent focus:border-primary"
                                            />
                                            <Switch
                                                checked={item.isActive}
                                                onCheckedChange={v => handleToggleActive(item.id, v)}
                                            />
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </CardContent>
            <CardFooter className="px-0 border-t justify-end pt-8">
                <Button onClick={handleSave} disabled={isSaving || isUploadingVideo} className="px-12 h-12 text-lg font-black shadow-xl">
                    {isSaving ? <Loader2 className="h-5 w-5 animate-spin mr-2" /> : <Save className="h-5 w-5 mr-2" />}
                    পরিবর্তন সেভ করুন
                </Button>
            </CardFooter>
        </Card>
    );
}

export function SystemUsageInfo() {
    return (
        <div className="grid gap-6 md:grid-cols-2">
            <Card className="border-blue-200 bg-blue-50 shadow-sm">
                <CardHeader className="pb-2">
                    <div className="flex items-center gap-2 text-blue-700">
                        <Database className="h-5 w-5" />
                        <CardTitle className="text-lg">ডাটাবেস লিমিট (ফ্রি)</CardTitle>
                    </div>
                </CardHeader>
                <CardContent className="space-y-2 text-sm text-blue-900">
                    <p>• <strong>রিড (Read):</strong> প্রতিদিন ৫০,০০০ বার</p>
                    <p>• <strong>রাইট (Write):</strong> প্রতিদিন ২০,০০০ বার</p>
                    <p>• <strong>স্টোরেজ:</strong> ১ জিবি ডাটা (টেক্সট)</p>
                    <p>• <strong>মেয়াদ:</strong> আজীবন ফ্রি (Spark Plan)</p>
                </CardContent>
            </Card>

            <Card className="border-emerald-200 bg-emerald-50 shadow-sm">
                <CardHeader className="pb-2">
                    <div className="flex items-center gap-2 text-emerald-700">
                        <Calculator className="h-5 w-5" />
                        <CardTitle className="text-lg">স্থায়িত্ব প্রাক্কলন</CardTitle>
                    </div>
                </CardHeader>
                <CardContent className="space-y-2 text-sm text-emerald-900">
                    <p>• <strong>১০০০ শিক্ষার্থীর জন্য:</strong> বছরে প্রায় ৫০-১০০ মেগাবাইট।</p>
                    <p>• <strong>ব্যবহারযোগ্য সময়:</strong> প্রায় ১০-১৫ বছর (সম্পূর্ণ ফ্রি)।</p>
                    <p>• <strong>ডেইলি অ্যাক্টিভিটি:</strong> ১০০০ হাজিরার কাজ অনায়াসেই ফ্রি লিমিটের মধ্যে থাকবে।</p>
                </CardContent>
            </Card>

            <Card className="md:col-span-2 border-slate-200">
                <CardHeader className="pb-2">
                    <div className="flex items-center gap-2">
                        <Info className="h-5 w-5 text-primary" />
                        <CardTitle className="text-lg">সতর্কতা ও পরামর্শ</CardTitle>
                    </div>
                </CardHeader>
                <CardContent className="text-sm space-y-2 leading-relaxed">
                    <p>১. বিদ্যালয়ের ছাত্র সংখ্যা ১০০০ হলেও আপনি এই ফ্রি লিমিট অতিক্রম করবেন না, যদি না প্রতিদিন অস্বাভাবিক বেশি রিড/রাইট করা হয়।</p>
                    <p>২. ১০ বছর পর যদি ডাটাবেস পূর্ণ হয়ে যায়, তবে পুরনো বছরের ডাটা এক্সপোর্ট করে রিমুভ করলে জায়গা খালি করা যাবে।</p>
                    <p>৩. বড় সাইজের ছবি আপলোড থেকে বিরত থাকলে স্টোরেজ আরও অনেক বেশি বছর স্থায়ী হবে।</p>
                </CardContent>
            </Card>
        </div>
    );
}

export function SchoolInfoSettings() {
    const { schoolInfo, updateSchoolInfo } = useSchoolInfo();
    const { toast } = useToast();
    const [info, setInfo] = useState(schoolInfo);
    const [logoPreview, setLogoPreview] = useState<string | null>(schoolInfo.logoUrl);

    useEffect(() => {
        setInfo(schoolInfo);
        setLogoPreview(schoolInfo.logoUrl);
    }, [schoolInfo]);

    const handleInputChange = (field: keyof SchoolInfo, value: string) => {
        setInfo(prev => ({...prev, [field]: value}));
    };

    const handleLogoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onloadend = () => {
                const result = reader.result as string;
                setLogoPreview(result);
                handleInputChange('logoUrl', result);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleSaveChanges = () => {
        updateSchoolInfo(info).then(() => {
            toast({ title: 'প্রতিষ্ঠানের তথ্য সংরক্ষিত হয়েছে' });
        }).catch(() => {});
    };
    
    return (
        <Card className="border-none shadow-none">
            <CardHeader className="px-0 pt-0">
                <CardTitle className="text-2xl font-black">প্রতিষ্ঠানের সাধারণ তথ্য</CardTitle>
                <CardDescription>আপনার বিদ্যালয়ের দাপ্তরিক তথ্য এখান থেকে পরিবর্তন করুন</CardDescription>
            </CardHeader>
            <CardContent className="px-0 space-y-8 pt-4">
                 <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    <div className="space-y-2">
                        <Label htmlFor="schoolName" className="font-bold">প্রতিষ্ঠানের নাম (বাংলা)</Label>
                        <Input id="schoolName" value={info.name} onChange={(e) => handleInputChange('name', e.target.value)} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="schoolNameEn" className="font-bold">School Name (English)</Label>
                        <Input id="schoolNameEn" value={info.nameEn || ''} onChange={(e) => handleInputChange('nameEn', e.target.value)} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="eiin" className="font-bold">EIIN</Label>
                        <Input id="eiin" value={info.eiin} onChange={(e) => handleInputChange('eiin', e.target.value)} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="schoolCode" className="font-bold">স্কুল কোড</Label>
                        <Input id=" schoolCode" value={info.code} onChange={(e) => handleInputChange('code', e.target.value)} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="schoolPhone" className="font-bold">মোবাইল নম্বর (পাবলিক)</Label>
                        <Input id="schoolPhone" value={info.phone || ''} onChange={(e) => handleInputChange('phone', e.target.value)} placeholder="০১৭XXXXXXXX" />
                    </div>
                    <div className="space-y-2 md:col-span-2">
                        <Label htmlFor="address" className="font-bold">ঠিকানা</Label>
                        <Textarea id="address" value={info.address} onChange={(e) => handleInputChange('address', e.target.value)} />
                    </div>
                 </div>

                 <div className="space-y-4 border-t pt-6">
                    <Label className="font-bold text-lg">প্রতিষ্ঠানের লোগো</Label>
                    <div className="flex items-center gap-6">
                        <div className="w-32 h-32 rounded-xl border-4 border-white shadow-xl bg-muted overflow-hidden shrink-0">
                            {logoPreview ? (
                                <Image src={logoPreview} alt="School Logo" width={128} height={128} className="object-contain w-full h-full" />
                            ) : (
                                <div className="flex flex-col items-center justify-center h-full gap-1 text-center text-muted-foreground">
                                    <Upload className="h-8 w-8" />
                                </div>
                            )}
                        </div>
                        <div className="space-y-3">
                            <Input id="logo" name="logo" type="file" className="hidden" onChange={handleLogoChange} accept="image/*" />
                            <Button type="button" variant="outline" onClick={() => document.getElementById('logo')?.click()}>
                                নতুন লোগো আপলোড করুন
                            </Button>
                            <p className="text-xs text-muted-foreground">বর্গাকার (Square) এবং পিএনজি (PNG) লোগো ব্যবহারের পরামর্শ দেওয়া হলো।</p>
                        </div>
                    </div>
                 </div>
            </CardContent>
            <CardFooter className="px-0 border-t justify-end pt-6">
                <Button onClick={handleSaveChanges} className="px-8 font-black">পরিবর্তন সেভ করুন</Button>
            </CardFooter>
        </Card>
    );
}

export function HolidaySettings() {
    const db = useFirestore();
    const { toast } = useToast();
    const { hasPermission } = useAuth();
    const canManageSettings = hasPermission('manage:settings');
    const [holidays, setHolidays] = useState<Holiday[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [startDate, setStartDate] = useState<Date | undefined>(undefined);
    const [endDate, setEndDate] = useState<Date | undefined>(undefined);
    const [newHolidayDescription, setNewHolidayDescription] = useState('');

    const fetchHolidays = useCallback(async () => {
        if (!db) return;
        setIsLoading(true);
        try {
            const data = await getHolidays(db);
            setHolidays(data);
        } catch (e) {} finally {
            setIsLoading(false);
        }
    }, [db]);

    useEffect(() => { fetchHolidays(); }, [fetchHolidays]);

    const handleAddHolidays = async () => {
        if (!db || !startDate || !newHolidayDescription) {
            toast({ variant: 'destructive', title: 'তথ্য অসম্পূর্ণ' });
            return;
        }
        const loopEndDate = endDate || startDate;
        let currentDate = new Date(startDate);
        const promises: Promise<any>[] = [];
        while (currentDate <= loopEndDate) {
            promises.push(addHoliday(db, { date: format(currentDate, 'yyyy-MM-dd'), description: newHolidayDescription }));
            currentDate.setDate(currentDate.getDate() + 1);
        }
        await Promise.all(promises);
        toast({ title: 'ছুটি যোগ হয়েছে' });
        setStartDate(undefined); setEndDate(undefined); setNewHolidayDescription('');
        fetchHolidays();
    };

    const handleDeleteHoliday = (id: string) => {
        if (!db) return;
        deleteHoliday(db, id).then(() => { toast({ title: 'ছুটি মুছে ফেলা হয়েছে' }); fetchHolidays(); });
    };

    const handleResetHolidays = async () => {
        if (!db) return;
        setIsLoading(true);
        try {
            const defaultHolidays = await createInitialHolidays(db);
            setHolidays(defaultHolidays);
            toast({ title: "ছুটির তালিকা রিসেট হয়েছে" });
        } catch (e) {} finally { setIsLoading(false); }
    };
    
    return (
        <div className="space-y-10">
            <Card className="border-none shadow-none">
                <CardHeader className="px-0 pt-0">
                    <CardTitle className="text-2xl font-black">অতিরিক্ত ছুটি ব্যবস্থাপনা</CardTitle>
                    <CardDescription>নতুন ছুটি যোগ করুন অথবা বিদ্যমান তালিকা পরিবর্তন করুন</CardDescription>
                </CardHeader>
                <CardContent className="px-0 pt-4 space-y-6">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gl:grid-cols-2 items-end gap-6 p-6 border-2 border-dashed rounded-xl bg-muted/20">
                        <div className="w-full space-y-2">
                            <Label className="font-bold">শুরুর তারিখ</Label>
                            <DatePicker value={startDate} onChange={setStartDate} />
                        </div>
                        <div className="w-full space-y-2">
                            <Label className="font-bold">শেষের তারিখ (ঐচ্ছিক)</Label>
                            <DatePicker value={endDate} onChange={setEndDate} placeholder="একদিনের বেশি হলে" />
                        </div>
                        <div className="w-full sm:col-span-2 space-y-2">
                            <Label className="font-bold">ছুটির কারণ</Label>
                            <Input value={newHolidayDescription} onChange={(e) => setNewHolidayDescription(e.target.value)} placeholder="উদা: পবিত্র ঈদ-উল-ফিতর" />
                        </div>
                        <div className="sm:col-span-2 flex justify-end">
                            <Button onClick={handleAddHolidays} disabled={!canManageSettings} className="px-10 font-bold">ছুটি যোগ করুন</Button>
                        </div>
                    </div>

                    <div className="space-y-4">
                        <div className="flex justify-between items-center">
                            <h3 className="font-black text-lg">চলতি বছরের ছুটির তালিকা</h3>
                            <AlertDialog>
                                <AlertDialogTrigger asChild>
                                    <Button variant="outline" size="sm" className="h-8 text-xs" disabled={!canManageSettings}>রিসেট করুন</Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                    <AlertDialogHeader><AlertDialogTitle>রিসেট করতে চান?</AlertDialogTitle><AlertDialogDescription>এটি বর্তমান তালিকা মুছে ডিফল্ট ছুটিতে রিসেট করবে।</AlertDialogDescription></AlertDialogHeader>
                                    <AlertDialogFooter>
                                        <AlertDialogCancel>বাতিল</AlertDialogCancel>
                                        <AlertDialogAction onClick={handleResetHolidays}>নিশ্চিত করুন</AlertDialogAction>
                                    </AlertDialogFooter>
                                </AlertDialogContent>
                            </AlertDialog>
                        </div>
                        <div className="border rounded-xl overflow-hidden bg-white shadow-sm">
                            <Table>
                                <TableHeader className="bg-muted/50">
                                    <TableRow>
                                        <TableHead className="w-16">ক্রমিক</TableHead>
                                        <TableHead>তারিখ ও বার</TableHead>
                                        <TableHead>কারণ</TableHead>
                                        <TableHead className="text-right">কার্যক্রম</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {isLoading ? (
                                        <TableRow><TableCell colSpan={4} className="text-center py-10 italic">লোড হচ্ছে...</TableCell></TableRow>
                                    ) : (
                                        holidays.map((h, i) => (
                                            <TableRow key={h.id}>
                                                <TableCell>{toBengaliNumber(i + 1)}</TableCell>
                                                <TableCell>
                                                    <p className="font-bold">{format(new Date(h.date.replace(/-/g, '/')), "d MMMM yyyy", { locale: bn })}</p>
                                                    <p className="text-[10px] text-muted-foreground">{format(new Date(h.date.replace(/-/g, '/')), "EEEE", { locale: bn })}</p>
                                                </TableCell>
                                                <TableCell className="font-medium">{h.description}</TableCell>
                                                <TableCell className="text-right">
                                                    <Button variant="ghost" size="icon" className="text-red-500" onClick={() => handleDeleteHoliday(h.id)}><Trash2 className="h-4 w-4" /></Button>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}

function PermissionDialog({ user, open, onOpenChange, onPermissionsUpdate }: { user: SystemUser, open: boolean, onOpenChange: (open: boolean) => void, onPermissionsUpdate: () => void }) {
    const db = useFirestore();
    const { toast } = useToast();
    const [permissions, setPermissions] = useState<Set<string>>(new Set());
    const [marksPermissions, setMarksPermissions] = useState<Record<string, string[]>>({});
    const [selectedClass, setSelectedClass] = useState<string>('6');
    const [searchTerm, setSearchTerm] = useState<string>('');
    const [isSaving, setIsSaving] = useState(false);
    const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});

    useEffect(() => {
        if (user) {
            const raw = user.permissions?.length ? user.permissions : (defaultPermissions[user.role] || []);
            setPermissions(expandUserPermissionsForEditor(raw));
            setMarksPermissions(user.marksPermissions || {});
        }
    }, [user]);

    const handleSave = async () => {
        if (!db || !user?.uid) {
            toast({ variant: 'destructive', title: 'সার্ভার সংযোগ পাওয়া যায়নি' });
            return;
        }
        setIsSaving(true);
        try {
            const finalPerms = Array.from(new Set([
                GRANULAR_PERMISSIONS_VERSION,
                ...Array.from(permissions).filter(Boolean),
            ]));
            const savePromise = updateUserPermissions(db, user.uid, finalPerms, marksPermissions);
            await Promise.race([
                savePromise,
                new Promise<void>((resolve) => setTimeout(resolve, 4000)),
            ]);
            toast({ title: 'পারমিশন আপডেট হয়েছে ✓' });
            onPermissionsUpdate();
            onOpenChange(false);
        } catch (err: any) {
            console.error('Permission save failed:', err);
            toast({
                variant: 'destructive',
                title: 'পারমিশন সেভ করা যায়নি',
                description: err?.message || 'অনুগ্রহ করে পুনরায় চেষ্টা করুন।',
            });
        } finally {
            setIsSaving(false);
        }
    };

    const toggleSectionAccess = (section: PermissionSection, checked: boolean) => {
        setPermissions(prev => {
            const next = new Set(prev);
            if (checked) {
                next.add(section.sectionPermissionId);
            } else {
                getAllIdsInSection(section).forEach(id => next.delete(id));
            }
            return next;
        });
    };

    const toggleAllInSection = (section: PermissionSection) => {
        const ids = getAllIdsInSection(section);
        const allChecked = ids.every(id => permissions.has(id));
        setPermissions(prev => {
            const next = new Set(prev);
            if (allChecked) {
                ids.forEach(id => next.delete(id));
            } else {
                ids.forEach(id => next.add(id));
            }
            return next;
        });
    };

    const toggleOptionFlag = (
        section: PermissionSection,
        opt: PermissionOption,
        kind: 'view' | 'manage',
        checked: boolean
    ) => {
        setPermissions(prev => {
            const next = new Set(prev);
            if (kind === 'view' && opt.viewId) {
                if (checked) {
                    next.add(opt.viewId);
                    next.add(section.sectionPermissionId);
                } else {
                    next.delete(opt.viewId);
                    if (opt.manageId) next.delete(opt.manageId);
                }
            } else if (kind === 'manage' && opt.manageId) {
                if (checked) {
                    next.add(opt.manageId);
                    if (opt.viewId) next.add(opt.viewId);
                    next.add(section.sectionPermissionId);
                } else {
                    next.delete(opt.manageId);
                }
            }
            return next;
        });
    };

    const selectAllGlobal = () => {
        setPermissions(new Set([GRANULAR_PERMISSIONS_VERSION, ...availablePermissions.map(p => p.id)]));
    };

    const clearAllGlobal = () => {
        setPermissions(new Set([GRANULAR_PERMISSIONS_VERSION]));
    };

    const filteredSections = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        if (!q) return permissionSections;
        return permissionSections
            .map(sec => {
                const secMatch = sec.title.toLowerCase().includes(q) || sec.sectionPermissionLabel.toLowerCase().includes(q);
                if (secMatch) return sec;
                const matchingOpts = sec.options.filter(o => o.label.toLowerCase().includes(q));
                if (matchingOpts.length === 0) return null;
                return { ...sec, options: matchingOpts };
            })
            .filter(Boolean) as PermissionSection[];
    }, [searchTerm]);

    const toggleSubject = (cls: string, sub: string) => {
        setMarksPermissions(prev => {
            const next = { ...prev };
            const currentSubs = next[cls] || [];
            if (currentSubs.includes(sub)) {
                next[cls] = currentSubs.filter(s => s !== sub);
            } else {
                next[cls] = [...currentSubs, sub];
            }
            if (next[cls].length === 0) delete next[cls];
            return next;
        });
    };

    const totalApprovedSubjects = useMemo(() => {
        return Object.values(marksPermissions).reduce((acc, subs) => acc + subs.length, 0);
    }, [marksPermissions]);

    const availableSubjects = getSubjects(selectedClass);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-5xl max-h-[calc(100vh-150px)] top-[calc(50%+12px)] z-[160] overflow-y-auto font-kalpurush p-0 border-none shadow-2xl rounded-2xl">
                <DialogHeader className="p-6 bg-primary text-white border-b-0 shrink-0">
                    <DialogTitle className="text-2xl font-black">পারমিশন সেটিংস - {user.email}</DialogTitle>
                </DialogHeader>
                
                <div className="p-4 sm:p-8 space-y-8 bg-white">
                    <div className="space-y-5">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b-2 border-primary/10 pb-3">
                            <h3 className="font-black text-xl text-primary flex items-center gap-2">
                                <ShieldAlert className="h-6 w-6" /> সাধারণ পারমিশন (মডিউল ও অপশন ভিত্তিক)
                            </h3>
                            <div className="flex flex-wrap items-center gap-2">
                                <Button type="button" variant="outline" size="sm" onClick={selectAllGlobal} className="h-8 text-xs font-black border-primary/30 text-primary hover:bg-primary/5">
                                    সবগুলো টিক দিন
                                </Button>
                                <Button type="button" variant="outline" size="sm" onClick={clearAllGlobal} className="h-8 text-xs font-black border-rose-200 text-rose-600 hover:bg-rose-50">
                                    সব বাতিল করুন
                                </Button>
                            </div>
                        </div>

                        <div className="relative">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <Input
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                                placeholder="সেকশন বা অপশন খুঁজুন... (যেমন: হোম, কুইক ভর্তি, ফলাফল, নম্বর ইনপুট, হিসাব, সেটিংস)"
                                className="pl-10 h-10 border-2 rounded-xl text-sm font-bold"
                            />
                        </div>
                        
                        <div className="space-y-4">
                            {filteredSections.map(section => {
                                const sectionIds = getAllIdsInSection(section);
                                const activeCount = sectionIds.filter(id => permissions.has(id)).length;
                                const allChecked = sectionIds.every(id => permissions.has(id));
                                const sectionEnabled = permissions.has(section.sectionPermissionId);
                                const isCollapsed = !!collapsedSections[section.key] && !searchTerm.trim();

                                return (
                                    <div
                                        key={section.key}
                                        className={cn(
                                            "border-2 rounded-2xl overflow-hidden transition-all",
                                            sectionEnabled ? "border-primary/30 bg-white shadow-sm" : "border-slate-200 bg-slate-50/50"
                                        )}
                                    >
                                        {/* Section Header Row */}
                                        <div className={cn(
                                            "flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b",
                                            sectionEnabled ? "bg-primary/5 border-primary/15" : "bg-slate-100/70 border-slate-200"
                                        )}>
                                            <div className="flex items-center gap-3 min-w-0">
                                                <Checkbox
                                                    id={`sec-${section.key}`}
                                                    checked={sectionEnabled}
                                                    onCheckedChange={c => toggleSectionAccess(section, !!c)}
                                                />
                                                <Label htmlFor={`sec-${section.key}`} className="cursor-pointer">
                                                    <span className="text-sm sm:text-base font-black text-slate-900 block leading-tight">
                                                        {section.title}
                                                    </span>
                                                    <span className="text-[11px] font-bold text-primary">
                                                        {section.sectionPermissionLabel}
                                                    </span>
                                                </Label>
                                            </div>

                                            <div className="flex items-center gap-2 ml-auto">
                                                <Badge variant="secondary" className="text-[11px] font-black">
                                                    {toBengaliNumber(activeCount)}/{toBengaliNumber(sectionIds.length)}
                                                </Badge>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => toggleAllInSection(section)}
                                                    className="h-7 px-2.5 text-[11px] font-black bg-white"
                                                >
                                                    {allChecked ? 'সব বাতিল' : 'সব অপশন'}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-7 w-7"
                                                    onClick={() => setCollapsedSections(prev => ({ ...prev, [section.key]: !prev[section.key] }))}
                                                >
                                                    {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                                </Button>
                                            </div>
                                        </div>

                                        {/* Section Options Rows */}
                                        {!isCollapsed && (
                                            <div className="divide-y divide-slate-100">
                                                {section.options.map(opt => {
                                                    const hasView = opt.viewId ? permissions.has(opt.viewId) : false;
                                                    const hasManage = opt.manageId ? permissions.has(opt.manageId) : false;
                                                    const anyActive = hasView || hasManage;

                                                    return (
                                                        <div
                                                            key={opt.key}
                                                            className={cn(
                                                                "flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-2.5 transition-colors",
                                                                anyActive ? "bg-white" : "bg-slate-50/40"
                                                            )}
                                                        >
                                                            <div className="flex items-center gap-2 min-w-0">
                                                                <span className={cn(
                                                                    "w-2 h-2 rounded-full shrink-0",
                                                                    hasManage ? "bg-emerald-500" : hasView ? "bg-sky-500" : "bg-slate-300"
                                                                )} />
                                                                <span className="text-xs sm:text-sm font-bold text-slate-800">
                                                                    {opt.label}
                                                                </span>
                                                            </div>

                                                            <div className="flex flex-wrap items-center gap-3 pl-4 sm:pl-0 shrink-0">
                                                                {opt.viewId && (
                                                                    <label
                                                                        htmlFor={`perm-${opt.viewId}`}
                                                                        className={cn(
                                                                            "flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-all select-none",
                                                                            hasView
                                                                                ? "bg-sky-50 border-sky-300 text-sky-900"
                                                                                : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
                                                                        )}
                                                                    >
                                                                        <Checkbox
                                                                            id={`perm-${opt.viewId}`}
                                                                            checked={hasView}
                                                                            onCheckedChange={c => toggleOptionFlag(section, opt, 'view', !!c)}
                                                                        />
                                                                        <span>{opt.viewLabel || 'শুধু দেখবে'}</span>
                                                                    </label>
                                                                )}

                                                                {opt.manageId && (
                                                                    <label
                                                                        htmlFor={`perm-${opt.manageId}`}
                                                                        className={cn(
                                                                            "flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-all select-none",
                                                                            hasManage
                                                                                ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                                                                                : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
                                                                        )}
                                                                    >
                                                                        <Checkbox
                                                                            id={`perm-${opt.manageId}`}
                                                                            checked={hasManage}
                                                                            onCheckedChange={c => toggleOptionFlag(section, opt, 'manage', !!c)}
                                                                        />
                                                                        <span>{opt.manageLabel || 'ম্যানেজ করবে'}</span>
                                                                    </label>
                                                                )}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    <Separator className="my-8" />

                    <div className="space-y-6">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <h3 className="font-black text-xl text-emerald-700 border-b-2 border-emerald-100 pb-2 flex items-center gap-2">
                                <FilePen className="h-6 w-6" /> শ্রেণি ও বিষয় ভিত্তিক নম্বর এন্ট্রি পারমিশন
                            </h3>
                            <div className="flex items-center gap-3 bg-emerald-50 px-4 py-2 rounded-xl border border-emerald-200 shadow-sm">
                                <Label className="text-[10px] font-black uppercase text-emerald-900 whitespace-nowrap">শ্রেণি নির্বাচন:</Label>
                                <Select value={selectedClass} onValueChange={setSelectedClass}>
                                    <SelectTrigger className="h-8 w-28 text-[11px] font-black bg-white border-2 border-emerald-200"><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        {Object.entries(classNamesMap).map(([id, label]) => (
                                            <SelectItem key={id} value={id}>{label} শ্রেণি</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-4 gap-3">
                            {availableSubjects.map(s => {
                                const isChecked = marksPermissions[selectedClass]?.includes(s.name);
                                return (
                                    <div key={s.name} className={cn(
                                        "flex items-center gap-3 p-3 border-2 rounded-xl transition-all",
                                        isChecked ? "bg-emerald-50 border-emerald-300 shadow-sm" : "bg-muted/10 border-transparent"
                                    )}>
                                        <Checkbox 
                                            id={`sub-${selectedClass}-${s.name}`}
                                            checked={isChecked} 
                                            onCheckedChange={() => toggleSubject(selectedClass, s.name)} 
                                        />
                                        <Label htmlFor={`sub-${selectedClass}-${s.name}`} className="text-[11px] font-black leading-tight cursor-pointer">{s.name}</Label>
                                    </div>
                                );
                            })}
                        </div>
                        
                        <div className="mt-6 p-4 bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200">
                            <div className="flex items-center justify-between mb-3">
                                <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">অনুমোদিত বিষয়ের সারসংক্ষেপ</p>
                                <Badge className="bg-emerald-600 font-black h-6 px-3">{toBengaliNumber(totalApprovedSubjects)} টি অনুমোদিত</Badge>
                            </div>
                            {Object.keys(marksPermissions).length > 0 ? (
                                <div className="flex flex-wrap gap-2">
                                    {Object.entries(marksPermissions).map(([cls, subs]) => (
                                        subs.map(sub => (
                                            <Badge key={`${cls}-${sub}`} variant="secondary" className="text-[10px] font-bold bg-white text-emerald-800 border-2 border-emerald-100 shadow-sm h-7 px-3">
                                                {classNamesMap[cls] || cls} - {sub}
                                            </Badge>
                                        ))
                                    ))}
                                </div>
                            ) : (
                                <p className="text-xs italic text-muted-foreground font-medium">এখনো কোনো বিষয় নির্বাচন করা হয়নি।</p>
                            )}
                        </div>
                    </div>
                </div>

                <DialogFooter className="p-6 bg-slate-50 border-t sticky bottom-0 z-20">
                    <div className="flex gap-3 w-full">
                        <DialogClose asChild>
                            <Button variant="outline" className="flex-1 font-bold h-12">বাতিল</Button>
                        </DialogClose>
                        <Button onClick={handleSave} disabled={isSaving} className="flex-1 min-w-[200px] font-black h-12 text-lg shadow-xl shadow-primary/20">
                            {isSaving ? 'সেভ হচ্ছে...' : 'সবগুলো পারমিশন সেভ করুন'}
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export function UserManagementSettings() {
    const db = useFirestore();
    const { toast } = useToast();
    const { user: currentUser } = useAuth();
    const [users, setUsers] = useState<SystemUser[]>([]);
    const [allStaff, setAllStaff] = useState<Staff[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [selectedUser, setSelectedUser] = useState<SystemUser | null>(null);
    const [isPermissionDialogOpen, setIsPermissionDialogOpen] = useState(false);
    const [, setTick] = useState(0);

    // Auto re-render every 30 seconds to keep live relative timestamps and online status accurate
    useEffect(() => {
        const timer = setInterval(() => setTick(t => t + 1), 30000);
        return () => clearInterval(timer);
    }, []);

    useEffect(() => {
        if (!db || !currentUser || currentUser.role !== 'admin') return;
        setIsLoading(true);
        const unsubscribe = onSnapshot(collection(db, 'users'), (snapshot) => {
            setUsers(snapshot.docs.map(userFromDoc).sort((a, b) => (a.email || '').localeCompare(b.email || '')));
            setIsLoading(false);
        }, async (error: FirestoreError) => {
            if (error.code === 'permission-denied') {
                errorEmitter.emit('permission-error', new FirestorePermissionError({
                    path: 'users',
                    operation: 'list',
                }));
            }
        });
        getDocs(collection(db, 'staff')).then(snap => setAllStaff(snap.docs.map(staffFromDoc)));
        return () => unsubscribe();
    }, [db, currentUser]);

    const staffInfoMap = useMemo(() => {
        const map = new Map<string, { name: string, photo: string }>();
        allStaff.forEach(s => { 
            if (s.email) map.set(s.email.toLowerCase().trim(), { name: s.nameBn, photo: s.photoUrl }); 
        });
        return map;
    }, [allStaff]);

    const isUserLiveOnline = useCallback((u: SystemUser): boolean => {
        if (u.uid === currentUser?.uid) return true;
        if (!u.isOnline) return false;
        const effectiveTime = u.lastActiveAt || u.lastLoginAt;
        if (effectiveTime) {
            const diffMs = Date.now() - effectiveTime.getTime();
            return diffMs < 3 * 60 * 1000; // active within 3 minutes
        }
        return !!u.isOnline;
    }, [currentUser?.uid]);

    const renderUserStatus = (isOnline: boolean) => {
        if (isOnline) {
            return (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-black bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-sm whitespace-nowrap">
                    <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600"></span>
                    </span>
                    অনলাইন
                </span>
            );
        }
        return (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-500 border border-slate-200 whitespace-nowrap">
                <span className="w-2 h-2 rounded-full bg-slate-400"></span>
                অফলাইন
            </span>
        );
    };

    const renderLastActive = (u: SystemUser, isOnline: boolean) => {
        if (isOnline) {
            return (
                <span className="text-emerald-700 font-black text-xs flex items-center gap-1.5 whitespace-nowrap">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                    এখন সক্রিয়
                </span>
            );
        }

        const time = u.lastActiveAt || u.lastLoginAt;
        if (!time) {
            return <span className="text-slate-400 font-medium text-xs">কখনো নয়</span>;
        }

        const diffMs = Date.now() - time.getTime();
        const diffMin = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMin / 60);

        let relativeText = '';
        if (diffMin < 1) {
            relativeText = 'এইমাত্র সক্রিয়';
        } else if (diffMin < 60) {
            relativeText = `${toBengaliNumber(diffMin)} মিনিট আগে`;
        } else if (diffHours < 24) {
            relativeText = `${toBengaliNumber(diffHours)} ঘণ্টা আগে`;
        } else {
            const diffDays = Math.floor(diffHours / 24);
            if (diffDays === 1) {
                relativeText = 'গতকাল';
            } else if (diffDays < 7) {
                relativeText = `${toBengaliNumber(diffDays)} দিন আগে`;
            } else {
                relativeText = format(time, 'PP', { locale: bn });
            }
        }

        return (
            <div className="flex flex-col whitespace-nowrap">
                <span className="text-slate-800 font-bold text-xs">{relativeText}</span>
                <span className="text-[10px] text-muted-foreground">{format(time, 'p', { locale: bn })}</span>
            </div>
        );
    };

    const handleUpdateRole = async (uid: string, newRole: UserRole) => {
        await updateUserRole(db!, uid, newRole);
        toast({ title: 'রোল আপডেট হয়েছে' });
    };

    const handleDeleteUser = async (uid: string) => {
        if (!db) return;
        try {
            await deleteUserRecord(db, uid);
            toast({ title: 'ব্যবহারকারী মুছে ফেলা হয়েছে' });
        } catch (e) {
            toast({ variant: 'destructive', title: 'ত্রুটি', description: 'ইউজার মোছা সম্ভব হয়নি।' });
        }
    };

    return (
        <Card className="border-none shadow-none w-full min-w-0">
            <CardHeader className="px-0 pt-0">
                <CardTitle className="text-2xl font-black">ব্যবহারকারী ও নিরাপত্তা</CardTitle>
                <CardDescription>সিস্টেমে প্রবেশাধিকার এবং ইউজার রোল নিয়ন্ত্রণ করুন</CardDescription>
            </CardHeader>
            <CardContent className="px-0 pt-4">
                <div className="border rounded-xl overflow-hidden bg-white shadow-sm w-full">
                    <Table className="min-w-[650px]">
                        <TableHeader className="bg-muted/50">
                            <TableRow>
                                <TableHead className="whitespace-nowrap">নাম ও ইমেইল</TableHead>
                                <TableHead className="whitespace-nowrap">রোল (Role)</TableHead>
                                <TableHead className="whitespace-nowrap">অবস্থা</TableHead>
                                <TableHead className="whitespace-nowrap">সবশেষ ব্যবহার</TableHead>
                                <TableHead className="text-right whitespace-nowrap">একশন</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {users.map(u => {
                                const staffInfo = staffInfoMap.get(u.email?.toLowerCase().trim() || '');
                                const isMe = u.uid === currentUser?.uid;
                                const finalPhoto = staffInfo?.photo || u.photoUrl;
                                const finalName = staffInfo?.name || u.displayName || 'Admin';
                                const isOnline = isUserLiveOnline(u);

                                return (
                                    <TableRow key={u.uid} className={isMe ? "bg-primary/5" : ""}>
                                        <TableCell>
                                            <div className="flex items-center gap-3">
                                                <Avatar className="h-9 w-9 border shadow-sm">
                                                    <AvatarImage src={finalPhoto} />
                                                    <AvatarFallback>{u.email?.charAt(0).toUpperCase()}</AvatarFallback>
                                                </Avatar>
                                                <div>
                                                    <p className="font-bold text-sm">{finalName}</p>
                                                    <p className="text-[10px] text-muted-foreground">{u.email}</p>
                                                </div>
                                            </div>
                                        </TableCell>
                                        <TableCell>
                                            <Select value={u.role} onValueChange={(v) => handleUpdateRole(u.uid, v as UserRole)} disabled={isMe}>
                                                <SelectTrigger className="h-8 w-28 text-xs font-bold"><SelectValue /></SelectTrigger>
                                                <SelectContent><SelectItem value="admin">এডমিন</SelectItem><SelectItem value="teacher">শিক্ষক</SelectItem></SelectContent>
                                            </Select>
                                        </TableCell>
                                        <TableCell>
                                            {renderUserStatus(isOnline)}
                                        </TableCell>
                                        <TableCell>
                                            {renderLastActive(u, isOnline)}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <div className="flex justify-end gap-2">
                                                <Button variant="outline" size="sm" className="h-8 px-4 font-bold" onClick={() => { setSelectedUser(u); setIsPermissionDialogOpen(true); }} disabled={u.role === 'admin'}>পারমিশন</Button>
                                                {!isMe && (
                                                    <AlertDialog>
                                                        <AlertDialogTrigger asChild>
                                                            <Button variant="ghost" size="icon" className="h-8 w-8 text-rose-500 hover:text-rose-700 hover:bg-rose-50">
                                                                <Trash2 className="h-4 w-4" />
                                                            </Button>
                                                        </AlertDialogTrigger>
                                                        <AlertDialogContent>
                                                            <AlertDialogHeader>
                                                                <AlertDialogTitle>ব্যবহারকারী মুছুন</AlertDialogTitle>
                                                                <AlertDialogDescription>
                                                                    আপনি কি নিশ্চিতভাবে {u.email} ইউজারটিকে সিস্টেম থেকে মুছে ফেলতে চান? এই কাজটি আর ফিরিয়ে আনা যাবে না।
                                                                </AlertDialogDescription>
                                                            </AlertDialogHeader>
                                                            <AlertDialogFooter>
                                                                <AlertDialogCancel>বাতিল</AlertDialogCancel>
                                                                <AlertDialogAction onClick={() => handleDeleteUser(u.uid)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                                                                    মুছে ফেলুন
                                                                </AlertDialogAction>
                                                            </AlertDialogFooter>
                                                        </AlertDialogContent>
                                                    </AlertDialog>
                                                )}
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </div>
            </CardContent>
            {selectedUser && <PermissionDialog user={selectedUser} open={isPermissionDialogOpen} onOpenChange={setIsPermissionDialogOpen} onPermissionsUpdate={() => {}} />}
        </Card>
    );
}

export function ProfileSettings() {
    const db = useFirestore();
    const { user } = useAuth();
    const { toast } = useToast();
    
    const [displayPhoto, setDisplayPhoto] = useState<string | null>(null);
    const [displayName, setDisplayName] = useState<string | null>(null);
    const [displayDesignation, setDisplayDesignation] = useState<string | null>(null);

    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (!user || !db) return;

        let unsubscribe: (() => void) | undefined;
        
        if (user.role === 'teacher' && user.email) {
            const staffQuery = query(collection(db, 'staff'), where('email', '==', user.email.toLowerCase().trim()), limit(1));
            unsubscribe = onSnapshot(staffQuery, (snapshot) => {
                if (!snapshot.empty) {
                    const staffData = snapshot.docs[0].data();
                    setDisplayPhoto(staffData.photoUrl);
                    setDisplayName(staffData.nameBn);
                    setDisplayDesignation(staffData.designation);
                } else {
                    setDisplayPhoto(user.photoUrl || null);
                    setDisplayName(user.displayName || null);
                    setDisplayDesignation('শিক্ষক');
                }
            }, (error) => {
                if (error.code === 'permission-denied') {
                    errorEmitter.emit('permission-error', new FirestorePermissionError({
                        path: 'staff',
                        operation: 'get',
                    }));
                }
            });
        } else {
            setDisplayPhoto(user.photoUrl || null);
            setDisplayName(user.displayName || 'Admin');
            setDisplayDesignation('সিস্টেম এডমিনিস্ট্রেটর');
        }

        return () => {
            if (unsubscribe) unsubscribe();
        };
    }, [user, db]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (newPassword !== confirmPassword) { toast({ variant: 'destructive', title: 'পাসওয়ার্ড মিলেনি' }); return; }
        setIsSaving(true);
        const result = await changePassword(currentPassword, newPassword);
        setIsSaving(false);
        if (result.success) {
            toast({ title: 'পাসওয়ার্ড পরিবর্তিত হয়েছে' });
            setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
        } else toast({ variant: 'destructive', title: result.error });
    }

    return (
        <div className="space-y-10">
            <Card className="border-none shadow-none">
                <CardHeader className="px-0 pt-0">
                    <CardTitle className="text-2xl font-black">আমার প্রোফাইল</CardTitle>
                    <CardDescription>আপনার ব্যক্তিগত তথ্য এবং নিরাপত্তা সেটিংস</CardDescription>
                </CardHeader>
                <CardContent className="px-0 pt-4">
                    <div className="flex flex-col sm:flex-row items-center gap-8 p-8 border-2 rounded-2xl bg-white shadow-sm mb-8">
                        <Avatar className="h-32 w-32 border-4 border-primary/10 shadow-lg">
                            <AvatarImage src={displayPhoto || undefined} />
                            <AvatarFallback className="text-3xl">{user?.email?.charAt(0).toUpperCase()}</AvatarFallback>
                        </Avatar>
                        <div className="space-y-1 text-center sm:text-left">
                            <h2 className="text-2xl font-black text-slate-800">{displayName || 'ব্যবহারকারী'}</h2>
                            <p className="font-bold text-primary">{displayDesignation || (user?.role === 'admin' ? 'সিস্টেম এডমিনিস্ট্রেটর' : 'শিক্ষক')}</p>
                            <p className="text-sm text-muted-foreground">{user?.email}</p>
                            <div className="pt-3"><Badge variant="outline" className="font-black bg-muted/50 border-none px-4">আইডি: {user?.uid.slice(0, 8)}</Badge></div>
                        </div>
                    </div>

                    <div className="max-w-md">
                        <h3 className="font-black text-lg mb-4">পাসওয়ার্ড পরিবর্তন করুন</h3>
                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div className="space-y-2"><Label className="font-bold">বর্তমান পাসওয়ার্ড</Label><Input type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} required /></div>
                            <div className="space-y-2"><Label className="font-bold">নতুন পাসওয়ার্ড</Label><Input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required /></div>
                            <div className="space-y-2"><Label className="font-bold">পুনরায় লিখুন</Label><Input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required /></div>
                            <Button type="submit" disabled={isSaving} className="w-full h-11 font-black shadow-md">{isSaving ? 'সেভ হচ্ছে...' : 'পাসওয়ার্ড আপডেট করুন'}</Button>
                        </form>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}

export function BackupAndExportSettings() {
    const db = useFirestore();
    const { toast } = useToast();
    const [isExporting, setIsExporting] = useState(false);

    const collectionsToExport = [
        'students', 'staff', 'attendance', 'feeCollections', 
        'transactions', 'results', 'notices', 'holidays', 
        'classRoutines', 'proxyClasses'
    ];

    const handleFullBackup = async (format: 'json' | 'excel') => {
        if (!db) return;
        setIsExporting(true);
        try {
            const fullData: any = {};
            
            for (const collName of collectionsToExport) {
                const snap = await getDocs(collection(db, collName));
                fullData[collName] = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            }

            const timestamp = new Date().toISOString().split('T')[0];
            const fileName = `BPHS_Backup_${timestamp}`;

            if (format === 'json') {
                const jsonStr = JSON.stringify(fullData, null, 2);
                const blob = new Blob([jsonStr], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${fileName}.json`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
            } else {
                const wb = XLSX.utils.book_new();
                for (const sheetName in fullData) {
                    const sanitizedData = fullData[sheetName].map((row: any) => {
                        const newRow = { ...row };
                        for (const key in newRow) {
                            if (typeof newRow[key] === 'string' && newRow[key].length > 32000) {
                                newRow[key] = "[Large Data - Excluded from Excel]";
                            }
                        }
                        return newRow;
                    });
                    const ws = XLSX.utils.json_to_sheet(sanitizedData);
                    XLSX.utils.book_append_sheet(wb, ws, sheetName.substring(0, 31)); 
                }
                XLSX.writeFile(wb, `${fileName}.xlsx`);
            }

            toast({ title: 'ব্যাকআপ সফল হয়েছে', description: `সিস্টেমের পূর্ণাঙ্গ ডেটা এক্সপোর্ট করা হয়েছে।` });
        } catch (error: any) {
            if (error.code === 'permission-denied') {
                errorEmitter.emit('permission-error', new FirestorePermissionError({
                    path: 'backup-export',
                    operation: 'list',
                }));
            }
            console.error(error);
            toast({ variant: 'destructive', title: 'এক্সপোর্ট ব্যর্থ হয়েছে', description: 'সার্ভার থেকে তথ্য পাওয়া যায়নি।' });
        } finally {
            setIsExporting(false);
        }
    };

    return (
        <Card className="border-none shadow-none">
            <CardHeader className="px-0 pt-0">
                <CardTitle className="text-2xl font-black">ডেটা ব্যাকআপ ও এক্সপোর্ট</CardTitle>
                <CardDescription>পুরো সিস্টেমের ডেটা নিরাপদ রাখতে ব্যাকআপ ফাইল ডাউনলোড করুন</CardDescription>
            </CardHeader>
            <CardContent className="px-0 pt-6 space-y-10">
                <div className="grid gap-6 md:grid-cols-2">
                    <Card className="border-2 border-emerald-100 bg-emerald-50/20 p-6 flex flex-col gap-4 relative overflow-hidden group">
                        <div className="absolute -right-6 -bottom-6 opacity-10 group-hover:scale-110 transition-transform duration-500">
                            <FileSpreadsheet className="h-32 w-32 text-emerald-900" />
                        </div>
                        <div className="space-y-1">
                            <h4 className="font-black text-xl text-emerald-950 flex items-center gap-2"><FileSpreadsheet className="h-5 w-5" /> Excel ব্যাকআপ</h4>
                            <p className="text-xs text-muted-foreground font-bold">সকল তথ্য আলাদা শিট আকারে এক্সেল ফাইলে সেভ হবে।</p>
                        </div>
                        <p className="text-sm leading-relaxed text-emerald-900 italic">"পাস করা শিক্ষার্থী, স্টাফ তালিকা এবং হিসাবের রেকর্ড সংরক্ষণের জন্য এটি সর্বোত্তম।"</p>
                        <Button onClick={() => handleFullBackup('excel')} disabled={isExporting} className="mt-4 bg-emerald-600 hover:bg-emerald-700 shadow-md font-black h-12">
                            {isExporting ? <Loader2 className="h-5 w-5 animate-spin mr-2" /> : <Download className="h-5 w-5 mr-2" />}
                            Excel ডাউনলোড করুন
                        </Button>
                    </Card>

                    <Card className="border-2 border-indigo-100 bg-indigo-50/20 p-6 flex flex-col gap-4 relative overflow-hidden group">
                        <div className="absolute -right-6 -bottom-6 opacity-10 group-hover:scale-110 transition-transform duration-500">
                            <FileJson className="h-32 w-32 text-indigo-900" />
                        </div>
                        <div className="space-y-1">
                            <h4 className="font-black text-xl text-indigo-950 flex items-center gap-2"><FileJson className="h-5 w-5" /> JSON রিকভারি ফাইল</h4>
                            <p className="text-xs text-muted-foreground font-bold">পুরো ডাটাবেস স্ন্যাপশট JSON ফরম্যাটে ডাউনলোড হবে।</p>
                        </div>
                        <p className="text-sm leading-relaxed text-indigo-900 italic">"ভবিষ্যতে সিস্টেম রিসেট বা অন্য কোনো ডাটাবেসে তথ্য স্থানান্তরের জন্য এটি প্রয়োজন।"</p>
                        <Button onClick={() => handleFullBackup('json')} disabled={isExporting} className="mt-4 bg-indigo-600 hover:bg-indigo-700 shadow-md font-black h-12">
                            {isExporting ? <Loader2 className="h-5 w-5 animate-spin mr-2" /> : <Download className="h-5 w-5 mr-2" />}
                            JSON ডাউনলোড করুন
                        </Button>
                    </Card>
                </div>

                <div className="p-6 border-2 border-amber-100 bg-amber-50 rounded-2xl flex items-start gap-4">
                    <div className="p-3 bg-amber-100 rounded-full shrink-0"><ShieldAlert className="h-6 w-6 text-amber-600" /></div>
                    <div className="space-y-1">
                        <h5 className="font-black text-amber-900">গুরুত্বপূর্ণ সতর্কতা</h5>
                        <p className="text-sm text-amber-800 leading-relaxed font-bold">
                            আপনার ডাটাবেস ব্যাকআপ ফাইলে শিক্ষার্থীদের ফোন নম্বর, ঠিকানা এবং অন্যান্য ব্যক্তিগত তথ্য থাকে। তাই ব্যাকআপ ফাইলটি নিরাপদ স্থানে সংরক্ষণ করুন এবং অননুমোদিত কাউকে ফাইলটি দেবেন না। মাসে অন্তত একবার ব্যাকআপ ডাউনলোড করার পরামর্শ দেওয়া হচ্ছে।
                        </p>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}

// --- Main Page Component ---
