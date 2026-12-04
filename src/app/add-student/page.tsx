
'use client';

import { useState, useRef, useEffect, useMemo } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Upload, FileUp, Download, ArrowRight, ArrowLeft, CheckCircle2, User, Users, Home, GraduationCap, Loader2 } from 'lucide-react';
import { useToast } from "@/hooks/use-toast";
import { addStudent, NewStudentData } from '@/lib/student-data';
import { getSubjects, Subject } from '@/lib/subjects';
import { useAcademicYear } from '@/context/AcademicYearContext';
import { useFirestore } from '@/firebase';
import { collection, getDocs, query, where, orderBy, limit } from 'firebase/firestore';
import { DatePicker } from '@/components/ui/date-picker';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { Checkbox } from '@/components/ui/checkbox';
import { Separator } from '@/components/ui/separator';

function toBengaliNumber(str: string | number | undefined | null) {
    if (!str && str !== 0) return '';
    const bengaliDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
    return String(str).replace(/[0-9]/g, (w) => bengaliDigits[parseInt(w, 10)]);
}

const classNamesMap: Record<string, string> = { '6': '৬ষ্ঠ', '7': '৭ম', '8': '৮ম', '9': '৯ম', '10': '১০ম' };

const initialStudentState: NewStudentData = {
  roll: undefined,
  className: '',
  academicYear: '',
  group: '',
  optionalSubject: '',
  studentNameBn: '',
  studentNameEn: '',
  dob: undefined,
  birthRegNo: '',
  gender: '',
  religion: '',
  photoUrl: '',
  fatherNameBn: '',
  fatherNameEn: '',
  fatherNid: '',
  motherNameBn: '',
  motherNameEn: '',
  motherNid: '',
  guardianMobile: '',
  studentMobile: '',
  presentVillage: '',
  presentUnion: '',
  presentPostOffice: '',
  presentUpazila: '',
  presentDistrict: '',
  permanentVillage: '',
  permanentUnion: '',
  permanentPostOffice: '',
  permanentUpazila: '',
  permanentDistrict: '',
  previousSchool: '',
  prevRegNo: '',
  prevPassingYear: '',
  prevBoard: '',
};

const inputFocusClasses = "transition-all duration-300 focus:ring-2 focus:ring-primary/20 focus:border-primary hover:border-primary/50";

export default function AddStudentPage() {
    const router = useRouter();
    const { toast } = useToast();
    const { selectedYear, availableYears } = useAcademicYear();
    const db = useFirestore();
    const { hasPermission } = useAuth();
    const canManageAddStudent = hasPermission('manage:students') || hasPermission('manage:home-quick-admission');
    const canViewAddStudent = canManageAddStudent || hasPermission('view:add-student') || hasPermission('view:home-quick-admission');
    
    const [currentStep, setCurrentStep] = useState(1);
    const [student, setStudent] = useState<NewStudentData>(initialStudentState);
    const [photoPreview, setPhotoPreview] = useState<string | null>(null);
    const [optionalSubjects, setOptionalSubjects] = useState<Subject[]>([]);
    const [isClient, setIsClient] = useState(false);
    const [isFetchingRoll, setIsFetchingRoll] = useState(false);

    useEffect(() => {
        setIsClient(true);
    }, []);

    useEffect(() => {
        if (selectedYear) {
            setStudent(prev => ({...prev, academicYear: selectedYear}));
        }
    }, [selectedYear]);

    // Auto-fill Roll Logic - Fixed to fetch Max Roll correctly for selected Year/Class
    useEffect(() => {
        if (db && student.className && student.academicYear && isClient) {
            const fetchNextRoll = async () => {
                setIsFetchingRoll(true);
                try {
                    const q = query(
                        collection(db, "students"),
                        where("academicYear", "==", String(student.academicYear)),
                        where("className", "==", String(student.className)),
                        orderBy("roll", "desc"),
                        limit(1)
                    );
                    const snap = await getDocs(q);
                    if (!snap.empty) {
                        const lastRoll = Number(snap.docs[0].data().roll) || 0;
                        handleInputChange('roll', lastRoll + 1);
                    } else {
                        handleInputChange('roll', 1);
                    }
                } catch (e: any) {
                    // Fallback to manual max calculation if index is not ready
                    const manualQuery = query(
                        collection(db, "students"),
                        where("academicYear", "==", String(student.academicYear)),
                        where("className", "==", String(student.className))
                    );
                    const manualSnap = await getDocs(manualQuery);
                    if (!manualSnap.empty) {
                        const rolls = manualSnap.docs.map(d => Number(d.data().roll) || 0);
                        const maxRoll = Math.max(...rolls);
                        handleInputChange('roll', maxRoll + 1);
                    } else {
                        handleInputChange('roll', 1);
                    }
                } finally {
                    setIsFetchingRoll(false);
                }
            };
            fetchNextRoll();
        }
    }, [student.className, student.academicYear, db, isClient]);

    useEffect(() => {
        const studentClassName = student.className;
        const studentGroup = student.group;
        if (studentClassName === '9' || studentClassName === '10') {
            const allSubjects = getSubjects(studentClassName, studentGroup);
            const opts = allSubjects.filter(s => 
                (studentGroup === 'science' && (s.name === 'উচ্চতর গণিত' || s.name === 'কৃষি শিক্ষা')) ||
                (studentGroup === 'arts' && s.name === 'কৃষি শিক্ষা') ||
                (studentGroup === 'commerce' && s.name === 'কৃষি শিক্ষা')
            );
            setOptionalSubjects(opts);
        } else {
            setOptionalSubjects([]);
            handleInputChange('optionalSubject', '');
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [student.className, student.group]);


    const handleInputChange = (field: keyof NewStudentData, value: any) => {
        setStudent(prev => ({...prev, [field]: value}));
    };

    const handlePhotoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;
        if (file.size > 2 * 1024 * 1024) {
            toast({ variant: "destructive", title: "ফাইল বড়", description: "২ মেগাবাইটের কম সাইজের ছবি দিন।" });
            return;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
            const dataUrl = e.target?.result as string;
            setPhotoPreview(dataUrl);
            handleInputChange('photoUrl', dataUrl);
        };
        reader.readAsDataURL(file);
    };

    const isStepValid = () => {
        if (currentStep === 1) {
            const baseValid = !!(student.academicYear && student.className && student.roll);
            if (['7', '8', '9'].includes(student.className)) {
                return baseValid && !!student.prevRegNo;
            }
            return baseValid;
        }
        if (currentStep === 2) {
            return !!(student.studentNameBn && student.dob && student.gender && student.religion && student.photoUrl);
        }
        if (currentStep === 3) {
            return !!(student.fatherNameBn && student.motherNameBn && student.guardianMobile);
        }
        if (currentStep === 4) {
            return !!(student.presentVillage && student.presentUpazila && student.presentDistrict);
        }
        return true;
    };

    const nextStep = () => {
        if (isStepValid()) {
            setCurrentStep(prev => Math.min(prev + 1, 4));
        } else {
            toast({
                variant: "destructive",
                title: "তথ্য অসম্পূর্ণ",
                description: "অনুগ্রহ করে এই ধাপের সকল আবশ্যকীয় (*) তথ্য পূরণ করুন।"
            });
        }
    };

    const prevStep = () => setCurrentStep(prev => Math.max(prev - 1, 1));

    const handleSameAddress = (checked: boolean | string) => {
        if (checked) {
            setStudent(prev => ({
                ...prev,
                permanentVillage: prev.presentVillage,
                permanentUnion: prev.presentUnion,
                permanentPostOffice: prev.presentPostOffice,
                permanentUpazila: prev.presentUpazila,
                permanentDistrict: prev.presentDistrict,
            }));
        } else {
            setStudent(prev => ({
                ...prev,
                permanentVillage: '',
                permanentUnion: '',
                permanentPostOffice: '',
                permanentUpazila: '',
                permanentDistrict: '',
            }));
        }
    };

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!db) return;
    if (!canManageAddStudent) {
        toast({ variant: "destructive", title: "অনুমতি নেই", description: "আপনার নতুন শিক্ষার্থী ভর্তি (ম্যানেজ) করার পারমিশন নেই।" });
        return;
    }

        if (!isStepValid()) {
            toast({ variant: "destructive", title: "তথ্য অসম্পূর্ণ", description: "ফরমের সকল তথ্য সঠিকভাবে পূরণ করুন।" });
            return;
        }
        
        addStudent(db, student).then(() => {
            toast({ title: "শিক্ষার্থী সফলভাবে ভর্তি করা হয়েছে" });
            router.push('/student-list');
        }).catch(() => {});
    };

    const steps = [
        { id: 1, title: 'প্রাতিষ্ঠানিক তথ্য', icon: GraduationCap },
        { id: 2, title: 'শিক্ষার্থীর তথ্য', icon: User },
        { id: 3, title: 'অভিভাবকের তথ্য', icon: Users },
        { id: 4, title: 'ঠিকানা ও যোগাযোগ', icon: Home },
    ];

  if (isClient && !canViewAddStudent) {
    return (
      <div className="max-w-xl mx-auto py-16 px-4 text-center font-kalpurush">
        <Card className="p-8 border-2 border-rose-200 bg-rose-50/40">
          <CardTitle className="text-xl font-black text-rose-900">নতুন শিক্ষার্থী ভর্তি দেখার অনুমতি নেই</CardTitle>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full flex-col font-kalpurush">
      <main className="flex flex-1 flex-col gap-4 p-4 md:gap-8 md:p-8 pb-40">
        <Card className="max-w-4xl mx-auto w-full shadow-xl rounded-3xl overflow-hidden border-none">
          <CardHeader className="bg-white/80 border-b pb-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:justify-between sm:items-center">
                <div>
                    <CardTitle className="text-2xl font-black text-primary">নতুন শিক্ষার্থী ভর্তি</CardTitle>
                    <CardDescription className="font-bold">সঠিক তথ্য দিয়ে ফরমটি ৪টি ধাপে পূরণ করুন</CardDescription>
                </div>
            </div>

            <div className="mt-8 relative px-4">
                <Progress value={(currentStep / 4) * 100} className="h-2 mb-8" />
                <div className="flex justify-between absolute w-full left-0 top-[-10px] px-2">
                    {steps.map((step) => (
                        <div key={step.id} className="flex flex-col items-center">
                            <div className={cn(
                                "h-8 w-8 rounded-full flex items-center justify-center border-2 transition-all duration-500",
                                currentStep >= step.id ? "bg-primary border-primary text-white scale-110 shadow-md" : "bg-white border-muted-foreground/30 text-muted-foreground"
                            )}>
                                {currentStep > step.id ? <CheckCircle2 className="h-5 w-5" /> : <step.icon className="h-4 w-4" />}
                            </div>
                            <span className={cn(
                                "text-[10px] sm:text-xs mt-2 font-black transition-colors",
                                currentStep >= step.id ? "text-primary" : "text-muted-foreground"
                            )}>{step.title}</span>
                        </div>
                    ))}
                </div>
            </div>
          </CardHeader>
          <CardContent className="pt-10 bg-white">
            {isClient ? (
            <form className="space-y-8" onSubmit={handleSubmit}>
              
              {currentStep === 1 && (
              <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-500">
                  <h3 className="font-black text-xl border-b-4 border-primary/10 pb-2 flex items-center gap-2 text-primary">
                    <GraduationCap className="h-6 w-6" /> ১. প্রাতিষ্ঠানিক তথ্য
                  </h3>
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                      <div className="space-y-2">
                          <Label className="font-bold">শিক্ষাবর্ষ *</Label>
                          <Select required value={student.academicYear || ''} onValueChange={value => handleInputChange('academicYear', value)}>
                              <SelectTrigger className={cn(inputFocusClasses, !student.academicYear && "border-red-300 bg-red-50/30")}><SelectValue /></SelectTrigger>
                              <SelectContent>
                                  {availableYears.map(year => <SelectItem key={year} value={year}>{toBengaliNumber(year)}</SelectItem>)}
                              </SelectContent>
                          </Select>
                      </div>
                      <div className="space-y-2">
                          <Label className="font-bold">শ্রেণি *</Label>
                          <Select required value={student.className} onValueChange={value => handleInputChange('className', value)}>
                              <SelectTrigger className={cn(inputFocusClasses, !student.className && "border-red-300 bg-red-50/30")}><SelectValue placeholder="শ্রেণি" /></SelectTrigger>
                              <SelectContent>
                                  {Object.entries(classNamesMap).map(([v, l]) => <SelectItem key={v} value={v}>{l} শ্রেণি</SelectItem>)}
                              </SelectContent>
                          </Select>
                      </div>
                      <div className="space-y-2 relative">
                          <Label className="font-bold">রোল নম্বর (স্বয়ংক্রিয়) *</Label>
                          <div className="relative">
                            <Input 
                                type="number" 
                                required 
                                value={student.roll || ''} 
                                onChange={e => handleInputChange('roll', parseInt(e.target.value) || undefined)}
                                className={cn(inputFocusClasses, "font-black text-lg bg-slate-50")} 
                            />
                            {isFetchingRoll && <Loader2 className="h-4 w-4 animate-spin absolute right-3 bottom-3 text-primary" />}
                          </div>
                      </div>

                      {['7', '8', '9'].includes(student.className) && (
                          <div className="space-y-2">
                              <Label className={cn("font-bold", !student.prevRegNo && "text-red-600")}>
                                  {student.className === '7' || student.className === '8' ? 'ষষ্ঠ শ্রেণির রেজিষ্ট্রেশন নম্বর *' : 'অষ্টম শ্রেণির রেজিষ্ট্রেশন নম্বর *'}
                              </Label>
                              <Input 
                                  required 
                                  value={student.prevRegNo || ''} 
                                  onChange={e => handleInputChange('prevRegNo', e.target.value)} 
                                  className={cn(inputFocusClasses, !student.prevRegNo && "border-red-300 bg-red-50/30")} 
                                  placeholder="রেজিষ্ট্রেশন নম্বর দিন"
                              />
                          </div>
                      )}

                      <div className="space-y-2 md:col-span-2 lg:col-span-1">
                          <Label className="font-bold">পূর্ববর্তী বিদ্যালয়</Label>
                          <Input value={student.previousSchool || ''} onChange={e => handleInputChange('previousSchool', e.target.value)} className={inputFocusClasses} />
                      </div>

                      {(student.className === '9' || student.className === '10') && (
                        <>
                          <div className="space-y-2">
                              <Label className="font-bold">বিভাগ (গ্রুপ)</Label>
                              <Select value={student.group || ''} onValueChange={v => handleInputChange('group', v)}>
                                  <SelectTrigger className={inputFocusClasses}><SelectValue placeholder="গ্রুপ" /></SelectTrigger>
                                  <SelectContent>
                                      <SelectItem value="science">বিজ্ঞান</SelectItem>
                                      <SelectItem value="arts">মানবিক</SelectItem>
                                      <SelectItem value="commerce">ব্যবসায় শিক্ষা</SelectItem>
                                  </SelectContent>
                              </Select>
                          </div>
                          <div className="space-y-2">
                              <Label className="font-bold">ঐচ্ছিক বিষয়</Label>
                              <Select value={student.optionalSubject || ''} onValueChange={v => handleInputChange('optionalSubject', v)} disabled={optionalSubjects.length === 0}>
                                  <SelectTrigger className={inputFocusClasses}><SelectValue placeholder="ঐচ্ছিক বিষয়" /></SelectTrigger>
                                  <SelectContent>
                                      {optionalSubjects.map(sub => <SelectItem key={sub.name} value={sub.name}>{sub.name}</SelectItem>)}
                                  </SelectContent>
                              </Select>
                          </div>
                        </>
                      )}
                  </div>
                  <div className="flex justify-end pt-6 border-t">
                    <Button type="button" onClick={nextStep} className="px-10 font-black h-12 shadow-lg">পরবর্তী ধাপ <ArrowRight className="ml-2 h-5 w-5" /></Button>
                  </div>
              </div>
              )}

              {currentStep === 2 && (
              <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-500">
                  <h3 className="font-black text-xl border-b-4 border-primary/10 pb-2 flex items-center gap-2 text-primary">
                    <User className="h-6 w-6" /> ২. শিক্ষার্থীর ব্যক্তিগত তথ্য
                  </h3>
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                      <div className="space-y-2">
                          <Label className="font-bold">নাম (বাংলা) *</Label>
                          <Input required value={student.studentNameBn || ''} onChange={e => handleInputChange('studentNameBn', e.target.value)} className={cn(inputFocusClasses, !student.studentNameBn && "border-red-300 bg-red-50/30")} />
                      </div>
                      <div className="space-y-2">
                          <Label className="font-bold">নাম (ইংরেজি)</Label>
                          <Input value={student.studentNameEn || ''} onChange={e => handleInputChange('studentNameEn', e.target.value)} className={cn(inputFocusClasses, "uppercase")} />
                      </div>
                      <div className="space-y-2">
                          <Label className="font-bold">জন্ম তারিখ *</Label>
                          <DatePicker value={student.dob} onChange={date => handleInputChange('dob', date)} />
                      </div>
                      <div className="space-y-2">
                          <Label className="font-bold">লিঙ্গ *</Label>
                          <Select value={student.gender || ''} onValueChange={v => handleInputChange('gender', v)}>
                              <SelectTrigger className={cn(inputFocusClasses, !student.gender && "border-red-300 bg-red-50/30")}><SelectValue placeholder="সিলেক্ট" /></SelectTrigger>
                              <SelectContent>
                                  <SelectItem value="male">পুরুষ</SelectItem>
                                  <SelectItem value="female">মহিলা</SelectItem>
                                  <SelectItem value="other">অন্যান্য</SelectItem>
                              </SelectContent>
                          </Select>
                      </div>
                      <div className="space-y-2">
                          <Label className="font-bold">ধর্ম *</Label>
                          <Select value={student.religion || ''} onValueChange={v => handleInputChange('religion', v)}>
                              <SelectTrigger className={cn(inputFocusClasses, !student.religion && "border-red-300 bg-red-50/30")}><SelectValue placeholder="সিলেক্ট" /></SelectTrigger>
                              <SelectContent>
                                  <SelectItem value="islam">ইসলাম</SelectItem>
                                  <SelectItem value="hinduism">হিন্দু</SelectItem>
                                  <SelectItem value="buddhism">বৌদ্ধ</SelectItem>
                                  <SelectItem value="christianity">খ্রিস্টান</SelectItem>
                                  <SelectItem value="other">অন্যান্য</SelectItem>
                              </SelectContent>
                          </Select>
                      </div>
                       <div className="space-y-2">
                          <Label className="font-bold">ছবি *</Label>
                          <div className={cn("flex items-center gap-4 p-4 border-2 border-dashed rounded-2xl bg-muted/20 transition-all", !student.photoUrl && "border-red-300 bg-red-50/30")}>
                              <div className="w-20 h-20 rounded-xl border-2 border-white shadow-md overflow-hidden bg-white flex items-center justify-center">
                                  {photoPreview ? <img src={photoPreview} alt="Student" className="object-cover w-full h-full" /> : <Upload className="h-6 w-6 text-muted-foreground" />}
                              </div>
                              <div className="space-y-2">
                                <input type="file" className="hidden" id="photo" onChange={handlePhotoChange} accept="image/*" />
                                <Button type="button" variant="outline" size="sm" onClick={() => document.getElementById('photo')?.click()} className="font-bold bg-white">ছবি আপলোড</Button>
                              </div>
                          </div>
                      </div>
                  </div>
                  <div className="flex justify-between pt-6 border-t">
                    <Button type="button" variant="outline" onClick={prevStep} className="font-bold h-12 px-8">পূর্ববর্তী</Button>
                    <Button type="button" onClick={nextStep} className="px-10 font-black h-12 shadow-lg">পরবর্তী ধাপ <ArrowRight className="ml-2 h-5 w-5" /></Button>
                  </div>
              </div>
              )}
              
              {currentStep === 3 && (
              <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-500">
                  <h3 className="font-black text-xl border-b-4 border-primary/10 pb-2 flex items-center gap-2 text-primary">
                    <Users className="h-6 w-6" /> ৩. অভিভাবকের তথ্য
                  </h3>
                   <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                        <div className="space-y-2">
                          <Label className="font-bold">পিতার নাম (বাংলা) *</Label>
                          <Input required value={student.fatherNameBn || ''} onChange={e => handleInputChange('fatherNameBn', e.target.value)} className={cn(inputFocusClasses, !student.fatherNameBn && "border-red-300 bg-red-50/30")} />
                        </div>
                        <div className="space-y-2">
                          <Label className="font-bold">পিতার নাম (ইংরেজি)</Label>
                          <Input value={student.fatherNameEn || ''} onChange={e => handleInputChange('fatherNameEn', e.target.value)} className={cn(inputFocusClasses, "uppercase")} />
                        </div>
                        <div className="space-y-2">
                            <Label className="font-bold">পিতার NID নম্বর</Label>
                            <Input value={student.fatherNid || ''} onChange={e => handleInputChange('fatherNid', e.target.value)} className={inputFocusClasses} />
                        </div>
                        
                        <Separator className="md:col-span-2 my-2" />

                        <div className="space-y-2">
                          <Label className="font-bold">মাতার নাম (বাংলা) *</Label>
                          <Input required value={student.motherNameBn || ''} onChange={e => handleInputChange('motherNameBn', e.target.value)} className={cn(inputFocusClasses, !student.motherNameBn && "border-red-300 bg-red-50/30")} />
                        </div>
                        <div className="space-y-2">
                          <Label className="font-bold">মাতার নাম (ইংরেজি)</Label>
                          <Input value={student.motherNameEn || ''} onChange={e => handleInputChange('motherNameEn', e.target.value)} className={cn(inputFocusClasses, "uppercase")} />
                        </div>
                        <div className="space-y-2">
                            <Label className="font-bold">মাতার NID নম্বর</Label>
                            <Input value={student.motherNid || ''} onChange={e => handleInputChange('motherNid', e.target.value)} className={inputFocusClasses} />
                        </div>

                        <Separator className="md:col-span-2 my-2" />

                        <div className="space-y-2">
                            <Label className="font-bold text-primary">মোবাইল নম্বর (SMS যাবে) *</Label>
                            <Input required value={student.guardianMobile || ''} onChange={e => handleInputChange('guardianMobile', e.target.value)} className={cn(inputFocusClasses, "font-black text-lg", !student.guardianMobile && "border-red-300 bg-red-50/30")} placeholder="উদা: ০১৭..." />
                        </div>
                   </div>
                   <div className="flex justify-between pt-6 border-t">
                    <Button type="button" variant="outline" onClick={prevStep} className="font-bold h-12 px-8">পূর্ববর্তী</Button>
                    <Button type="button" onClick={nextStep} className="px-10 font-black h-12 shadow-lg">পরবর্তী ধাপ <ArrowRight className="ml-2 h-5 w-5" /></Button>
                  </div>
              </div>
              )}

              {currentStep === 4 && (
              <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-500">
                  <div className="space-y-6">
                    <h3 className="font-black text-xl border-b-4 border-primary/10 pb-2 flex items-center gap-2 text-primary">
                        <Home className="h-6 w-6" /> ৪. যোগাযোগ ও ঠিকানা
                    </h3>
                    
                    <div className="space-y-4">
                        <p className="font-black text-sm text-muted-foreground uppercase tracking-widest border-l-4 border-primary pl-2">বর্তমান ঠিকানা</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                            <div className="space-y-2">
                                <Label className="font-bold">গ্রাম/মহল্লা *</Label>
                                <Input required value={student.presentVillage || ''} onChange={e => handleInputChange('presentVillage', e.target.value)} className={cn(inputFocusClasses, !student.presentVillage && "border-red-300 bg-red-50/30")} />
                            </div>
                            <div className="space-y-2">
                                <Label className="font-bold">ইউনিয়ন</Label>
                                <Input value={student.presentUnion || ''} onChange={e => handleInputChange('presentUnion', e.target.value)} className={inputFocusClasses} />
                            </div>
                            <div className="space-y-2">
                                <Label className="font-bold">ডাকঘর</Label>
                                <Input value={student.presentPostOffice || ''} onChange={e => handleInputChange('presentPostOffice', e.target.value)} className={inputFocusClasses} />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label className="font-bold">উপজেলা *</Label>
                                    <Input required value={student.presentUpazila || ''} onChange={e => handleInputChange('presentUpazila', e.target.value)} className={cn(inputFocusClasses, !student.presentUpazila && "border-red-300 bg-red-50/30")} />
                                </div>
                                <div className="space-y-2">
                                    <Label className="font-bold">জেলা *</Label>
                                    <Input required value={student.presentDistrict || ''} onChange={e => handleInputChange('presentDistrict', e.target.value)} className={cn(inputFocusClasses, !student.presentDistrict && "border-red-300 bg-red-50/30")} />
                                </div>
                            </div>
                        </div>
                    </div>

                    <Separator className="my-6" />

                    <div className="space-y-4">
                        <div className="flex justify-between items-center">
                            <p className="font-black text-sm text-muted-foreground uppercase tracking-widest border-l-4 border-emerald-500 pl-2">স্থায়ী ঠিকানা</p>
                            <div className="flex items-center space-x-2 bg-emerald-50 px-3 py-1.5 rounded-full border border-emerald-200">
                                <Checkbox id="same-address" onCheckedChange={handleSameAddress} />
                                <label htmlFor="same-address" className="text-xs font-bold text-emerald-700 cursor-pointer">বর্তমান ঠিকানা আর স্থায়ী একই</label>
                            </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                            <div className="space-y-2">
                                <Label className="font-bold">গ্রাম/মহল্লা</Label>
                                <Input value={student.permanentVillage || ''} onChange={e => handleInputChange('permanentVillage', e.target.value)} className={inputFocusClasses} />
                            </div>
                            <div className="space-y-2">
                                <Label className="font-bold">ইউনিয়ন</Label>
                                <Input value={student.permanentUnion || ''} onChange={e => handleInputChange('permanentUnion', e.target.value)} className={inputFocusClasses} />
                            </div>
                            <div className="space-y-2">
                                <Label className="font-bold">ডাকঘর</Label>
                                <Input value={student.permanentPostOffice || ''} onChange={e => handleInputChange('permanentPostOffice', e.target.value)} className={inputFocusClasses} />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label className="font-bold">উপজেলা</Label>
                                    <Input value={student.permanentUpazila || ''} onChange={e => handleInputChange('permanentUpazila', e.target.value)} className={inputFocusClasses} />
                                </div>
                                <div className="space-y-2">
                                    <Label className="font-bold">জেলা</Label>
                                    <Input value={student.permanentDistrict || ''} onChange={e => handleInputChange('permanentDistrict', e.target.value)} className={inputFocusClasses} />
                                </div>
                            </div>
                        </div>
                    </div>
                  </div>

                <div className="flex justify-between pt-6 border-t">
                    <Button type="button" variant="outline" onClick={prevStep} className="font-bold h-12 px-8">পূর্ববর্তী</Button>
                    <Button type="submit" size="lg" disabled={!canManageAddStudent} className="px-16 font-black shadow-2xl h-14 text-xl">
                      {canManageAddStudent ? 'ভর্তি নিশ্চিত করুন' : 'শুধু দেখার অনুমতি'}
                    </Button>
                </div>
              </div>
              )}

            </form>
            ) : (
            <div className="p-10 space-y-4 text-center italic text-muted-foreground">
                <Loader2 className="h-10 w-10 animate-spin mx-auto text-primary" />
                <p>লোড হচ্ছে...</p>
            </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
