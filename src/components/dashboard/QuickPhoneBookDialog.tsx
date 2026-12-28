'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { Student, studentFromDoc } from '@/lib/student-data';
import { useFirestore } from '@/firebase';
import { doc, updateDoc, addDoc, collection, serverTimestamp, query, where, onSnapshot } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { useAcademicYear } from '@/context/AcademicYearContext';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Phone,
  PhoneCall,
  MessageSquare,
  Search,
  Copy,
  Check,
  Edit3,
  PlusCircle,
  Save,
  Loader2,
  Users,
  Smartphone,
  ArrowLeft,
  Calendar,
  Download,
  UserPlus,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface QuickPhoneBookDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  allStudents: Student[];
  selectedYear: string;
}

const classNamesMap: Record<string, string> = {
  '6': '৬ষ্ঠ শ্রেণি',
  '7': '৭ম শ্রেণি',
  '8': '৮ম শ্রেণি',
  '9': '৯ম শ্রেণি',
  '10': '১০ম শ্রেণি',
};

function toBengaliNumber(str: string | number | undefined | null): string {
  if (str === undefined || str === null || str === '') return '০';
  const bengaliDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(str).replace(/[0-9]/g, (w) => bengaliDigits[parseInt(w, 10)]);
}

function toEnglishDigits(str: string): string {
  const bengaliDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return str.replace(/[০-৯]/g, (d) => String(bengaliDigits.indexOf(d)));
}

function sanitizeDialPhone(phone?: string): string {
  if (!phone) return '';
  const ascii = toEnglishDigits(phone).trim();
  const hasPlus = ascii.startsWith('+');
  const digits = ascii.replace(/\D/g, '');
  if (!digits) return '';
  return hasPlus ? `+${digits}` : digits;
}

function cleanPhoneNumber(phone?: string): string {
  if (!phone) return '';
  const digits = toEnglishDigits(phone).replace(/\D/g, '');
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('01')) return '88' + digits;
  return digits;
}

function normalizeSearchDigits(phone?: string): string {
  if (!phone) return '';
  const d = toEnglishDigits(phone).replace(/\D/g, '');
  if (d.startsWith('880') && d.length >= 13) return d.slice(2);
  if (d.startsWith('88') && d.length >= 13) return d.slice(2);
  return d;
}

function escapeVCardText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function buildStudentVCard(s: Student): string | null {
  const gPhone = sanitizeDialPhone(s.guardianMobile);
  const sPhone = sanitizeDialPhone(s.studentMobile);
  if (!gPhone && !sPhone) return null;

  const clsLabel = classNamesMap[s.className] || s.className;
  const displayName = (s.studentNameBn || s.studentNameEn || 'শিক্ষার্থী').trim();
  const fullName = `${displayName} (রোল ${toBengaliNumber(s.roll)}, ${clsLabel})`;
  const safeUid = (s.id || `${s.className}-${s.roll}-${gPhone || sPhone}`).replace(/[^a-zA-Z0-9_-]/g, '');

  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `UID:mybook-${safeUid}`,
    `FN;CHARSET=UTF-8:${fullName.replace(/\r?\n/g, ' ')}`,
    `N;CHARSET=UTF-8:;${escapeVCardText(fullName)};;;`,
  ];
  if (gPhone) lines.push(`TEL;TYPE=CELL,VOICE:${gPhone}`);
  if (sPhone && sPhone !== gPhone) lines.push(`TEL;TYPE=HOME:${sPhone}`);
  if (s.fatherNameBn) {
    lines.push(`NOTE;CHARSET=UTF-8:${escapeVCardText(`পিতা: ${s.fatherNameBn.trim()}`)}`);
  }
  lines.push('END:VCARD');
  return lines.join('\r\n');
}

function downloadVcfFile(filename: string, vcards: string[]) {
  // Trailing CRLF prevents strict vCard parsers from dropping the final contact.
  const blob = new Blob([vcards.join('\r\n') + '\r\n'], { type: 'text/vcard;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function QuickPhoneBookDialog({
  open,
  onOpenChange,
  allStudents,
  selectedYear,
}: QuickPhoneBookDialogProps) {
  const db = useFirestore();
  const { toast } = useToast();
  const { availableYears } = useAcademicYear();

  const [popupYear, setPopupYear] = useState<string>(selectedYear);
  const [customYearStudents, setCustomYearStudents] = useState<Student[] | null>(null);
  const [isLoadingYear, setIsLoadingYear] = useState(false);

  const [selectedClass, setSelectedClass] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [mode, setMode] = useState<'list' | 'add' | 'edit'>('list');
  const [addTab, setAddTab] = useState<'existing' | 'new'>('existing');
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);

  const [targetClass, setTargetClass] = useState<string>('6');
  const [targetStudentId, setTargetStudentId] = useState<string>('');
  const [newName, setNewName] = useState('');
  const [newRoll, setNewRoll] = useState('');
  const [newFatherName, setNewFatherName] = useState('');
  const [guardianMobile, setGuardianMobile] = useState('');
  const [studentMobile, setStudentMobile] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setPopupYear(selectedYear);
      setCustomYearStudents(null);
    }
  }, [open, selectedYear]);

  useEffect(() => {
    if (!open || !db) return;
    if (popupYear === selectedYear) {
      setCustomYearStudents(null);
      setIsLoadingYear(false);
      return;
    }

    setIsLoadingYear(true);
    const studentsQuery =
      popupYear === 'all'
        ? query(collection(db, 'students'))
        : query(collection(db, 'students'), where('academicYear', '==', popupYear));

    const unsubscribe = onSnapshot(
      studentsQuery,
      (snap) => {
        setCustomYearStudents(snap.docs.map(studentFromDoc));
        setIsLoadingYear(false);
      },
      () => {
        setIsLoadingYear(false);
      }
    );

    return () => unsubscribe();
  }, [open, db, popupYear, selectedYear]);

  const yearStudents = useMemo(() => {
    if (popupYear !== selectedYear && customYearStudents !== null) {
      return customYearStudents;
    }
    return allStudents.filter(
      (s) => popupYear === 'all' || !s.academicYear || s.academicYear === popupYear
    );
  }, [allStudents, customYearStudents, popupYear, selectedYear]);

  const filteredStudents = useMemo(() => {
    return yearStudents
      .filter((student) => {
        if (selectedClass !== 'all' && student.className !== selectedClass) {
          return false;
        }
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase().trim();
        const qDigits = normalizeSearchDigits(q);
        const nameBn = (student.studentNameBn || '').toLowerCase();
        const nameEn = (student.studentNameEn || '').toLowerCase();
        const roll = String(student.roll || '');
        const gMob = (student.guardianMobile || '').toLowerCase();
        const sMob = (student.studentMobile || '').toLowerCase();
        const gDigits = normalizeSearchDigits(student.guardianMobile);
        const sDigits = normalizeSearchDigits(student.studentMobile);
        return (
          nameBn.includes(q) ||
          nameEn.includes(q) ||
          roll.includes(q) ||
          gMob.includes(q) ||
          sMob.includes(q) ||
          (qDigits.length >= 3 && (gDigits.includes(qDigits) || sDigits.includes(qDigits)))
        );
      })
      .sort((a, b) => {
        if (a.className !== b.className) {
          return (Number(a.className) || 0) - (Number(b.className) || 0);
        }
        return (Number(a.roll) || 0) - (Number(b.roll) || 0);
      });
  }, [yearStudents, selectedClass, searchQuery]);

  const studentsInTargetClass = useMemo(() => {
    return yearStudents
      .filter((s) => s.className === targetClass)
      .sort((a, b) => (Number(a.roll) || 0) - (Number(b.roll) || 0));
  }, [yearStudents, targetClass]);

  const stats = useMemo(() => {
    const withPhone = filteredStudents.filter(
      (s) => Boolean(sanitizeDialPhone(s.guardianMobile) || sanitizeDialPhone(s.studentMobile))
    ).length;
    return {
      total: filteredStudents.length,
      withPhone,
      missing: filteredStudents.length - withPhone,
    };
  }, [filteredStudents]);

  const handleExportVcf = () => {
    const vcards = filteredStudents
      .map(buildStudentVCard)
      .filter((card): card is string => Boolean(card));
    if (vcards.length === 0) {
      toast({ variant: 'destructive', title: 'নম্বর নেই', description: 'এক্সপোর্ট করার মতো কোনো সঠিক ফোন নম্বর পাওয়া যায়নি।' });
      return;
    }

    const clsTag = selectedClass === 'all' ? 'All' : `Class${selectedClass}`;
    downloadVcfFile(`PhoneBook_${popupYear}_${clsTag}.vcf`, vcards);

    const isFiltered = selectedClass !== 'all' || Boolean(searchQuery.trim());
    toast({
      title: 'vCard (.vcf) ডাউনলোড হয়েছে',
      description: isFiltered
        ? `${toBengaliNumber(vcards.length)} জনের ফিল্টার করা নম্বর ফাইল তৈরি হয়েছে। সব নম্বর পেতে "সব শ্রেণি" সিলেক্ট করুন।`
        : `${toBengaliNumber(vcards.length)} জনের নম্বর ফাইল তৈরি হয়েছে। ফাইলটি ওপেন করে Contacts-এ ইম্পোর্ট করুন।`,
    });
  };

  const handleExportSingleVcf = (student: Student) => {
    const vcard = buildStudentVCard(student);
    if (!vcard) {
      toast({ variant: 'destructive', title: 'নম্বর নেই', description: 'সেভ করার মতো সঠিক ফোন নম্বর পাওয়া যায়নি।' });
      return;
    }
    const clsTag = String(student.className || 'Student').replace(/[^a-zA-Z0-9_-]/g, '');
    const rollTag = String(student.roll || '').replace(/[^a-zA-Z0-9_-]/g, '') || '0';
    downloadVcfFile(`Contact_Class${clsTag}_Roll${rollTag}.vcf`, [vcard]);
    toast({
      title: 'কন্টাক্ট ফাইল (.vcf) তৈরি হয়েছে',
      description: `${student.studentNameBn || 'শিক্ষার্থী'}-এর ফাইলটি ওপেন করে ফোনের Contacts-এ সেভ করুন।`,
    });
  };

  const handleAlaapCall = async (phone: string) => {
    if (!phone) return;
    try {
      await navigator.clipboard?.writeText(phone);
      toast({
        title: 'নম্বর কপি হয়েছে — আলাপ (Alaap)',
        description: `${phone} কপি করা হয়েছে। আলাপ অ্যাপে পেস্ট করে কল দিন।`,
      });
    } catch {
      toast({ title: 'আলাপ ওপেন হচ্ছে...', description: phone });
    }
    const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
    if (isAndroid) {
      window.location.href = 'intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=com.alaap.app;S.browser_fallback_url=https%3A%2F%2Fplay.google.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom.alaap.app;end';
    } else {
      window.open('https://play.google.com/store/apps/details?id=com.alaap.app', '_blank', 'noopener,noreferrer');
    }
  };

  const handleCopy = (number: string, id: string) => {
    if (!number) return;
    navigator.clipboard.writeText(number);
    setCopiedId(id);
    toast({ title: 'নম্বর কপি করা হয়েছে', description: number });
    setTimeout(() => setCopiedId(null), 2000);
  };

  const openEditForStudent = (student: Student) => {
    setEditingStudent(student);
    setGuardianMobile(student.guardianMobile || '');
    setStudentMobile(student.studentMobile || '');
    setMode('edit');
  };

  const openAddMode = () => {
    const defaultCls = selectedClass !== 'all' ? selectedClass : '6';
    setTargetClass(defaultCls);
    setTargetStudentId('');
    setNewName('');
    setNewRoll('');
    setNewFatherName('');
    setGuardianMobile('');
    setStudentMobile('');
    setAddTab('existing');
    setMode('add');
  };

  const handleSelectExistingStudent = (studentId: string) => {
    setTargetStudentId(studentId);
    const found = yearStudents.find((s) => s.id === studentId);
    if (found) {
      setGuardianMobile(found.guardianMobile || '');
      setStudentMobile(found.studentMobile || '');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db) return;

    const saveYear = popupYear === 'all' ? selectedYear : popupYear;

    if (mode === 'edit' && editingStudent) {
      setIsSaving(true);
      try {
        await updateDoc(doc(db, 'students', editingStudent.id), {
          guardianMobile: guardianMobile.trim(),
          studentMobile: studentMobile.trim(),
          updatedAt: serverTimestamp(),
        });
        toast({
          title: 'নম্বর সংরক্ষিত হয়েছে',
          description: `${editingStudent.studentNameBn}-এর নম্বর আপডেট হয়েছে। ডায়াল কলে নাম দেখতে কার্ডের "সেভ" বাটন দিয়ে Contacts-এ যোগ করুন।`,
        });
        setEditingStudent(null);
        setMode('list');
      } catch (err) {
        toast({
          variant: 'destructive',
          title: 'সংরক্ষণ ব্যর্থ',
          description: 'অনুমতি বা নেটওয়ার্ক সমস্যা হয়েছে।',
        });
      } finally {
        setIsSaving(false);
      }
      return;
    }

    if (mode === 'add') {
      if (addTab === 'existing') {
        if (!targetStudentId) {
          toast({
            variant: 'destructive',
            title: 'শিক্ষার্থী নির্বাচন করুন',
            description: 'তালিকা থেকে একজন শিক্ষার্থী বেছে নিন।',
          });
          return;
        }
        if (!guardianMobile.trim() && !studentMobile.trim()) {
          toast({
            variant: 'destructive',
            title: 'নম্বর লিখুন',
            description: 'কমপক্ষে একটি মোবাইল নম্বর লিখুন।',
          });
          return;
        }
        setIsSaving(true);
        try {
          const found = yearStudents.find((s) => s.id === targetStudentId);
          await updateDoc(doc(db, 'students', targetStudentId), {
            guardianMobile: guardianMobile.trim(),
            studentMobile: studentMobile.trim(),
            updatedAt: serverTimestamp(),
          });
          toast({
            title: 'নম্বর যুক্ত হয়েছে',
            description: `${found?.studentNameBn || 'শিক্ষার্থী'}-এর নম্বর সেভ হয়েছে। ডায়াল কলে নাম দেখতে কার্ডের "সেভ" বাটন দিয়ে Contacts-এ যোগ করুন।`,
          });
          setMode('list');
        } catch (err) {
          toast({
            variant: 'destructive',
            title: 'সংরক্ষণ ব্যর্থ',
            description: 'নম্বর সেভ করা যায়নি।',
          });
        } finally {
          setIsSaving(false);
        }
      } else {
        if (!newName.trim() || (!guardianMobile.trim() && !studentMobile.trim())) {
          toast({
            variant: 'destructive',
            title: 'তথ্য অসম্পূর্ণ',
            description: 'নাম এবং কমপক্ষে একটি মোবাইল নম্বর লিখুন।',
          });
          return;
        }
        setIsSaving(true);
        try {
          const rollNum = Number(newRoll) || studentsInTargetClass.length + 1;
          const yearSuffix = String(saveYear).slice(-2);
          const classNum = String(targetClass).padStart(2, '0');
          const serial = String(rollNum).padStart(4, '0');
          await addDoc(collection(db, 'students'), {
            studentNameBn: newName.trim(),
            fatherNameBn: newFatherName.trim() || '',
            className: targetClass,
            roll: rollNum,
            generatedId: `${yearSuffix}${classNum}${serial}`,
            guardianMobile: guardianMobile.trim(),
            studentMobile: studentMobile.trim(),
            academicYear: saveYear,
            balance: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          toast({
            title: 'নতুন নম্বর যুক্ত হয়েছে',
            description: `${newName.trim()} (${classNamesMap[targetClass] || targetClass}) যুক্ত হয়েছে। ডায়াল কলে নাম দেখতে কার্ডের "সেভ" বাটন দিয়ে Contacts-এ যোগ করুন।`,
          });
          setSelectedClass(targetClass);
          setMode('list');
        } catch (err) {
          toast({
            variant: 'destructive',
            title: 'সংরক্ষণ ব্যর্থ',
            description: 'নতুন নম্বর যুক্ত করা যায়নি।',
          });
        } finally {
          setIsSaving(false);
        }
      }
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) {
          setMode('list');
          setEditingStudent(null);
        }
      }}
    >
      <DialogContent className="font-kalpurush z-[150] sm:max-w-3xl w-[95vw] max-h-[84vh] flex flex-col p-0 overflow-hidden border-2 border-sky-600 rounded-2xl shadow-2xl">
        {/* Header */}
        <DialogHeader className="p-4 sm:p-5 bg-gradient-to-r from-sky-600 to-indigo-600 text-white shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
            <div>
              <DialogTitle className="text-lg sm:text-xl font-black flex items-center gap-2">
                <Phone className="h-5 w-5" />
                <span>কুইক ফোনবুক ও কমিউনিকেশন</span>
              </DialogTitle>
              <DialogDescription className="text-sky-100 text-xs font-bold mt-0.5">
                সাল ও শ্রেণি সিলেক্ট করে সরাসরি কল, মেসেজ, হোয়াটসঅ্যাপ ও নতুন নম্বর যোগ করুন
              </DialogDescription>
            </div>
            {mode === 'list' ? (
              <Button
                type="button"
                size="sm"
                onClick={openAddMode}
                className="bg-white text-sky-700 hover:bg-sky-50 font-black text-xs h-9 px-3 rounded-xl shadow-md gap-1.5"
              >
                <PlusCircle className="h-4 w-4" />
                নতুন নম্বর যোগ করুন
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setMode('list');
                  setEditingStudent(null);
                }}
                className="bg-white/20 hover:bg-white/30 text-white border border-white/30 font-black text-xs h-8 px-3 rounded-xl gap-1"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                তালিকায় ফিরুন
              </Button>
            )}
          </div>
        </DialogHeader>

        {mode === 'list' ? (
          <>
            {/* Filters */}
            <div className="p-3 sm:p-4 bg-slate-50 border-b space-y-2.5 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                {/* Year Selector */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <Select value={popupYear} onValueChange={setPopupYear}>
                    <SelectTrigger className="h-8 w-36 bg-white border-2 border-sky-300 font-black text-xs text-sky-900">
                      <Calendar className="h-3.5 w-3.5 text-sky-600 mr-1 shrink-0" />
                      <SelectValue placeholder="সাল" />
                    </SelectTrigger>
                    <SelectContent className="font-kalpurush z-[160] max-h-64">
                      <SelectItem value="all" className="font-bold text-xs">
                        সকল সাল
                      </SelectItem>
                      {availableYears.map((yr) => (
                        <SelectItem key={yr} value={yr} className="font-bold text-xs">
                          শিক্ষাবর্ষ {toBengaliNumber(yr)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Class Selector Pills */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 flex-1">
                  <Button
                    type="button"
                    size="sm"
                    variant={selectedClass === 'all' ? 'default' : 'outline'}
                    onClick={() => setSelectedClass('all')}
                    className={cn(
                      'font-black text-xs h-8 px-3 shrink-0 rounded-lg',
                      selectedClass === 'all'
                        ? 'bg-sky-600 hover:bg-sky-700 text-white'
                        : 'bg-white text-slate-700'
                    )}
                  >
                    সব শ্রেণি ({toBengaliNumber(yearStudents.length)})
                  </Button>
                  {['6', '7', '8', '9', '10'].map((cls) => {
                    const count = yearStudents.filter((s) => s.className === cls).length;
                    return (
                      <Button
                        key={cls}
                        type="button"
                        size="sm"
                        variant={selectedClass === cls ? 'default' : 'outline'}
                        onClick={() => setSelectedClass(cls)}
                        className={cn(
                          'font-black text-xs h-8 px-3 shrink-0 rounded-lg',
                          selectedClass === cls
                            ? 'bg-sky-600 hover:bg-sky-700 text-white'
                            : 'bg-white text-slate-700'
                        )}
                      >
                        {classNamesMap[cls]} ({toBengaliNumber(count)})
                      </Button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center justify-between">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <Input
                    placeholder="নাম, রোল বা অচেনা নম্বর পেস্ট করে খুঁজুন (+880/01...)..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9 h-9 bg-white border-slate-300 font-bold text-xs sm:text-sm"
                  />
                </div>
                <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                  <Badge variant="outline" className="bg-emerald-50 text-emerald-800 border-emerald-300 font-black text-[11px] px-2.5 py-1">
                    নম্বরযুক্ত: {toBengaliNumber(stats.withPhone)} জন
                  </Badge>
                  {stats.missing > 0 && (
                    <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-300 font-black text-[11px] px-2.5 py-1">
                      নম্বরহীন: {toBengaliNumber(stats.missing)} জন
                    </Badge>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleExportVcf}
                    className="h-7 px-2.5 text-[11px] font-black border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100 gap-1"
                    title="ফোনের কন্টাক্টে ইম্পোর্ট করার জন্য .vcf ফাইল ডাউনলোড করুন"
                  >
                    <Download className="h-3 w-3" />
                    .vcf ডাউনলোড
                  </Button>
                </div>
              </div>
            </div>

            {/* Scrollable Student List */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5 bg-white">
              {isLoadingYear ? (
                <div className="text-center py-12 text-slate-500 font-bold flex flex-col items-center gap-2">
                  <Loader2 className="h-7 w-7 animate-spin text-sky-600" />
                  <span>{toBengaliNumber(popupYear)} সালের তথ্য লোড হচ্ছে...</span>
                </div>
              ) : filteredStudents.length === 0 ? (
                <div className="text-center py-12 text-slate-500 font-bold">
                  <Users className="h-10 w-10 mx-auto text-slate-300 mb-2" />
                  এই সাল ও শ্রেণিতে কোনো শিক্ষার্থীর তথ্য পাওয়া যায়নি।
                </div>
              ) : (
                filteredStudents.map((student) => {
                  const mainPhone = student.guardianMobile || student.studentMobile || '';
                  const dialPhone = sanitizeDialPhone(mainPhone) || mainPhone.trim();
                  const cleanMain = cleanPhoneNumber(mainPhone);
                  const hasPhone = Boolean(dialPhone);

                  return (
                    <div
                      key={student.id}
                      className="p-3 rounded-xl border border-slate-200 hover:border-sky-300 bg-slate-50/40 hover:bg-sky-50/30 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge className="bg-sky-100 text-sky-900 border border-sky-300 font-black text-xs px-2 py-0">
                            রোল {toBengaliNumber(student.roll)}
                          </Badge>
                          <span className="font-black text-sm sm:text-base text-slate-900 truncate">
                            {student.studentNameBn}
                          </span>
                          <Badge variant="secondary" className="text-[10px] font-bold">
                            {classNamesMap[student.className] || student.className}
                          </Badge>
                          {popupYear === 'all' && student.academicYear && (
                            <Badge variant="outline" className="text-[10px] font-bold text-slate-500">
                              {toBengaliNumber(student.academicYear)}
                            </Badge>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-bold text-slate-600">
                          {student.fatherNameBn && (
                            <span>পিতা: {student.fatherNameBn}</span>
                          )}
                          {student.guardianMobile ? (
                            <span className="inline-flex items-center gap-1 text-slate-800 font-mono">
                              <Smartphone className="h-3.5 w-3.5 text-sky-600" />
                              {student.guardianMobile}
                              <button
                                type="button"
                                onClick={() => handleCopy(student.guardianMobile!, `g-${student.id}`)}
                                className="p-0.5 hover:bg-slate-200 rounded text-slate-500"
                                title="নম্বর কপি করুন"
                              >
                                {copiedId === `g-${student.id}` ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            </span>
                          ) : (
                            <span className="text-rose-500 text-[11px]">অভিভাবকের নম্বর যুক্ত নেই</span>
                          )}
                          {student.studentMobile && (
                            <span className="inline-flex items-center gap-1 text-slate-600 font-mono text-[11px]">
                              (শিক্ষার্থী: {student.studentMobile})
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Action Buttons */}
                      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                        {hasPhone ? (
                          <>
                            <a
                              href={`tel:${dialPhone}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-sm transition"
                              title={`${dialPhone} নম্বরে কল করুন`}
                            >
                              <PhoneCall className="h-3.5 w-3.5" />
                              <span>কল</span>
                            </a>
                            <a
                              href={`sms:${dialPhone}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-black text-xs shadow-sm transition"
                              title={`${dialPhone} নম্বরে এসএমএস পাঠান`}
                            >
                              <MessageSquare className="h-3.5 w-3.5" />
                              <span>মেসেজ</span>
                            </a>
                            <a
                              href={`https://wa.me/${cleanMain}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-green-600 hover:bg-green-700 text-white font-black text-xs shadow-sm transition"
                              title={`${dialPhone} নম্বরে হোয়াটসঅ্যাপ`}
                            >
                              <span>WhatsApp</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => handleAlaapCall(dialPhone)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-black text-xs shadow-sm transition cursor-pointer"
                              title={`${dialPhone} কপি করে আলাপ (Alaap) অ্যাপ ওপেন করুন`}
                            >
                              <Phone className="h-3.5 w-3.5" />
                              <span>আলাপ</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportSingleVcf(student)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-black text-xs shadow-sm transition cursor-pointer"
                              title={`${student.studentNameBn || 'শিক্ষার্থী'}-এর নম্বর ফোনের Contacts-এ সেভ করতে .vcf ডাউনলোড করুন`}
                            >
                              <UserPlus className="h-3.5 w-3.5" />
                              <span>সেভ</span>
                            </button>
                          </>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openEditForStudent(student)}
                          className={cn(
                            'h-8 px-2.5 text-xs font-black border-slate-300',
                            !hasPhone && 'border-sky-400 text-sky-700 bg-sky-50 hover:bg-sky-100'
                          )}
                        >
                          <Edit3 className="h-3.5 w-3.5 mr-1" />
                          {hasPhone ? 'এডিট' : '+ নম্বর যোগ'}
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : (
          /* Add / Edit Form */
          <form onSubmit={handleSave} className="p-4 sm:p-6 space-y-4 overflow-y-auto bg-white">
            {mode === 'edit' && editingStudent ? (
              <div className="p-3 bg-sky-50 rounded-xl border border-sky-200">
                <p className="font-black text-slate-900 text-base">{editingStudent.studentNameBn}</p>
                <div className="flex flex-wrap gap-3 text-xs font-bold text-slate-600 mt-1">
                  <span>শ্রেণি: {classNamesMap[editingStudent.className] || editingStudent.className}</span>
                  <span>রোল: {toBengaliNumber(editingStudent.roll)}</span>
                  {editingStudent.fatherNameBn && <span>পিতা: {editingStudent.fatherNameBn}</span>}
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setAddTab('existing')}
                    className={cn(
                      'py-2 rounded-lg text-xs font-black transition-all',
                      addTab === 'existing'
                        ? 'bg-white text-sky-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    বিদ্যমান শিক্ষার্থীর নম্বর
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddTab('new')}
                    className={cn(
                      'py-2 rounded-lg text-xs font-black transition-all',
                      addTab === 'new'
                        ? 'bg-white text-sky-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    + নতুন শিক্ষার্থী / কন্টাক্ট
                  </button>
                </div>

                <div className="space-y-1.5">
                  <Label className="font-black text-xs text-slate-700">শ্রেণি নির্বাচন</Label>
                  <Select
                    value={targetClass}
                    onValueChange={(v) => {
                      setTargetClass(v);
                      setTargetStudentId('');
                    }}
                  >
                    <SelectTrigger className="h-10 border-2 font-bold">
                      <SelectValue placeholder="শ্রেণি সিলেক্ট করুন" />
                    </SelectTrigger>
                    <SelectContent className="font-kalpurush z-[160]">
                      {Object.entries(classNamesMap).map(([id, label]) => (
                        <SelectItem key={id} value={id} className="font-bold">
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {addTab === 'existing' ? (
                  <div className="space-y-1.5">
                    <Label className="font-black text-xs text-slate-700">শিক্ষার্থী নির্বাচন করুন</Label>
                    <Select value={targetStudentId} onValueChange={handleSelectExistingStudent}>
                      <SelectTrigger className="h-10 border-2 font-bold">
                        <SelectValue placeholder="শিক্ষার্থী বেছে নিন..." />
                      </SelectTrigger>
                      <SelectContent className="font-kalpurush z-[160] max-h-60">
                        {studentsInTargetClass.map((st) => (
                          <SelectItem key={st.id} value={st.id} className="font-bold">
                            রোল {toBengaliNumber(st.roll)} — {st.studentNameBn}{' '}
                            {st.guardianMobile ? `(${st.guardianMobile})` : '(নম্বর নেই)'}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2 space-y-1.5">
                      <Label className="font-black text-xs text-slate-700">শিক্ষার্থীর নাম *</Label>
                      <Input
                        placeholder="নাম লিখুন..."
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        className="h-10 border-2 font-bold"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="font-black text-xs text-slate-700">রোল</Label>
                      <Input
                        type="number"
                        placeholder="রোল"
                        value={newRoll}
                        onChange={(e) => setNewRoll(e.target.value)}
                        className="h-10 border-2 font-bold"
                      />
                    </div>
                    <div className="sm:col-span-3 space-y-1.5">
                      <Label className="font-black text-xs text-slate-700">পিতা / অভিভাবকের নাম (ঐচ্ছিক)</Label>
                      <Input
                        placeholder="অভিভাবকের নাম..."
                        value={newFatherName}
                        onChange={(e) => setNewFatherName(e.target.value)}
                        className="h-10 border-2 font-bold"
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="font-black text-xs text-slate-700">অভিভাবকের মোবাইল নম্বর (প্রধান)</Label>
                <Input
                  type="tel"
                  placeholder="যেমন: 01700000000"
                  value={guardianMobile}
                  onChange={(e) => setGuardianMobile(e.target.value)}
                  className="h-10 border-2 font-mono font-bold text-base"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="font-black text-xs text-slate-700">শিক্ষার্থীর মোবাইল নম্বর (ঐচ্ছিক)</Label>
                <Input
                  type="tel"
                  placeholder="যেমন: 01800000000"
                  value={studentMobile}
                  onChange={(e) => setStudentMobile(e.target.value)}
                  className="h-10 border-2 font-mono font-bold text-base"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setMode('list');
                  setEditingStudent(null);
                }}
                disabled={isSaving}
                className="font-bold"
              >
                বাতিল
              </Button>
              <Button
                type="submit"
                disabled={isSaving}
                className="bg-sky-600 hover:bg-sky-700 text-white font-black gap-1.5"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    সংরক্ষণ হচ্ছে...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    সেভ করুন
                  </>
                )}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}