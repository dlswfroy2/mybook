'use client';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  where,
  Firestore,
  WriteBatch,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';

export interface RoutineColumnConfig {
  id: string;
  type: 'period' | 'break';
  name: string;
  time?: string;
}

export const DEFAULT_ROUTINE_COLUMNS: RoutineColumnConfig[] = [
  { id: 'p1', type: 'period', name: '১ম', time: '১০:০০ - ১১:২০' },
  { id: 'p2', type: 'period', name: '২য়', time: '১১:২০ - ১২:১০' },
  { id: 'p3', type: 'period', name: '৩য়', time: '১২:১০ - ০১:০০' },
  { id: 'break', type: 'break', name: 'বিরতি', time: 'টিফিন' },
  { id: 'p4', type: 'period', name: '৪র্থ', time: '০২:০০ - ০২:৪০' },
  { id: 'p5', type: 'period', name: '৫ম', time: '০২:৪০ - ৩:২০' },
  { id: 'p6', type: 'period', name: '৬ষ্ঠ', time: '০৩:২০ - ০৪:০০' },
];

export const getRoutineColumns = async (db: Firestore, academicYear: string): Promise<RoutineColumnConfig[]> => {
  if (typeof window !== 'undefined') {
    const cached = localStorage.getItem(`routine_columns_${academicYear}`);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {}
    }
  }
  if (!db) return DEFAULT_ROUTINE_COLUMNS;
  try {
    const docRef = doc(db, ROUTINE_COLLECTION, `columns_${academicYear}`);
    const snap = await getDoc(docRef);
    if (snap.exists() && snap.data().columns) {
      const cols = snap.data().columns as RoutineColumnConfig[];
      if (typeof window !== 'undefined') {
        localStorage.setItem(`routine_columns_${academicYear}`, JSON.stringify(cols));
      }
      return cols;
    }
  } catch (e) {
    console.error('Error fetching routine columns:', e);
  }
  return DEFAULT_ROUTINE_COLUMNS;
};

export const saveRoutineColumns = async (db: Firestore, academicYear: string, columns: RoutineColumnConfig[]) => {
  if (typeof window !== 'undefined') {
    localStorage.setItem(`routine_columns_${academicYear}`, JSON.stringify(columns));
  }
  if (!db) return;
  const docRef = doc(db, ROUTINE_COLLECTION, `columns_${academicYear}`);
  await setDoc(docRef, { academicYear, columns, updatedAt: new Date().toISOString() }, { merge: true });
};

export interface ClassRoutine {
  id?: string;
  academicYear: string;
  className: string;
  day: string; // রবিবার, সোমবার, etc.
  periods: string[]; // Array of strings like "Subject - Teacher"
}

export const ROUTINE_COLLECTION = 'classRoutines';

// This function will create initial data if the routine is empty.
const createInitialRoutine = async (db: Firestore, academicYear: string): Promise<ClassRoutine[]> => {
    const hardcodedData: Record<string, Record<string, string[]>> = {
    '6': {
        'রবিবার': ['বাংলা ১ম - ওবায়দা', 'গণিত - ধনঞ্জয়', 'বিজ্ঞান - শান্তি', 'বা ও বি - জান্নাতুন', 'বাংলা ২য় - যুধিষ্ঠির', 'আইসিটি - শারমিন', ''],
        'সোমবার': ['কৃষি - জান্নাতুন', 'বাংলা ২য় - যুধিষ্ঠির', 'আইসিটি - শারমিন', 'বা ও বি - জান্নাতুন', 'বাংলা ১ম - ওবায়দা', 'বিজ্ঞান - শান্তি', ''],
        'মঙ্গলবার': ['ইংরেজি ১ম - আরিফুর', 'শারীরিক - মাহাবুর', 'ধর্ম - নীলা', 'ইংরেজি ২য় - যুধিষ্ঠির', 'গণিত - ধনঞ্জয়', 'শারীরিক - মাহাবুর', ''],
        'বুধবার': ['কৃষি - জান্নাতুন', 'গণিত - ধনঞ্জয়', 'ধর্ম - নীলা', 'বাংলা ২য় - যুধিষ্ঠির', 'ইংরেজি ১ম - আরিফুর', 'আইসিটি - শারমিন', ''],
        'বৃহস্পতিবার': ['বা ও বি - জান্নাতুন', 'বাংলা ২য় - যুধিষ্ঠির', 'ইংরেজি ১ম - আরিফুর', 'বাংলা ১ম - ওবায়দা', 'ইংরেজি ২য় - যুধিষ্ঠির', 'বিজ্ঞান - শান্তি', ''],
    },
    '7': {
        'রবিবার': ['ইংরেজি ১ম - আরিফুর', 'শারীরিক - ওবায়দা', 'কৃষি - মাহাবুর', 'ধর্ম - আনিছুর/নীলা', 'বিজ্ঞান - শান্তি', 'ইংরেজি ২য় - যুধিষ্ঠির', ''],
        'সোমবার': ['গণিত - ধনঞ্জয়', 'আইসিটি - শারমিন', 'বা ও বি - আনিছুর', 'কৃষি - মাহাবুর', 'কৃষি - মাহাবুর', 'শারীরিক - ওবায়দা', ''],
        'মঙ্গলবার': ['কৃষি - মাহাবুর', 'বাংলা ২য় - যুধিষ্ঠির', 'বিজ্ঞান - শান্তি', 'গণিত - ধনঞ্জয়', 'ধর্ম - আনিছুর/নীলা', 'বা ও বি - আনিছুর', ''],
        'বুধবার': ['বাংলা ১ম - ওবায়দা', 'ইংরেজি ১ম - আরিফুর', 'ইংরেজি ২য় - আরিফুর', 'কৃষি - মাহাবুর', 'গণিত - ধনঞ্জয়', 'শারীরিক - ওবায়দা', ''],
        'বৃহস্পতিবার': ['গণিত - ধনঞ্জয়', 'বা ও বি - আনিছুর', 'ইংরেজি ২য় - আরিফুর', 'বিজ্ঞান - শান্তি', 'ধর্ম - আনিছুর/নীলা', 'বাংলা ১ম - ওবায়দা', ''],
    },
    '8': {
        'রবিবার': ['বাংলা ২য় - যুধিষ্ঠির', 'ধর্ম - মাহাবুর/নীলা', 'ইংরেজি ১ম - আরিফুর', 'বিজ্ঞান - শান্তি', 'বাংলা ১ম - ওবায়দা', 'বা ও বি - আনিছুর', ''],
        'সোমবার': ['বাংলা ১ম - ওবায়দা', 'গণিত - ধনঞ্জয়', 'বাংলা ২য় - যুধিষ্ঠির', 'বাংলা ২য় - যুধিষ্ঠির', 'ইংরেজি ২য় - আরিফুর', 'ধর্ম - মাহাবুর/নীলা', ''],
        'মঙ্গলবার': ['বাংলা ২য় - যুধিষ্ঠির', 'শারীরিক - নীলা', 'বাংলা ১ম - ওবায়দা', 'গণিত - ধনঞ্জয়', 'আইসিটি - শারমিন', 'ধর্ম - মাহাবুর/নীলা', ''],
        'বুধবার': ['গণিত - ধনঞ্জয়', 'বাংলা ১ম - ওবায়দা', 'কৃষি - জান্নাতুন', 'ধর্ম - মাহাবুর/নীলা', 'বাংলা ২য় - যুধিষ্ঠির', 'আইসিটি - শারমিন', ''],
        'Thursday': ['শারীরিক - নীলা', 'কৃষি - জান্নাতুন', 'গণিত - ধনঞ্জয়', 'কৃষি - জান্নাতুন', 'ইংরেজি ১ম - আরিফুর', 'বিজ্ঞান - শান্তি', ''],
    },
    '9': {
        'রবিবার': ['গণিত - ধনঞ্জয়', 'জীব/পৌরনীতি - শান্তি/জান্নাতুন', 'রসায়ন/ভূগোল - ধনঞ্জয়/শারমিন', 'বাংলা ২য় - যুধিষ্ঠির', 'রসায়ন/ভূগোল - ধনঞ্জয়/শারমিন', 'বা ও বি/বিজ্ঞান - আনিছুর/শান্তি', ''],
        'Monday': ['আইসিটি - শারমিন', 'গণিত - ধনঞ্জয়', 'জীব/পৌরনীতি - শান্তি/জান্নাতুন', 'ইংরেজি ১ম - আরিফুর', 'গণিত - ধনঞ্জয়', 'রসায়ন/ভূগোল - ধনঞ্জয়/শারমিন', ''],
        'Tuesday': ['গণিত - ধনঞ্জয়', 'বাংলা ১ম - ওবায়দা', 'পদার্থ/ইতিহাস - ধনঞ্জয়/জান্নাতুন', 'জীব/পৌরনীতি - শান্তি/জান্নাতুন', 'ধর্ম - মাহাবুর/নীলা', 'বা ও বি/বিজ্ঞান - আনিছুর/শান্তি', ''],
        'Wednesday': ['ইংরেজি ২য় - আরিফুর', 'পদার্থ/ইতিহাস - ধনঞ্জয়/জান্নাতুন', 'কৃষি - মাহাবুর', 'শারীরিক - মাহাবুর', 'উচ্চতর গণিত - ধনঞ্জয়', 'কৃষি - মাহাবুর', ''],
        'Thursday': ['পদার্থ/ইতিহাস - ধনঞ্জয়/জান্নাতুন', 'গণিত - ধনঞ্জয়', 'রসায়ন/ভূগোল - ধনঞ্জয়/শারমিন', 'শারীরিক - মাহাবুর', 'উচ্চতর গণিত - ধনঞ্জয়', 'ধর্ম - মাহাবুর/নীলা', ''],
    },
    '10': {
        'রবিবার': ['আইসিটি - শারমিন', 'জীব/পৌরনীতি - শান্তি/জান্নাতুন', 'বাংলা ২য় - যুধিষ্ঠির', 'ইংরেজি ১ম - আরিফুর', 'বাংলা ১ম - ওবায়দা', 'গণিত - ধনঞ্জয়', ''],
        'Monday': ['আইসিটি - শারমিন', 'ধর্ম - মাহাবুর/নীলা', 'জীব/পৌরনীতি - শান্তি/জান্নাতুন', 'বা ও বি - আনিছুর', 'গণিত - ধনঞ্জয়', 'আইসিটি - শারমিন', ''],
        'Tuesday': ['আইসিটি - শারমিন', 'ইংরেজি ২য় - আরিফুর', 'ধর্ম - মাহাবুর/নীলা', 'ইংরেজি ২য় - আরিফুর', 'জীব/পৌরনীতি - শান্তি/জান্নাতুন', 'কৃষি - মাহাবুর', ''],
        'Wednesday': ['আইসিটি - শারমিন', 'বাংলা ১ম - ওবায়দা', 'বাংলা ২য় - যুধিষ্ঠির', 'বাংলা ১ম - ওবায়দা', 'ধর্ম - মাহাবুর/নীলা', 'ইংরেজি ১ম - আরিফুর', ''],
        'Thursday': ['বাংলা ১ম - ওবায়দা', 'ইংরেজি ১ম - আরিফুর', 'কৃষি - মাহাবুর', 'বাংলা ২য় - যুধিষ্ঠির', 'ধর্ম - মাহাবুর/নীলা', 'আইসিটি - শারমিন', ''],
    },
   };

   const routinesToSave: ClassRoutine[] = [];
   Object.keys(hardcodedData).forEach(className => {
       Object.keys(hardcodedData[className]).forEach(day => {
           routinesToSave.push({
               academicYear: academicYear,
               className,
               day,
               periods: hardcodedData[className][day]
           });
       });
   });
   
   await saveRoutinesBatch(db, routinesToSave);
   return routinesToSave;
};


// Function to get the entire routine for an academic year
export const getFullRoutine = async (db: Firestore, academicYear: string): Promise<ClassRoutine[]> => {
  if (!db) return [];
  
  const q = query(collection(db, ROUTINE_COLLECTION), where("academicYear", "==", academicYear));
  try {
    const querySnapshot = await getDocs(q);
    const settingsDoc = querySnapshot.docs.find(d => d.id === `settings_${academicYear}`);
    const wasReset = settingsDoc?.data()?.mainDayReset === true;

    if (querySnapshot.empty && !wasReset) {
      // Also check localStorage flag in case settings doc isn't created yet
      let localReset = false;
      if (typeof window !== 'undefined') {
        try {
          const raw = localStorage.getItem(`routine_settings_${academicYear}`);
          if (raw && JSON.parse(raw)?.mainDayReset === true) localReset = true;
        } catch {}
      }
      if (!localReset) {
        return await createInitialRoutine(db, academicYear);
      }
      return [];
    }
    return querySnapshot.docs
      .filter(d =>
        !d.id.startsWith('columns_') &&
        !d.id.startsWith('date_') &&
        !d.id.startsWith('standalone_') &&
        !d.id.startsWith('limits_') &&
        !d.id.startsWith('settings_') &&
        !d.id.startsWith('days_') &&
        d.data().className &&
        d.data().day
      )
      .map(doc => ({ id: doc.id, ...doc.data() } as ClassRoutine));
  } catch (e: any) {
    console.error("Error getting full routine:", e);
    if (e.code === 'permission-denied') {
        const permissionError = new FirestorePermissionError({
            path: ROUTINE_COLLECTION,
            operation: 'list',
        } satisfies SecurityRuleContext);
        errorEmitter.emit('permission-error', permissionError);
    }
    return [];
  }
};


// A batch function to save multiple changes
export const saveRoutinesBatch = async (db: Firestore, routines: ClassRoutine[]) => {
    const batch: WriteBatch = writeBatch(db);

    routines.forEach(routine => {
        const { academicYear, className, day } = routine;
        const docId = `${academicYear}_${className}_${day}`;
        const docRef = doc(db, ROUTINE_COLLECTION, docId);
        
        const dataToSave: any = { ...routine };
        delete dataToSave.id;
        
        batch.set(docRef, dataToSave, { merge: true });
    });

    return batch.commit().catch(async (serverError) => {
      console.error("Error saving routines batch:", serverError);
      const permissionError = new FirestorePermissionError({
        path: ROUTINE_COLLECTION,
        operation: 'write',
        requestResourceData: routines,
      } satisfies SecurityRuleContext);
      errorEmitter.emit('permission-error', permissionError);
      throw permissionError;
    });
};

// --- Date-based Main Routine ---
export interface DateRoutineRow {
    id: string;
    date: string; // yyyy-MM-dd
    classes: Record<string, string[]>;
}

export const getDateRoutine = async (db: Firestore, academicYear: string): Promise<DateRoutineRow[]> => {
    const localKey = `date_routine_${academicYear}`;
    if (!db) {
        if (typeof window !== 'undefined') {
            try {
                const raw = localStorage.getItem(localKey);
                if (raw) return JSON.parse(raw);
            } catch {}
        }
        return [];
    }
    try {
        const docRef = doc(db, ROUTINE_COLLECTION, `date_${academicYear}`);
        const snap = await getDoc(docRef);
        if (snap.exists() && Array.isArray(snap.data()?.rows)) {
            return snap.data().rows as DateRoutineRow[];
        }
    } catch (e) {
        console.warn("Failed to load date routine from Firestore:", e);
    }
    if (typeof window !== 'undefined') {
        try {
            const raw = localStorage.getItem(localKey);
            if (raw) return JSON.parse(raw);
        } catch {}
    }
    return [];
};

export const saveDateRoutine = async (db: Firestore, academicYear: string, rows: DateRoutineRow[]): Promise<void> => {
    const localKey = `date_routine_${academicYear}`;
    if (typeof window !== 'undefined') {
        try { localStorage.setItem(localKey, JSON.stringify(rows)); } catch {}
    }
    if (!db) return;
    const docRef = doc(db, ROUTINE_COLLECTION, `date_${academicYear}`);
    await setDoc(docRef, {
        academicYear,
        type: 'date_routine',
        rows,
        updatedAt: serverTimestamp()
    }, { merge: true });
};

// --- Standalone Single-Class Routine (not merged into main routine) ---
export interface StandaloneDateRow {
    id: string;
    date: string; // yyyy-MM-dd
    periods: string[];
}

export interface StandaloneClassRoutine {
    className: string;
    academicYear: string;
    title?: string;
    columns?: RoutineColumnConfig[];
    preferredFormat?: 'day' | 'date';
    days?: string[];
    dayData: Record<string, string[]>;
    dateRows: StandaloneDateRow[];
}

export const getRoutineDays = async (db: Firestore, academicYear: string): Promise<string[]> => {
    const localKey = `routine_days_${academicYear}`;
    if (typeof window !== 'undefined') {
        try {
            const raw = localStorage.getItem(localKey);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.length > 0) return parsed;
            }
        } catch {}
    }
    if (!db) return ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার"];
    try {
        const docRef = doc(db, ROUTINE_COLLECTION, `days_${academicYear}`);
        const snap = await getDoc(docRef);
        if (snap.exists() && Array.isArray(snap.data().days) && snap.data().days.length > 0) {
            const days = snap.data().days as string[];
            if (typeof window !== 'undefined') {
                try { localStorage.setItem(localKey, JSON.stringify(days)); } catch {}
            }
            return days;
        }
    } catch (e) {
        console.warn("Failed to load routine days:", e);
    }
    return ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার"];
};

export const saveRoutineDays = async (db: Firestore, academicYear: string, days: string[]): Promise<void> => {
    const localKey = `routine_days_${academicYear}`;
    if (typeof window !== 'undefined') {
        try { localStorage.setItem(localKey, JSON.stringify(days)); } catch {}
    }
    if (!db) return;
    try {
        const docRef = doc(db, ROUTINE_COLLECTION, `days_${academicYear}`);
        await setDoc(docRef, { academicYear, days, updatedAt: serverTimestamp() }, { merge: true });
    } catch (e) {
        console.warn("Failed to save routine days:", e);
    }
};

// Routine scope + format composite key
export type RoutineScope = 'main' | 'standalone';
export type RoutineFormat = 'day' | 'date';
export type RoutineTypeKey = 'main_day' | 'main_date' | 'standalone_day' | 'standalone_date';

export const ALL_ROUTINE_TYPES: RoutineTypeKey[] = [
    'main_day',
    'main_date',
    'standalone_day',
    'standalone_date',
];

export const getRoutineTypeKey = (scope: RoutineScope, format: RoutineFormat): RoutineTypeKey => {
    return `${scope}_${format}` as RoutineTypeKey;
};

export const ROUTINE_TYPE_LABELS: Record<RoutineTypeKey, string> = {
    main_day: 'মেইন রুটিন (বার হিসেবে)',
    main_date: 'মেইন রুটিন (তারিখ হিসেবে)',
    standalone_day: 'স্বতন্ত্র শ্রেণি রুটিন (বার হিসেবে)',
    standalone_date: 'স্বতন্ত্র শ্রেণি রুটিন (তারিখ হিসেবে)',
};

export interface RoutineSettings {
    academicYear?: string;
    preferredFormat?: 'day' | 'date';
    preferredScope?: 'main' | 'standalone';
    lastSelectedClass?: string;
    mainDayReset?: boolean;
}

export const getRoutineSettings = async (db: Firestore, academicYear: string): Promise<RoutineSettings> => {
    const localKey = `routine_settings_${academicYear}`;
    let settings: RoutineSettings = {};
    if (typeof window !== 'undefined') {
        try {
            const raw = localStorage.getItem(localKey);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') {
                    settings = { ...settings, ...parsed };
                }
            }
        } catch {}
    }
    if (!db) return settings;
    try {
        const docRef = doc(db, ROUTINE_COLLECTION, `settings_${academicYear}`);
        const snap = await getDoc(docRef);
        if (snap.exists()) {
            const data = snap.data() as RoutineSettings;
            const merged: RoutineSettings = { ...settings, ...data };
            if (typeof window !== 'undefined') {
                try { localStorage.setItem(localKey, JSON.stringify(merged)); } catch {}
            }
            return merged;
        }
    } catch (e) {
        console.warn("Failed to load routine settings:", e);
    }
    return settings;
};

const stripUndefined = <T extends Record<string, any>>(obj: T): Partial<T> => {
    const out: Record<string, any> = {};
    Object.entries(obj).forEach(([k, v]) => {
        if (v !== undefined) out[k] = v;
    });
    return out as Partial<T>;
};

export const saveRoutineSettings = async (db: Firestore, academicYear: string, settings: RoutineSettings): Promise<void> => {
    const cleanSettings = stripUndefined(settings);
    const localKey = `routine_settings_${academicYear}`;
    if (typeof window !== 'undefined') {
        try {
            const current = localStorage.getItem(localKey);
            const merged = { ...(current ? JSON.parse(current) : {}), ...cleanSettings };
            localStorage.setItem(localKey, JSON.stringify(merged));
        } catch {}
    }
    if (!db) return;
    try {
        const docRef = doc(db, ROUTINE_COLLECTION, `settings_${academicYear}`);
        await setDoc(docRef, { ...cleanSettings, academicYear, updatedAt: serverTimestamp() }, { merge: true });
    } catch (e) {
        console.warn("Failed to save routine settings:", e);
    }
};

export const getStandaloneRoutine = async (db: Firestore, academicYear: string, className: string): Promise<StandaloneClassRoutine> => {
    const empty: StandaloneClassRoutine = {
        className,
        academicYear,
        title: '',
        columns: JSON.parse(JSON.stringify(DEFAULT_ROUTINE_COLUMNS)),
        days: undefined,
        dayData: {},
        dateRows: [],
    };
    const localKey = `standalone_routine_${academicYear}_${className}`;
    if (!db) {
        if (typeof window !== 'undefined') {
            try {
                const raw = localStorage.getItem(localKey);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    return {
                        ...empty,
                        ...parsed,
                        preferredFormat: parsed.preferredFormat || undefined,
                        days: Array.isArray(parsed.days) && parsed.days.length > 0 ? parsed.days : undefined,
                        columns: Array.isArray(parsed.columns) && parsed.columns.length > 0 ? parsed.columns : empty.columns,
                    };
                }
            } catch {}
        }
        return empty;
    }
    try {
        const docRef = doc(db, ROUTINE_COLLECTION, `standalone_${academicYear}_${className}`);
        const snap = await getDoc(docRef);
        if (snap.exists()) {
            const d = snap.data();
            return {
                className,
                academicYear,
                title: d.title || '',
                preferredFormat: d.preferredFormat || undefined,
                days: Array.isArray(d.days) && d.days.length > 0 ? d.days : (Object.keys(d.dayData || {}).length > 0 ? Object.keys(d.dayData) : undefined),
                columns: Array.isArray(d.columns) && d.columns.length > 0 ? d.columns : empty.columns,
                dayData: d.dayData || {},
                dateRows: Array.isArray(d.dateRows) ? d.dateRows : []
            };
        }
    } catch (e) {
        console.warn("Failed to load standalone routine from Firestore:", e);
    }
    if (typeof window !== 'undefined') {
        try {
            const raw = localStorage.getItem(localKey);
            if (raw) return { ...empty, ...JSON.parse(raw) };
        } catch {}
    }
    return empty;
};

export const saveStandaloneRoutine = async (db: Firestore, data: StandaloneClassRoutine): Promise<void> => {
    const cleanData = stripUndefined(data);
    const localKey = `standalone_routine_${data.academicYear}_${data.className}`;
    if (typeof window !== 'undefined') {
        try { localStorage.setItem(localKey, JSON.stringify(cleanData)); } catch {}
    }
    if (!db) return;
    const docRef = doc(db, ROUTINE_COLLECTION, `standalone_${data.academicYear}_${data.className}`);
    await setDoc(docRef, {
        ...cleanData,
        type: 'standalone_routine',
        updatedAt: serverTimestamp()
    });
};

export interface SubjectClassLimit {
    subjectName: string;
    daysCount: number; // 0 to 7
    assignedDays?: string[]; // e.g. ['রবিবার', 'মঙ্গলবার', ...]
}

export interface SubjectClassLimitsDoc {
    className: string;
    academicYear: string;
    limits: Record<string, SubjectClassLimit>;
    updatedAt?: any;
}

export const getSubjectClassLimits = async (
    db: Firestore, 
    academicYear: string, 
    className?: string,
    routineType: RoutineTypeKey = 'main_day'
): Promise<Record<string, Record<string, SubjectClassLimit>>> => {
    const result: Record<string, Record<string, SubjectClassLimit>> = {};
    const classes = className ? [className] : ['6', '7', '8', '9', '10'];
    
    for (const cls of classes) {
        const localKey = `subject_limits_${academicYear}_${routineType}_${cls}`;
        let loaded = false;
        if (db) {
            try {
                const docRef = doc(db, ROUTINE_COLLECTION, `limits_${academicYear}_${routineType}_${cls}`);
                const snap = await getDoc(docRef);
                if (snap.exists() && snap.data()?.limits) {
                    result[cls] = snap.data().limits;
                    loaded = true;
                    if (typeof window !== 'undefined') {
                        try { localStorage.setItem(localKey, JSON.stringify(result[cls])); } catch {}
                    }
                } else if (routineType === 'main_day') {
                    // Legacy fallback ONLY for main_day so existing saved main limits are preserved
                    const legacySnap = await getDoc(doc(db, ROUTINE_COLLECTION, `limits_${academicYear}_${cls}`));
                    if (legacySnap.exists() && legacySnap.data()?.limits) {
                        result[cls] = legacySnap.data().limits;
                        loaded = true;
                    }
                }
            } catch (e) {
                console.warn(`Failed to fetch limits for class ${cls} (${routineType}) from Firestore:`, e);
            }
        }
        if (!loaded && typeof window !== 'undefined') {
            try {
                const raw = localStorage.getItem(localKey) || (routineType === 'main_day' ? localStorage.getItem(`subject_limits_${academicYear}_${cls}`) : null);
                if (raw) {
                    result[cls] = JSON.parse(raw);
                }
            } catch {}
        }
        if (!result[cls]) {
            result[cls] = {};
        }
    }
    return result;
};

/**
 * Fetches subject limits for ALL 4 routine types cleanly in a single Firestore query.
 */
export const getAllSubjectClassLimitsByType = async (
    db: Firestore,
    academicYear: string
): Promise<Record<RoutineTypeKey, Record<string, Record<string, SubjectClassLimit>>>> => {
    const emptyBucket = (): Record<string, Record<string, SubjectClassLimit>> => ({
        '6': {}, '7': {}, '8': {}, '9': {}, '10': {}
    });
    const byType: Record<RoutineTypeKey, Record<string, Record<string, SubjectClassLimit>>> = {
        main_day: emptyBucket(),
        main_date: emptyBucket(),
        standalone_day: emptyBucket(),
        standalone_date: emptyBucket(),
    };

    const legacyMain: Record<string, Record<string, SubjectClassLimit>> = {};
    const hasScopedMainDay = new Set<string>();

    if (db) {
        try {
            const q = query(collection(db, ROUTINE_COLLECTION), where('academicYear', '==', academicYear));
            const snap = await getDocs(q);
            snap.docs.forEach(d => {
                if (!d.id.startsWith('limits_')) return;
                const data = d.data();
                if (!data || !data.limits || !data.className) return;
                const cls = String(data.className);
                const rType = data.routineType as RoutineTypeKey | undefined;
                if (rType && ALL_ROUTINE_TYPES.includes(rType)) {
                    byType[rType][cls] = data.limits;
                    if (rType === 'main_day') hasScopedMainDay.add(cls);
                    if (typeof window !== 'undefined') {
                        try { localStorage.setItem(`subject_limits_${academicYear}_${rType}_${cls}`, JSON.stringify(data.limits)); } catch {}
                    }
                } else {
                    // Legacy unscoped doc: limits_${year}_${cls}
                    legacyMain[cls] = data.limits;
                }
            });
        } catch (e) {
            console.warn('Failed to load subject limits by type:', e);
        }
    }

    // Populate from localStorage if missing and apply legacy fallback ONLY for main_day
    const classes = ['6', '7', '8', '9', '10'];
    for (const rType of ALL_ROUTINE_TYPES) {
        for (const cls of classes) {
            const hasDb = Object.keys(byType[rType][cls] || {}).length > 0;
            if (!hasDb && typeof window !== 'undefined') {
                try {
                    const raw = localStorage.getItem(`subject_limits_${academicYear}_${rType}_${cls}`);
                    if (raw) {
                        byType[rType][cls] = JSON.parse(raw);
                    }
                } catch {}
            }
            if (rType === 'main_day' && !hasScopedMainDay.has(cls) && Object.keys(byType.main_day[cls] || {}).length === 0) {
                if (legacyMain[cls]) {
                    byType.main_day[cls] = legacyMain[cls];
                } else if (typeof window !== 'undefined') {
                    try {
                        const rawLegacy = localStorage.getItem(`subject_limits_${academicYear}_${cls}`);
                        if (rawLegacy) byType.main_day[cls] = JSON.parse(rawLegacy);
                    } catch {}
                }
            }
        }
    }

    return byType;
};

export const saveSubjectClassLimits = async (
    db: Firestore, 
    academicYear: string, 
    className: string, 
    limits: Record<string, SubjectClassLimit>,
    routineType: RoutineTypeKey = 'main_day'
): Promise<void> => {
    const localKey = `subject_limits_${academicYear}_${routineType}_${className}`;
    if (typeof window !== 'undefined') {
        try { localStorage.setItem(localKey, JSON.stringify(limits)); } catch {}
    }
    if (!db) return;
    const docRef = doc(db, ROUTINE_COLLECTION, `limits_${academicYear}_${routineType}_${className}`);
    await setDoc(docRef, {
        className,
        academicYear,
        routineType,
        limits,
        type: 'subject_class_limits',
        updatedAt: serverTimestamp()
    });
};

/**
 * Clears routine data for a specific routine type (or 'all'), updating both Firestore and localStorage,
 * and optionally clearing the corresponding subject limits so deleted routines never leave ghost data.
 */
export const clearRoutineDataByType = async (
    db: Firestore,
    academicYear: string,
    target: RoutineTypeKey | 'all',
    options?: {
        standaloneClass?: string; // 'all' or '6'|'7'|'8'|'9'|'10'
        clearLimits?: boolean;
        daysList?: string[];
        numPeriods?: number;
    }
): Promise<void> => {
    const allClasses = ['6', '7', '8', '9', '10'];
    const defaultDays = options?.daysList && options.daysList.length > 0
        ? options.daysList
        : ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার"];
    const numPeriods = options?.numPeriods || 6;
    const targetStandaloneClasses = (options?.standaloneClass && options.standaloneClass !== 'all')
        ? [options.standaloneClass]
        : allClasses;

    const typesToClear: RoutineTypeKey[] = target === 'all' ? ALL_ROUTINE_TYPES : [target];

    // 1. Main Day Routine
    if (typesToClear.includes('main_day')) {
        await saveRoutineSettings(db, academicYear, { mainDayReset: true });
        if (db) {
            const batch = writeBatch(db);
            const q = query(collection(db, ROUTINE_COLLECTION), where('academicYear', '==', academicYear));
            const snap = await getDocs(q);
            const seenIds = new Set<string>();
            snap.docs.forEach(d => {
                if (
                    !d.id.startsWith('columns_') &&
                    !d.id.startsWith('date_') &&
                    !d.id.startsWith('standalone_') &&
                    !d.id.startsWith('limits_') &&
                    !d.id.startsWith('settings_') &&
                    !d.id.startsWith('days_') &&
                    d.data()?.className &&
                    d.data()?.day
                ) {
                    seenIds.add(d.id);
                    batch.set(doc(db, ROUTINE_COLLECTION, d.id), {
                        academicYear,
                        className: d.data().className,
                        day: d.data().day,
                        periods: Array(numPeriods).fill('')
                    });
                }
            });
            allClasses.forEach(cls => {
                defaultDays.forEach(day => {
                    const docId = `${academicYear}_${cls}_${day}`;
                    if (!seenIds.has(docId)) {
                        batch.set(doc(db, ROUTINE_COLLECTION, docId), {
                            academicYear,
                            className: cls,
                            day,
                            periods: Array(numPeriods).fill('')
                        });
                    }
                });
            });
            await batch.commit();
        }
    }

    // 2. Main Date Routine
    if (typesToClear.includes('main_date')) {
        await saveDateRoutine(db, academicYear, []);
    }

    // 3. Standalone Day & Date Routines
    const clearStandaloneDay = typesToClear.includes('standalone_day');
    const clearStandaloneDate = typesToClear.includes('standalone_date');
    if (clearStandaloneDay || clearStandaloneDate) {
        for (const cls of targetStandaloneClasses) {
            const current = await getStandaloneRoutine(db, academicYear, cls);
            const next: StandaloneClassRoutine = {
                ...current,
                className: cls,
                academicYear,
                dayData: clearStandaloneDay ? {} : (current.dayData || {}),
                dateRows: clearStandaloneDate ? [] : (current.dateRows || []),
            };
            if (clearStandaloneDay || !current.days) {
                delete next.days;
            } else {
                next.days = current.days;
            }
            if (!next.preferredFormat) {
                delete next.preferredFormat;
            }
            await saveStandaloneRoutine(db, next);
        }
    }

    // 4. Optional Subject Limits clear for selected types/classes
    if (options?.clearLimits) {
        for (const rType of typesToClear) {
            const clsList = (rType === 'standalone_day' || rType === 'standalone_date') ? targetStandaloneClasses : allClasses;
            for (const cls of clsList) {
                if (typeof window !== 'undefined') {
                    try {
                        localStorage.removeItem(`subject_limits_${academicYear}_${rType}_${cls}`);
                        if (rType === 'main_day') localStorage.removeItem(`subject_limits_${academicYear}_${cls}`);
                    } catch {}
                }
                if (db) {
                    await deleteDoc(doc(db, ROUTINE_COLLECTION, `limits_${academicYear}_${rType}_${cls}`)).catch(() => {});
                    if (rType === 'main_day') {
                        await deleteDoc(doc(db, ROUTINE_COLLECTION, `limits_${academicYear}_${cls}`)).catch(() => {});
                    }
                }
            }
        }
    }
};

/**
 * Copies all routine data (main day, main date, standalone day/date per class,
 * columns, days, settings, and subject limits) from sourceYear to targetYear.
 */
export const copyFullRoutineYear = async (
  db: Firestore,
  sourceYear: string,
  targetYear: string
): Promise<void> => {
  if (!db || !sourceYear || !targetYear || sourceYear === targetYear) {
    throw new Error('সঠিক বছর নির্বাচন করুন');
  }

  const allClasses = ['6', '7', '8', '9', '10'];

  const [columns, days, settings, dateRows, mainDayRoutines, limitsByType] = await Promise.all([
    getRoutineColumns(db, sourceYear),
    getRoutineDays(db, sourceYear),
    getRoutineSettings(db, sourceYear),
    getDateRoutine(db, sourceYear),
    getFullRoutine(db, sourceYear),
    getAllSubjectClassLimitsByType(db, sourceYear),
  ]);

  await Promise.all([
    saveRoutineColumns(db, targetYear, columns),
    saveRoutineDays(db, targetYear, days),
    saveRoutineSettings(db, targetYear, {
      ...settings,
      mainDayReset: mainDayRoutines.length === 0 ? true : Boolean(settings?.mainDayReset),
    }),
    saveDateRoutine(db, targetYear, dateRows),
  ]);

  // Delete existing main_day docs in targetYear so no stale rows remain
  const existingTargetSnap = await getDocs(
    query(collection(db, ROUTINE_COLLECTION), where('academicYear', '==', targetYear))
  );
  const toDelete = existingTargetSnap.docs.filter(
    (d) =>
      !d.id.startsWith('columns_') &&
      !d.id.startsWith('date_') &&
      !d.id.startsWith('standalone_') &&
      !d.id.startsWith('limits_') &&
      !d.id.startsWith('settings_') &&
      !d.id.startsWith('days_') &&
      d.data()?.className &&
      d.data()?.day
  );

  for (let i = 0; i < toDelete.length; i += 400) {
    const batch = writeBatch(db);
    toDelete.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }

  // Write main_day docs in chunks of 400, stripping old id
  for (let i = 0; i < mainDayRoutines.length; i += 400) {
    const batch = writeBatch(db);
    mainDayRoutines.slice(i, i + 400).forEach((r) => {
      const { id: _oldId, ...rest } = r as any;
      const docId = `${targetYear}_${r.className}_${r.day}`;
      batch.set(doc(db, ROUTINE_COLLECTION, docId), {
        ...rest,
        academicYear: targetYear,
      });
    });
    await batch.commit();
  }

  // Copy standalone routines (day & date) for all classes
  await Promise.all(
    allClasses.map(async (cls) => {
      const st = await getStandaloneRoutine(db, sourceYear, cls);
      await saveStandaloneRoutine(db, {
        ...st,
        className: cls,
        academicYear: targetYear,
      });
    })
  );

  // Copy subject limits per routine type & class
  const limitTasks: Promise<void>[] = [];
  (Object.keys(limitsByType) as RoutineTypeKey[]).forEach((rType) => {
    const clsMap = limitsByType[rType] || {};
    Object.entries(clsMap).forEach(([cls, limits]) => {
      limitTasks.push(saveSubjectClassLimits(db, targetYear, cls, limits, rType));
    });
  });
  await Promise.all(limitTasks);
};