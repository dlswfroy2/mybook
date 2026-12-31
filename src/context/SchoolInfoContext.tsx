'use client';

import React, { createContext, useContext, useState, ReactNode, useMemo, useEffect, useCallback } from 'react';
import { getSchoolInfo, saveSchoolInfo, SchoolInfo, defaultSchoolInfo, mergeSchoolInfo, APP_ICON_URL } from '@/lib/school-info';
import { useFirestore } from '@/firebase';
import { doc, onSnapshot, FirestoreError } from 'firebase/firestore';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { useLanguage } from '@/components/GoogleTranslateProvider';

const cacheSchoolInfo = (info: SchoolInfo) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem('cached_school_info', JSON.stringify(info));
  } catch {
    // Huge base64 logoUrl can hit localStorage quota; still cache text fields with default logo fallback
    try {
      const compactInfo: SchoolInfo = { ...info, logoUrl: APP_ICON_URL };
      localStorage.setItem('cached_school_info', JSON.stringify(compactInfo));
    } catch {}
  }
};

type SchoolInfoContextType = {
  schoolInfo: SchoolInfo;
  updateSchoolInfo: (newInfo: Partial<SchoolInfo>) => Promise<void>;
  isLoading: boolean;
};

const SchoolInfoContext = createContext<SchoolInfoContextType | undefined>(undefined);

export function SchoolInfoProvider({ children }: { children: ReactNode }) {
  const db = useFirestore();
  const { currentLang } = useLanguage();
  const [schoolInfo, setSchoolInfo] = useState<SchoolInfo>(defaultSchoolInfo);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // 1. Initial load from localStorage cache if available
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem('cached_school_info');
        if (cached) {
          const parsed = JSON.parse(cached) as Partial<SchoolInfo>;
          if (parsed && (parsed.name || parsed.logoUrl || parsed.address || parsed.eiin)) {
            setSchoolInfo(prev => mergeSchoolInfo(prev, parsed));
            setIsLoading(false);
          }
        }
      } catch (e) {}
    }

    if (!db) {
        setIsLoading(false);
        return;
    };

    const docRef = doc(db, 'school', 'info');
    const unsubscribe = onSnapshot(docRef, (docSnap) => {
        if (docSnap.exists()) {
            const data = docSnap.data() as Partial<SchoolInfo>;
            // Only update if there is actual meaningful data so we never overwrite with blanks
            if (data && (data.name || data.logoUrl || data.address || data.eiin)) {
              const fullInfo = mergeSchoolInfo(defaultSchoolInfo, data);
              setSchoolInfo(fullInfo);
              cacheSchoolInfo(fullInfo);
            }
        }
        setIsLoading(false);
    }, async (error: FirestoreError) => {
        // Fallback to cache/defaults on quota/network error, never clear out logo or name!
        console.warn("School info snapshot warning:", error.message || error.code);
        if (typeof window !== 'undefined') {
          try {
            const cached = localStorage.getItem('cached_school_info');
            if (cached) {
              const parsed = JSON.parse(cached) as Partial<SchoolInfo>;
              if (parsed && (parsed.name || parsed.logoUrl || parsed.address || parsed.eiin)) {
                setSchoolInfo(prev => mergeSchoolInfo(prev, parsed));
              }
            }
          } catch (e) {}
        }
        setIsLoading(false);
    });

    return () => unsubscribe();
  }, [db]);

  const updateSchoolInfo = useCallback(async (newInfo: Partial<SchoolInfo>) => {
    const updatedInfo = { ...schoolInfo, ...newInfo };
    cacheSchoolInfo(updatedInfo);
    setSchoolInfo(updatedInfo);
    if (!db) return Promise.reject("Firestore not initialized");
    return saveSchoolInfo(db, updatedInfo);
  }, [db, schoolInfo]);

  const effectiveSchoolInfo = useMemo(() => {
    if (currentLang === 'en' && schoolInfo.nameEn) {
      return {
        ...schoolInfo,
        name: schoolInfo.nameEn,
      };
    }
    return schoolInfo;
  }, [schoolInfo, currentLang]);

  const value = useMemo(() => ({
    schoolInfo: effectiveSchoolInfo,
    updateSchoolInfo,
    isLoading
  }), [effectiveSchoolInfo, updateSchoolInfo, isLoading]);

  return (
    <SchoolInfoContext.Provider value={value}>
      {children}
    </SchoolInfoContext.Provider>
  );
}

export function useSchoolInfo() {
  const context = useContext(SchoolInfoContext);
  if (context === undefined) {
    return {
      schoolInfo: defaultSchoolInfo,
      updateSchoolInfo: async () => {},
      isLoading: false
    };
  }
  return context;
}