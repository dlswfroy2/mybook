'use client';

import { PermissionGate } from '@/components/PermissionNotice';
import { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';

import { useSchoolInfo } from '@/context/SchoolInfoContext';
import { useFirestore } from '@/firebase';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Badge } from '@/components/ui/badge';
import { Printer, ArrowLeft, Settings2, Type, Info, FileText, Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight, AlignJustify, Rows3 } from 'lucide-react';
import { format } from 'date-fns';
import { bn } from 'date-fns/locale';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { Separator } from '@/components/ui/separator';

const toBengaliNumber = (str: string | number | undefined | null) => {
    if (!str && str !== 0) return '';
    const bengaliDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
    return String(str).replace(/[0-9]/g, (w) => bengaliDigits[parseInt(w, 10)]);
};

export default function CustomPadPage() {
    const db = useFirestore();
    const { schoolInfo, isLoading: isSchoolInfoLoading } = useSchoolInfo();

    const [isClient, setIsClient] = useState(false);
    
    // Customization Settings
    const [customSettings, setCustomSettings] = useState({
        watermarkOpacity: 0.05,
        borderStyle: 'border-b-2',
        fontSize: 20,
        lineHeight: 1.5,
        headerPadding: 'pb-4'
    });

    // Content States
    const [smarak, setSmarak] = useState('স্মারক নং: ......................');
    const [issueDate, setIssueDate] = useState(`তারিখ: ${toBengaliNumber(format(new Date(), "d MMMM, yyyy", { locale: bn }))} ইং`);
    const [body, setBody] = useState('<p>আপনার ডকুমেন্টের বিষয়বস্তু এখানে লিখুন...</p>');
    const [signName, setSignName] = useState('');
    const [signDesignation, setSignDesignation] = useState('প্রধান শিক্ষক');

    useEffect(() => {
        setIsClient(true);
    }, []);

    const handleFormatting = useCallback((command: string, value: string | null = null) => {
        document.execCommand(command, false, value || '');
    }, []);

    if (!isClient || isSchoolInfoLoading) {
        return <div className="flex items-center justify-center min-h-screen bg-gray-100 font-kalpurush text-primary font-black animate-pulse">লোড হচ্ছে...</div>;
    }

    return (
        <div className="flex min-h-screen w-full flex-col bg-[#F6F7F9] font-kalpurush">
            <main className="flex-1 p-4 md:p-8 no-print pb-40">
                <div className="max-w-[1400px] mx-auto space-y-6">
                    <div className="flex items-center gap-4">
                        <Link href="/documents">
                            <Button variant="outline" size="icon" className="border-2 border-b-4 shadow-xl text-primary"><ArrowLeft className="h-4 w-4" /></Button>
                        </Link>
                        <div>
                            <h1 className="text-2xl font-black text-primary">প্রতিষ্ঠানের প্যাড (Letterhead)</h1>
                            <p className="text-sm text-muted-foreground">ডকুমেন্ট লিখে সরাসরি প্রিন্ট করুন</p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
                        {/* Sidebar Customization - Left */}
                        <div className="space-y-6">
                            <Card className="shadow-lg border-2 border-primary/10">
                                <CardHeader className="bg-primary/5 border-b">
                                    <CardTitle className="text-lg flex items-center gap-2">
                                        <Settings2 className="h-5 w-5 text-primary" /> টেমপ্লেট ও টেক্সট টুলস
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="p-6 space-y-6">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                        <div className="space-y-4">
                                            <div className="space-y-2">
                                                <Label className="font-bold text-xs">জলছাপ ব্রাইটনেস</Label>
                                                <select 
                                                    className="w-full h-9 rounded-md border-2 border-slate-200 px-3 text-xs font-bold focus:border-primary outline-none"
                                                    value={customSettings.watermarkOpacity.toString()} 
                                                    onChange={(e) => setCustomSettings(prev => ({ ...prev, watermarkOpacity: parseFloat(e.target.value) }))}
                                                >
                                                    <option value="0.05">৫% (হালকা)</option>
                                                    <option value="0.1">১০% (স্পষ্ট)</option>
                                                    <option value="0.15">১৫% (গাঢ়)</option>
                                                    <option value="0">জলছাপ বন্ধ</option>
                                                </select>
                                            </div>
                                            <div className="space-y-2">
                                                <Label className="font-bold text-xs">টেক্সট অ্যালাইনমেন্ট</Label>
                                                <div className="flex gap-1">
                                                  <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => handleFormatting('justifyLeft')}><AlignLeft className="h-4 w-4" /></Button>
                                                  <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => handleFormatting('justifyCenter')}><AlignCenter className="h-4 w-4" /></Button>
                                                  <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => handleFormatting('justifyRight')}><AlignRight className="h-4 w-4" /></Button>
                                                  <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => handleFormatting('justifyFull')}><AlignJustify className="h-4 w-4" /></Button>
                                                </div>
                                            </div>
                                            <div className="space-y-2">
                                                <Label className="font-bold text-xs">টেক্সট স্টাইল</Label>
                                                <div className="flex gap-2">
                                                    <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => handleFormatting('bold')}><Bold className="h-4 w-4" /></Button>
                                                    <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => handleFormatting('italic')}><Italic className="h-4 w-4" /></Button>
                                                    <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => handleFormatting('underline')}><Underline className="h-4 w-4" /></Button>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="space-y-4">
                                            <div className="space-y-4">
                                                <div className="flex justify-between items-center">
                                                    <Label className="font-bold text-xs flex items-center gap-2"><Type className="h-4 w-4" /> ফন্ট সাইজ</Label>
                                                    <Badge variant="outline" className="font-black h-5">{toBengaliNumber(customSettings.fontSize)}px</Badge>
                                                </div>
                                                <Slider value={[customSettings.fontSize]} min={12} max={32} step={1} onValueChange={([v]) => setCustomSettings(prev => ({ ...prev, fontSize: v }))} />
                                            </div>
                                            <div className="space-y-4">
                                                <div className="flex justify-between items-center">
                                                    <Label className="font-bold text-xs flex items-center gap-2"><Rows3 className="h-4 w-4" /> লাইন স্পেসিং</Label>
                                                    <Badge variant="outline" className="font-black h-5">{toBengaliNumber(customSettings.lineHeight)}</Badge>
                                                </div>
                                                <Slider value={[customSettings.lineHeight * 10]} min={10} max={30} step={1} onValueChange={([v]) => setCustomSettings(prev => ({ ...prev, lineHeight: v / 10 }))} />
                                            </div>
                                            <div className="space-y-2">
                                                <Label className="font-bold text-xs">রং (Color)</Label>
                                                <input type="color" className="w-full h-8 rounded cursor-pointer" onChange={(e) => handleFormatting('foreColor', e.target.value)} />
                                            </div>
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>

                            <Button onClick={() => window.print()} size="lg" className="w-full font-black h-14 text-xl shadow-xl">
                                <Printer className="mr-2 h-6 w-6" /> প্যাড প্রিন্ট করুন
                            </Button>
                        </div>

                        {/* Preview Column - Right */}
                        <div className="sticky top-24">
                            <h3 className="text-sm font-bold text-muted-foreground mb-2 flex items-center gap-2 px-1">
                                <FileText className="h-4 w-4" /> লাইভ প্রিভিউ ও এডিটর
                            </h3>
                            <div className="bg-white border-4 border-black/10 rounded-xl overflow-hidden shadow-2xl origin-top-left scale-[0.45] sm:scale-[0.52] lg:scale-[0.55] xl:scale-[0.7] min-w-[210mm] min-h-[297mm]">
                                <LetterheadTemplate 
                                    schoolInfo={schoolInfo} 
                                    settings={customSettings}
                                    smarak={smarak} setSmarak={setSmarak}
                                    issueDate={issueDate} setIssueDate={setIssueDate}
                                    body={body} setBody={setBody}
                                    signName={signName} setSignName={setSignName}
                                    signDesignation={signDesignation} setSignDesignation={setSignDesignation}
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </main>

            {/* Hidden Printable Area */}
            <div className="hidden print:block printable-area">
                <LetterheadTemplate 
                    schoolInfo={schoolInfo} 
                    settings={customSettings}
                    smarak={smarak} issueDate={issueDate} body={body} signName={signName} signDesignation={signDesignation}
                />
            </div>
        </div>
    );
}

function LetterheadTemplate({ schoolInfo, settings, smarak, setSmarak, issueDate, setIssueDate, body, setBody, signName, setSignName, signDesignation, setSignDesignation }: any) {
    return (
      <PermissionGate perms={['view:documents', 'manage:documents', 'view:documents-subpages']}>
        <div className="letterhead-container bg-white mx-auto relative text-black flex flex-col p-12 box-border font-kalpurush overflow-hidden">
            <style jsx global>{`
                @media print {
                    @page { size: A4 portrait; margin: 0.5in !important; }
                    html, body { margin: 0 !important; padding: 0 !important; }
                    .printable-area { padding: 0 !important; margin: 0 !important; border: none !important; width: 100% !important; height: auto !important; }
                    .letterhead-container { width: 100% !important; min-height: 275mm !important; height: auto !important; padding: 10mm !important; margin: 0 !important; }
                }
                @media screen {
                    .letterhead-container { width: 210mm; min-height: 297mm; }
                }
                .no-print-outline:focus { outline: none !important; background-color: rgba(59, 130, 246, 0.05); }
            `}</style>

            <div className={cn(
                "w-full mb-6 relative px-4 flex items-center justify-center min-h-[160px] border-slate-300",
                settings.borderStyle,
                settings.headerPadding
            )}
            style={{
                backgroundImage: `
                    linear-gradient(to right, rgba(45, 87, 44, 0.15) 1px, transparent 1px),
                    linear-gradient(to bottom, rgba(45, 87, 44, 0.15) 1px, transparent 1px)
                `,
                backgroundSize: '12px 12px',
                WebkitPrintColorAdjust: 'exact',
                printColorAdjust: 'exact'
            }}>
                <div className="absolute left-6 w-24 h-24 shrink-0">
                    {schoolInfo.logoUrl && <Image src={schoolInfo.logoUrl} alt="Logo" width={96} height={96} className="object-contain rounded-full bg-white p-1 shadow-sm" />}
                </div>
                <div className="text-center px-4 max-w-[85%]">
                    <p className="text-xl font-bold text-[#2d572c] mb-0.5">প্রধান শিক্ষকের কার্যালয়</p>
                    <h1 className="text-[38px] font-black text-[#2d572c] mb-1 leading-none whitespace-nowrap">
                        {schoolInfo.name}
                    </h1>
                    {schoolInfo.address && (
                        <p className="text-[12px] font-bold text-[#2d572c] tracking-tight">
                            {schoolInfo.address}
                        </p>
                    )}
                </div>
            </div>

            <div className="flex justify-between font-bold text-base mb-8 px-4">
                <span 
                    contentEditable={!!setSmarak} 
                    suppressContentEditableWarning={true} 
                    className="no-print-outline px-1"
                    onBlur={(e) => setSmarak?.(e.currentTarget.innerText)}
                >{smarak}</span>
                <span 
                    contentEditable={!!setIssueDate} 
                    suppressContentEditableWarning={true} 
                    className="no-print-outline px-1"
                    onBlur={(e) => setIssueDate?.(e.currentTarget.innerText)}
                >{issueDate}</span>
            </div>

            {schoolInfo.logoUrl && settings.watermarkOpacity > 0 && (
                <div 
                    className="absolute inset-0 flex items-center justify-center z-0 pointer-events-none"
                    style={{ opacity: settings.watermarkOpacity }}
                >
                    <Image src={schoolInfo.logoUrl} alt="Watermark" width={450} height={450} />
                </div>
            )}

            <main 
                className="relative z-10 flex-grow text-justify px-6 text-slate-900 no-print-outline outline-none"
                style={{ fontSize: `${settings.fontSize}px`, lineHeight: settings.lineHeight }}
                contentEditable={!!setBody}
                suppressContentEditableWarning={true}
                onBlur={(e) => setBody?.(e.currentTarget.innerHTML)}
                dangerouslySetInnerHTML={{ __html: body }}
            />

            <footer className="relative z-10 px-6 pb-10 flex justify-end mt-20">
                <div className="text-center min-w-[250px]">
                    <div className="border-t-2 border-black pt-2">
                        <div 
                            contentEditable={!!setSignName} 
                            suppressContentEditableWarning={true} 
                            className="no-print-outline font-black text-xl mb-0.5 min-h-[1.5em] empty:before:content-['[নাম_লিখুন]'] empty:before:text-gray-300"
                            onBlur={(e) => setSignName?.(e.currentTarget.innerText)}
                        >{signName}</div>
                        <div 
                            contentEditable={!!setSignDesignation} 
                            suppressContentEditableWarning={true} 
                            className="no-print-outline font-bold text-lg text-gray-700 min-h-[1.2em] empty:before:content-['[পদবি_লিখুন]'] empty:before:text-gray-300"
                            onBlur={(e) => setSignDesignation?.(e.currentTarget.innerText)}
                        >{signDesignation}</div>
                        <p className="font-bold text-gray-600 text-sm">{schoolInfo.name}</p>
                    </div>
                </div>
            </footer>
        </div>
      </PermissionGate>
    );
}
