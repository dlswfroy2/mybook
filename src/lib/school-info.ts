
import { doc, getDoc, setDoc, Firestore } from 'firebase/firestore';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';

export interface SchoolInfo {
  id?: string;
  name: string;
  nameEn?: string;
  eiin: string;
  code: string;
  address: string;
  logoUrl: string;
  phone?: string;
}

// আপনার অ্যাপের আইকন। এটি সরাসরি ছবির লিংক বা public ফোল্ডারের পাথ হতে পারে।
export const APP_ICON_URL = '/icon.png';

export const defaultSchoolInfo: SchoolInfo = {
    name: 'টপ গ্রেড টিউটোরিয়ালস',
    nameEn: 'Top Grade Tutorials',
    eiin: '',
    code: '',
    address: '',
    logoUrl: APP_ICON_URL,
    phone: '০১৭৪০০৮৪১৫৪, ০১৫১৬৩২১৭২৫'
};

export const mergeSchoolInfo = (base: SchoolInfo, incoming?: Partial<SchoolInfo> | null): SchoolInfo => {
    if (!incoming) return base;
    const pick = (val: string | undefined, fallback: string) =>
        typeof val === 'string' && val.trim().length > 0 ? val.trim() : fallback;
    const merged: SchoolInfo = {
        ...base,
        ...incoming,
        name: pick(incoming.name, base.name),
        nameEn: pick(incoming.nameEn, base.nameEn || ''),
        eiin: pick(incoming.eiin, base.eiin),
        code: pick(incoming.code, base.code),
        address: pick(incoming.address, base.address),
        logoUrl: pick(incoming.logoUrl, base.logoUrl),
        phone: pick(incoming.phone, base.phone || ''),
    };
    if (!merged.phone || merged.phone.includes('01717576') || merged.phone.includes('০১৭১৭৫৭৬')) {
        merged.phone = '০১৭৪০০৮৪১৫৪, ০১৫১৬৩২১৭২৫';
    }
    return merged;
};

const SCHOOL_INFO_DOC_PATH = 'school/info';

export const getSchoolInfo = async (db: Firestore): Promise<SchoolInfo> => {
    const docRef = doc(db, SCHOOL_INFO_DOC_PATH);
    try {
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
            return mergeSchoolInfo({ id: docSnap.id, ...defaultSchoolInfo }, docSnap.data() as Partial<SchoolInfo>);
        } else {
            return defaultSchoolInfo;
        }
    } catch (e) {
        console.error("Error getting school info:", e);
        return defaultSchoolInfo;
    }
};

export const saveSchoolInfo = async (db: Firestore, info: Partial<SchoolInfo>): Promise<void> => {
  const docRef = doc(db, SCHOOL_INFO_DOC_PATH);
  const dataToSave = { ...info };
  if ('id' in dataToSave) {
    delete dataToSave.id;
  }

  return setDoc(docRef, dataToSave, { merge: true })
    .catch(async (serverError) => {
      console.error("Error saving school info:", serverError);
      const permissionError = new FirestorePermissionError({
        path: docRef.path,
        operation: 'write',
        requestResourceData: dataToSave,
      });
      errorEmitter.emit('permission-error', permissionError);
      throw serverError;
    });
};
