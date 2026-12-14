'use client';
import { PermissionGate } from '@/components/PermissionNotice';

import { useState, useEffect, useMemo, useCallback } from 'react';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useFirestore } from '@/firebase';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { Student, studentFromDoc } from '@/lib/student-data';
import { getAllResults } from '@/lib/results-data';
import { getSubjects } from '@/lib/subjects';
import { processStudentResults } from '@/lib/results-calculation';
import { useAcademicYear } from '@/context/AcademicYearContext';
import { useSchoolInfo } from '@/context/SchoolInfoContext';
import { Printer, ArrowLeft, Award, Info, Loader2, Settings2, Type, FilePen, Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight, AlignJustify, Rows3 } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import { format } from 'date-fns';
import { bn } from 'date-fns/locale';
import { Skeleton } from '@/components/ui/skeleton';
import { Slider } from '@/components/ui/slider';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Separator } from '@/components/ui/separator';

const classNamesMap: { [key: string]: string } = {
  '6': 'ষষ্ঠ', '7': 'সপ্তম', '8': 'অষ্টম', '9': 'নবম', '10': 'দশম',
};

const toBengaliNumber = (str: string | number | undefined | null) => {
  if (!str && str !== 0) return '';
  const bengaliDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(str).replace(/[0-9]/g, (w) => bengaliDigits[parseInt(w, 10)]);
};

export default function AppreciationGeneratorPage() {
  const db = useFirestore();
  const { selectedYear } = useAcademicYear();
  const { schoolInfo } = useSchoolInfo();

  const [isClient, setIsClient] = useState(false);
  const [className, setClassName] = useState<string>('10');
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [isLoadingStudents, setIsLoadingStudents] = useState(false);
  const [isFetchingResults, setIsFetchingResults] = useState(false);
  const [isEditable, setIsEditable] = useState(false);
  const [editableBody, setEditableBody] = useState<string>('');

  // Customization Settings
  const [customSettings, setCustomSettings] = useState({
    watermarkOpacity: 0.05,
    borderStyle: 'border-double',
    fontSize: 20,
    lineHeight: 2.1,
    bold: false,
    italic: false,
    underline: false,
    color: '#000000',
    align: 'justify',
    borderWidth: 'border-[10px]'
  });

  const [formData, setFormData] = useState({
    smarak: `প্রশংসা/${new Date().getFullYear()}/`,
    passingYear: selectedYear,
    gpa: '৫.০০',
    meritPosition: '',
    conduct: 'অত্যন্ত প্রশংসনীয় ও সন্তোষজনক',
    extraContent: 'সে বিদ্যালয়ের যাবতীয় সহ-শিক্ষা কার্যক্রমে সক্রিয় ও স্বতঃস্ফূর্তভাবে অংশগ্রহণ করেছে।',
    issueDate: format(new Date(), "d MMMM, yyyy", { locale: bn })
  });

  useEffect(() => {
    setIsClient(true);
  }, []);

  useEffect(() => {
    if (!db || !className || !isClient) return;

    const fetchStudents = async () => {
      setIsLoadingStudents(true);
      try {
        const q = query(
          collection(db, 'students'),
          where('className', '==', className),
          where('academicYear', '==', selectedYear)
        );
        const snap = await getDocs(q);
        const list = snap.docs.map(studentFromDoc);
        list.sort((a, b) => (Number(a.roll) || 0) - (Number(b.roll) || 0));
        setStudents(list);
        if (list.length > 0) {
            setSelectedStudent(list[0]);
        } else {
            setSelectedStudent(null);
        }
      } catch (e) {
        console.error('Error fetching students:', e);
      } finally {
        setIsLoadingStudents(false);
      }
    };

    fetchStudents();
  }, [db, className, selectedYear, isClient]);

  useEffect(() => {
    if (!db || !selectedStudent || !isClient) return;

    const fetchResults = async () => {
        setIsFetchingResults(true);
        try {
            const allRes = await getAllResults(db, selectedYear);
            const classRes = allRes.filter(r => r.className === selectedStudent.className);
            const subs = getSubjects(selectedStudent.className, selectedStudent.group).filter(s => s.isExamSubject !== false);
            
            const q = query(
                collection(db, 'students'),
                where('className', '==', selectedStudent.className),
                where('academicYear', '==', selectedYear)
            );
            const studentSnap = await getDocs(q);
            const classStudents = studentSnap.docs.map(studentFromDoc);
            
            const processed = processStudentResults(classStudents, classRes, subs);
            const studentResult = processed.find(r => r.student.id === selectedStudent.id);

            if (studentResult) {
                setFormData(prev => ({
                    ...prev,
                    gpa: studentResult.gpa.toFixed(2),
                    meritPosition: studentResult.meritPosition ? String(studentResult.meritPosition) : ''
                }));
            } else {
                setFormData(prev => ({ ...prev, gpa: '৫.০০', meritPosition: '' }));
            }
        } catch (e) {
            console.error("Result fetch error:", e);
        } finally {
            setIsFetchingResults(false);
        }
    };

    fetchResults();
  }, [db, selectedStudent, selectedYear, isClient]);

  // Sync Body
  const studentDob = useMemo(() => selectedStudent?.dob ? toBengaliNumber(format(new Date(selectedStudent.dob), "d MMMM, yyyy", { locale: bn })) : 'প্রযোজ্য নয়', [selectedStudent]);

  useEffect(() => {
    if (selectedStudent) {
      const defaultBody = `<p class="indent-20">
          এতদ্বারা প্রত্যয়ন করা যাচ্ছে যে, <span class="font-black border-b-2 border-black border-dotted px-2 text-blue-950">${selectedStudent.studentNameBn}</span>, 
          পিতা: <span class="border-b-2 border-black border-dotted px-2">${selectedStudent.fatherNameBn}</span>, 
          মাতা: <span class="border-b-2 border-black border-dotted px-2">${selectedStudent.motherNameBn}</span>, 
          গ্রাম: <span class="border-b-2 border-black border-dotted px-2">${selectedStudent.presentVillage || selectedStudent.permanentVillage || 'বিবিধ'}</span>, 
          ডাকঘর: <span class="border-b-2 border-black border-dotted px-2">${selectedStudent.presentPostOffice || selectedStudent.permanentPostOffice || 'বিবিধ'}</span>, 
          উপজেলা: <span class="border-b-2 border-black border-dotted px-2">${selectedStudent.presentUpazila || ''}</span>, 
          জেলা: <span class="border-b-2 border-black border-dotted px-2">${selectedStudent.presentDistrict || ''}</span>।
      </p>
      <p>
          সে অত্র বিদ্যালয়ে <span class="px-2">${toBengaliNumber(formData.passingYear)}</span> শিক্ষাবর্ষে <span class="px-2">${classNamesMap[selectedStudent.className] || selectedStudent.className}</span> শ্রেণিতে (রোল নম্বর: <span className="font-black px-2">${toBengaliNumber(selectedStudent.roll)}</span>) নিয়মিত শিক্ষার্থী হিসেবে সফলতার সাথে অধ্যয়ন সম্পন্ন করেছে। বিদ্যালয়ের রেকর্ড অনুযায়ী তার জন্ম তারিখ: <span className="font-black px-2">${studentDob}</span>।
      </p>
      <p>
          অত্র বিদ্যালয়ে অধ্যয়নকালীন মেধা তালিকায় ${formData.meritPosition ? `(মেধাক্রম: <span class="font-black px-1">${toBengaliNumber(formData.meritPosition)}</span>)` : ''} তার অর্জিত GPA: <span className="font-black px-2 border-b-2 border-black border-dotted text-blue-950">${toBengaliNumber(formData.gpa)}</span>। আমার জানামতে সে কোনো প্রকার রাষ্ট্রবিরোধী বা প্রতিষ্ঠানিক শৃঙ্খলা-পরিপন্থী কাজের সাথে জড়িত ছিল না। তার চরিত্র <span class="font-black px-2 border-b-2 border-black border-dotted">${formData.conduct}</span>। ${formData.extraContent}
      </p>
      <p class="italic text-blue-950 font-black text-center pt-4">
          আমি তার উজ্জ্বল ভবিষ্যৎ ও জীবনের সর্বাঙ্গীণ সাফল্য কামনা করি।
      </p>`;
      setEditableBody(defaultBody);
    }
  }, [selectedStudent, formData, studentDob]);

  const handleFieldChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleFormatting = useCallback((command: string, value: string | null = null) => {
    if (isEditable) {
      document.execCommand(command, false, value || '');
    } else {
      setCustomSettings(prev => {
        const next = { ...prev };
        if (command === 'bold') next.bold = !prev.bold;
        else if (command === 'italic') next.italic = !prev.italic;
        else if (command === 'underline') next.underline = !prev.underline;
        else if (command === 'foreColor') next.color = value || '#000000';
        else if (command.startsWith('justify')) {
          const alignMap: any = { justifyLeft: 'left', justifyCenter: 'center', justifyRight: 'right', justifyFull: 'justify' };
          next.align = alignMap[command];
        }
        return next;
      });
    }
  }, [isEditable]);

  if (!isClient) {
    return (
        <div className="flex min-h-screen w-full flex-col bg-slate-100">
            <main className="p-8">
                <Skeleton className="h-64 w-full rounded-xl" />
            </main>
        </div>
    );
  }

  return (
    <PermissionGate perms={['view:documents', 'manage:documents', 'view:documents-subpages']}>
    <div className="flex min-h-screen w-full flex-col bg-slate-100 font-kalpurush">
      <main className="flex-1 p-4 md:p-8 no-print">
        <div className="max-w-[1400px] mx-auto space-y-6">
            <div className="flex items-center gap-4">
                <Link href="/documents">
                    <Button variant="outline" size="icon" className="border-2 border-b-4 shadow-xl text-primary"><ArrowLeft className="h-4 w-4" /></Button>
                </Link>
                <div>
                    <h1 className="text-2xl font-black text-primary">প্রশংসাপত্র (Appreciation) জেনারেটর</h1>
                    <p className="text-sm text-muted-foreground">লাইভ প্রিভিউ দেখে প্রফেশনাল প্রশংসাপত্র তৈরি করুন</p>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
                <div className="space-y-6">
                    <Card className="shadow-lg border-2">
                        <CardHeader className="bg-blue-50 border-b">
                            <CardTitle className="text-lg flex items-center gap-2">
                                <Award className="h-5 w-5 text-blue-700" /> প্রশংসাপত্রের বিবরণ
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="p-6 space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label className="font-bold">শ্রেণি</Label>
                                    <Select value={className} onValueChange={setClassName}>
                                        <SelectTrigger className="bg-white"><SelectValue placeholder="শ্রেণি" /></SelectTrigger>
                                        <SelectContent>
                                            {Object.entries(classNamesMap).map(([v, l]) => <SelectItem key={v} value={v}>{l} শ্রেণি</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <Label className="font-bold">শিক্ষার্থী নির্বাচন</Label>
                                    <Select 
                                        value={selectedStudent?.id || ''} 
                                        onValueChange={(val) => setSelectedStudent(students.find(s => s.id === val) || null)}
                                        disabled={students.length === 0}
                                    >
                                        <SelectTrigger className="bg-white">
                                            <SelectValue placeholder={isLoadingStudents ? "লোড হচ্ছে..." : (students.length === 0 ? "শিক্ষার্থী নেই" : "শিক্ষার্থী সিলেক্ট করুন")} />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {students.map(s => <SelectItem key={s.id} value={s.id}>রোল {s.roll} - {s.studentNameBn}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            <div className="space-y-4 border-t pt-4">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label className="font-bold">স্মারক নম্বর</Label>
                                        <Input value={formData.smarak} onChange={(e) => handleFieldChange('smarak', e.target.value)} />
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="font-bold">ইস্যুর তারিখ</Label>
                                        <Input value={formData.issueDate} onChange={(e) => handleFieldChange('issueDate', e.target.value)} />
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="font-bold">পাসের বছর</Label>
                                        <Input value={formData.passingYear} onChange={(e) => handleFieldChange('passingYear', e.target.value)} />
                                    </div>
                                    <div className="space-y-2 relative">
                                        <Label className="font-bold">GPA / ফলাফল</Label>
                                        <Input value={formData.gpa} onChange={(e) => handleFieldChange('gpa', e.target.value)} />
                                        {isFetchingResults && <Loader2 className="h-4 w-4 animate-spin absolute right-2 bottom-3 text-primary" />}
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="font-bold">মেধাক্রম (ঐচ্ছিক)</Label>
                                        <Input value={formData.meritPosition} onChange={(e) => handleFieldChange('meritPosition', e.target.value)} placeholder="উদা: ১" />
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <Label className="font-bold">আচরণ ও চরিত্র</Label>
                                    <Input value={formData.conduct} onChange={(e) => handleFieldChange('conduct', e.target.value)} />
                                </div>
                                <div className="space-y-2">
                                    <Label className="font-bold">অতিরিক্ত তথ্য (ঐচ্ছিক)</Label>
                                    <textarea 
                                        className="w-full min-h-[80px] p-3 text-sm border rounded-md focus:ring-2 focus:ring-primary/20 outline-none"
                                        value={formData.extraContent}
                                        onChange={(e) => handleFieldChange('extraContent', e.target.value)}
                                    />
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Live Customization Card - Word like tools */}
                    <Card className="shadow-lg border-2 border-emerald-100">
                        <CardHeader className="bg-emerald-50 border-b">
                            <CardTitle className="text-lg flex items-center gap-2">
                                <Settings2 className="h-5 w-5 text-emerald-700" /> টেক্সট ফরম্যাটিং (Word-like Tools)
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="p-6 space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="space-y-4">
                                    <div className="space-y-2">
                                        <Label className="font-bold text-xs flex items-center gap-2">জলছাপ ব্রাইটনেস</Label>
                                        <Slider value={[customSettings.watermarkOpacity * 100]} min={0} max={20} step={1} onValueChange={([v]) => setCustomSettings(prev => ({ ...prev, watermarkOpacity: v / 100 }))} />
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="font-bold text-xs">টেক্সট অ্যালাইনমেন্ট</Label>
                                        <div className="flex gap-1">
                                          <Button variant={customSettings.align === 'left' ? 'default' : 'outline'} size="icon" className="h-8 w-8" onClick={() => handleFormatting('justifyLeft')}><AlignLeft className="h-4 w-4" /></Button>
                                          <Button variant={customSettings.align === 'center' ? 'default' : 'outline'} size="icon" className="h-8 w-8" onClick={() => handleFormatting('justifyCenter')}><AlignCenter className="h-4 w-4" /></Button>
                                          <Button variant={customSettings.align === 'right' ? 'default' : 'outline'} size="icon" className="h-8 w-8" onClick={() => handleFormatting('justifyRight')}><AlignRight className="h-4 w-4" /></Button>
                                          <Button variant={customSettings.align === 'justify' ? 'default' : 'outline'} size="icon" className="h-8 w-8" onClick={() => handleFormatting('justifyFull')}><AlignJustify className="h-4 w-4" /></Button>
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="font-bold text-xs">টেক্সট স্টাইল</Label>
                                        <div className="flex gap-2">
                                            <Button variant={customSettings.bold ? 'default' : 'outline'} size="icon" className="h-8 w-8" onClick={() => handleFormatting('bold')}><Bold className="h-4 w-4" /></Button>
                                            <Button variant={customSettings.italic ? 'default' : 'outline'} size="icon" className="h-8 w-8" onClick={() => handleFormatting('italic')}><Italic className="h-4 w-4" /></Button>
                                            <Button variant={customSettings.underline ? 'default' : 'outline'} size="icon" className="h-8 w-8" onClick={() => handleFormatting('underline')}><Underline className="h-4 w-4" /></Button>
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-4">
                                    <div className="space-y-4">
                                        <div className="flex justify-between items-center">
                                            <Label className="font-bold text-xs flex items-center gap-2"><Type className="h-4 w-4" /> ফন্ট সাইজ</Label>
                                            <Badge variant="outline" className="font-black h-5">{toBengaliNumber(customSettings.fontSize)}px</Badge>
                                        </div>
                                        <Slider value={[customSettings.fontSize]} min={12} max={36} step={1} onValueChange={([v]) => setCustomSettings(prev => ({ ...prev, fontSize: v }))} />
                                    </div>
                                    <div className="space-y-4">
                                        <div className="flex justify-between items-center">
                                            <Label className="font-bold text-xs flex items-center gap-2"><Rows3 className="h-4 w-4" /> লাইন স্পেসিং</Label>
                                            <Badge variant="outline" className="font-black h-5">{toBengaliNumber(customSettings.lineHeight)}</Badge>
                                        </div>
                                        <Slider value={[customSettings.lineHeight * 10]} min={10} max={40} step={1} onValueChange={([v]) => setCustomSettings(prev => ({ ...prev, lineHeight: v / 10 }))} />
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="font-bold text-xs">রং (Color)</Label>
                                        <input type="color" value={customSettings.color} onChange={(e) => handleFormatting('foreColor', e.target.value)} className="w-full h-8 rounded cursor-pointer" />
                                    </div>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    <Button onClick={() => window.print()} size="lg" className="w-full font-black h-14 text-xl shadow-xl bg-blue-700 hover:bg-blue-800" disabled={!selectedStudent}>
                        <Printer className="mr-2 h-6 w-6" /> প্রশংসাপত্র প্রিন্ট করুন
                    </Button>
                </div>

                <div className="sticky top-24">
                    <div className="flex justify-between items-center mb-2 px-1">
                        <h3 className="text-sm font-bold text-muted-foreground flex items-center gap-2">
                            <Info className="h-4 w-4" /> লাইভ প্রিভিউ (A4 সাইজ)
                        </h3>
                        {selectedStudent && (
                            <Button 
                                variant="outline" 
                                size="sm" 
                                className={cn("h-8 font-black gap-2", isEditable ? "bg-amber-100 border-amber-500 text-amber-700" : "bg-white border-2 border-b-4 shadow-xl")}
                                onClick={() => setIsEditable(!isEditable)}
                            >
                                <FilePen className="h-4 w-4" /> {isEditable ? 'এডিট মোড বন্ধ' : 'ম্যানুয়ালি এডিট'}
                            </Button>
                        )}
                    </div>
                    <div className="bg-white border-4 border-black/10 rounded-xl overflow-hidden shadow-2xl origin-top-left scale-[0.45] sm:scale-[0.52] lg:scale-[0.55] xl:scale-[0.7] min-w-[210mm] min-h-[297mm]">
                        {selectedStudent ? (
                            <AppreciationTemplate 
                                student={selectedStudent} 
                                schoolInfo={schoolInfo} 
                                formData={formData}
                                settings={customSettings}
                                isEditable={isEditable}
                                content={editableBody}
                                onContentChange={setEditableBody}
                            />
                        ) : (
                            <div className="w-[210mm] h-[297mm] flex flex-col items-center justify-center bg-white text-muted-foreground gap-4">
                                <Award className="h-16 w-16 opacity-10" />
                                <p className="font-bold">শিক্ষার্থী সিলেক্ট করলে এখানে প্রিভিউ দেখা যাবে</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
      </main>

      <div className="hidden print:block printable-area">
        {selectedStudent && (
            <AppreciationTemplate 
                student={selectedStudent} 
                schoolInfo={schoolInfo} 
                formData={formData} 
                settings={customSettings}
                content={editableBody}
            />
        )}
      </div>
    </div>
    </PermissionGate>
  );
}

function AppreciationTemplate({ student, schoolInfo, formData, settings, isEditable = false, content, onContentChange }: any) {
    return (
        <div className={cn(
            "appreciation-container bg-white mx-auto relative text-black flex flex-col p-12 box-border border-blue-900 font-kalpurush overflow-hidden",
            settings?.borderWidth || 'border-[10px]',
            settings?.borderStyle || 'border-double'
        )}>
            <style jsx global>{`
                @media print {
                    @page { size: A4; margin: 0.5in !important; }
                    html, body { margin: 0 !important; padding: 0 !important; }
                    .printable-area { padding: 0 !important; margin: 0 !important; border: none !important; width: 100% !important; height: auto !important; }
                    .appreciation-container { width: 100% !important; min-height: 275mm !important; height: auto !important; padding: 10mm !important; border-width: 4px !important; margin: 0 !important; }
                }
                @media screen {
                    .appreciation-container { width: 210mm; min-height: 297mm; }
                }
            `}</style>

            <div className="absolute top-4 left-4 w-20 h-20 border-t-4 border-l-4 border-blue-900 rounded-tl-xl opacity-20"></div>
            <div className="absolute top-4 right-4 w-20 h-20 border-t-4 border-r-4 border-blue-900 rounded-tr-xl opacity-20"></div>
            <div className="absolute bottom-4 left-4 w-20 h-20 border-b-4 border-l-4 border-blue-900 rounded-bl-xl opacity-20"></div>
            <div className="absolute bottom-4 right-4 w-20 h-20 border-b-4 border-r-4 border-blue-900 rounded-br-xl opacity-20"></div>

            <div className="text-center border-b-4 border-blue-900 pb-4 mb-6 relative z-10 flex justify-between items-center px-4">
                <div className="w-24 h-24 relative">
                    {schoolInfo.logoUrl && <Image src={schoolInfo.logoUrl} alt="Logo" fill className="object-contain" />}
                </div>
                <div className="flex-grow text-center">
                    <h1 className="text-4xl font-black text-blue-950 mb-1 leading-tight">{schoolInfo.name}</h1>
                    <p className="text-lg font-bold text-gray-700">{schoolInfo.address}</p>
                    <p className="text-sm font-bold text-gray-600 mt-1">
                        EIIN: {toBengaliNumber(schoolInfo.eiin)} | স্থাপিত: ২০১৯ ইং
                    </p>
                </div>
                <div className="w-24 h-24 border-2 border-black p-0.5 rounded overflow-hidden shadow-sm">
                    {student.photoUrl ? (
                        <Image src={student.photoUrl} alt="Student" width={96} height={96} className="object-cover w-full h-full" />
                    ) : (
                        <div className="w-full h-full flex items-center justify-center text-[10px] text-gray-400">ছবি নেই</div>
                    )}
                </div>
            </div>

            <div className="flex justify-between font-bold text-sm mb-8 relative z-10 px-4">
                <span>স্মারক নং: {formData.smarak}</span>
                <span>তারিখ: {toBengaliNumber(formData.issueDate)} ইং</span>
            </div>

            {schoolInfo.logoUrl && (
                <div 
                    className="absolute inset-0 flex items-center justify-center z-0 pointer-events-none"
                    style={{ opacity: settings?.watermarkOpacity || 0.05 }}
                >
                    <Image src={schoolInfo.logoUrl} alt="Watermark" width={600} height={600} />
                </div>
            )}

            <div className="relative z-10 text-center mb-10">
                <h2 className="inline-block text-4xl font-black border-b-4 border-blue-900 pb-2 px-16 uppercase tracking-widest text-blue-950">প্রশংসাপত্র</h2>
            </div>

            {/* Main Body */}
            <div 
                className={cn(
                    "relative z-10 text-justify font-semibold px-6 text-slate-900 outline-none pb-4",
                    isEditable && "bg-amber-50/50 p-2 rounded-xl ring-2 ring-amber-200"
                )}
                style={{ 
                  fontSize: `${settings?.fontSize || 20}px`,
                  lineHeight: settings?.lineHeight || 2.1,
                  fontWeight: settings?.bold ? 'bold' : 'inherit',
                  fontStyle: settings?.italic ? 'italic' : 'inherit',
                  textDecoration: settings?.underline ? 'underline' : 'inherit',
                  color: settings?.color || '#000000',
                  textAlign: settings?.align as any || 'justify'
                }}
                contentEditable={isEditable}
                suppressContentEditableWarning={true}
                onBlur={(e) => isEditable && onContentChange?.(e.currentTarget.innerHTML)}
                dangerouslySetInnerHTML={{ __html: content }}
            />

            {/* Footer */}
            <footer className="relative z-10 px-16 bg-white pb-6 pt-12 print:pt-6 mt-auto">
                <div className="flex justify-between items-end">
                    <div className="text-center">
                        <div className="w-56 border-t-2 border-black pt-1.5 font-black text-lg text-gray-800">শ্রেণি শিক্ষকের স্বাক্ষর</div>
                    </div>
                    <div className="text-center">
                        <div className="w-64 border-t-2 border-black pt-1.5 font-black text-lg text-gray-800">
                            প্রধান শিক্ষকের স্বাক্ষর ও সিল
                        </div>
                    </div>
                </div>
            </footer>
        </div>
    );
}
