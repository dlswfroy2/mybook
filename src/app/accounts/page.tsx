'use client';

import Image from 'next/image';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from '@/components/ui/table';
import { Student, studentFromDoc } from '@/lib/student-data';
import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useAcademicYear } from '@/context/AcademicYearContext';
import { useFirestore } from '@/firebase';
import { collection, onSnapshot, query, where, orderBy, FirestoreError, doc, writeBatch, serverTimestamp, getDocs } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Trash2, Smartphone, Search, AlertCircle, TrendingUp, Banknote, CreditCard, Wallet, PieChart as PieChartIcon, LayoutDashboard, Loader2, PlusCircle, MinusCircle, Landmark, Coins, FileText, Hash, ChevronRight, ChevronLeft, BookOpen, LayoutGrid, ListChecks, Printer, Phone, MessageCircle, MessageSquareDashed, Calendar, FileSpreadsheet, FileBarChart, FilePen, BarChart3, Receipt, Settings2, ShieldCheck, UserCheck, Save, Sparkles, Gift, Clock, Table as TableIcon, GraduationCap } from 'lucide-react';
import { PhoneBookTab } from '@/components/accounts/PhoneBookTab';
import { 
  PrepBatchDashboardTab, 
  PrepBatchFeeSetupTab, 
  PrepBatchCollectionTab, 
  PrepBatchDefaultersTab, 
  PrepBatchReportTab, 
  type PrepBatchCollectionRecord 
} from '@/components/accounts/PrepBatchComponents';
import { format, isToday, isSameMonth, startOfMonth, endOfMonth, isBefore } from 'date-fns';
import { bn } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Transaction, NewTransactionData, addTransaction, getTransactions, deleteTransaction, TransactionType, PaymentMethod, transactionFromDoc } from '@/lib/transactions-data';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { StudentFeeDialog } from '@/components/StudentFeeDialog';
import { DatePicker } from '@/components/ui/date-picker';
import { useAuth } from '@/hooks/useAuth';
import { FeeCollection, feeCollectionFromDoc } from '@/lib/fees-data';
import { Badge } from '@/components/ui/badge';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, PieChart, Pie, Legend } from 'recharts';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { MoneyReceipt } from '@/components/MoneyReceipt';
import { useSchoolInfo } from '@/context/SchoolInfoContext';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Separator } from '@/components/ui/separator';

const BENGALI_MONTHS = [
    'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 
    'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'
];

const ENGLISH_MONTHS = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

const classNamesMap: { [key: string]: string } = { '6': 'ষষ্ঠ শ্রেণি', '7': 'সপ্তম শ্রেণি', '8': 'অষ্টম শ্রেণি', '9': 'নবম শ্রেণি', '10': 'দশম শ্রেণি' };

// --- Reusable Top Table Scrollbar Controller ---
function TopTableScrollbar({
    targetRef,
    minScrollWidth = 1100
}: {
    targetRef: React.RefObject<HTMLDivElement | null>;
    minScrollWidth?: number;
}) {
    const topScrollRef = useRef<HTMLDivElement>(null);
    const [scrollWidth, setScrollWidth] = useState(minScrollWidth);
    
    // Active driver of the scroll ('top' | 'table') to eliminate ping-pong jitter
    const activeScroller = useRef<'top' | 'table' | null>(null);
    const scrollEndTimer = useRef<NodeJS.Timeout | null>(null);

    // Update width only when size truly changes, and NEVER while actively scrolling
    const updateWidth = useCallback(() => {
        if (activeScroller.current) return;
        const table = targetRef.current;
        if (table) {
            const sw = table.scrollWidth;
            if (sw > 0) {
                setScrollWidth(prev => {
                    if (Math.abs(prev - sw) > 5) {
                        return Math.max(sw, minScrollWidth);
                    }
                    return prev;
                });
            }
        }
    }, [targetRef, minScrollWidth]);

    // Bidirectional scroll sync with echo suppression
    const handleScrollSync = useCallback((source: 'top' | 'table') => {
        if (activeScroller.current && activeScroller.current !== source) return;
        activeScroller.current = source;

        if (scrollEndTimer.current) clearTimeout(scrollEndTimer.current);
        scrollEndTimer.current = setTimeout(() => {
            activeScroller.current = null;
        }, 80);

        const top = topScrollRef.current;
        const table = targetRef.current;
        if (!top || !table) return;

        if (source === 'top') {
            if (Math.abs(table.scrollLeft - top.scrollLeft) >= 1) {
                table.scrollLeft = top.scrollLeft;
            }
        } else {
            if (Math.abs(top.scrollLeft - table.scrollLeft) >= 1) {
                top.scrollLeft = table.scrollLeft;
            }
        }
    }, [targetRef]);

    // Attach scroll listener to table container
    useEffect(() => {
        let cleanup: (() => void) | null = null;
        let attachedEl: HTMLElement | null = null;

        const attachListener = () => {
            const table = targetRef.current;
            if (table && table !== attachedEl) {
                if (cleanup) cleanup();
                attachedEl = table;
                const onTableScroll = () => handleScrollSync('table');
                table.addEventListener('scroll', onTableScroll, { passive: true });
                cleanup = () => {
                    table.removeEventListener('scroll', onTableScroll);
                    attachedEl = null;
                };
                updateWidth();
                return true;
            }
            return false;
        };

        attachListener();
        const pollInterval = setInterval(() => {
            if (!attachedEl && targetRef.current) {
                attachListener();
            }
        }, 500);

        return () => {
            clearInterval(pollInterval);
            if (cleanup) cleanup();
        };
    }, [targetRef, handleScrollSync, updateWidth]);

    // Resize observer
    useEffect(() => {
        updateWidth();
        const t1 = setTimeout(updateWidth, 100);
        const t2 = setTimeout(updateWidth, 500);

        let ro: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined') {
            ro = new ResizeObserver(() => updateWidth());
            if (targetRef.current) {
                ro.observe(targetRef.current);
                const tbl = targetRef.current.querySelector('table');
                if (tbl) ro.observe(tbl);
            }
        }

        window.addEventListener('resize', updateWidth);

        return () => {
            clearTimeout(t1);
            clearTimeout(t2);
            if (ro) ro.disconnect();
            window.removeEventListener('resize', updateWidth);
        };
    }, [targetRef, updateWidth]);

    // Quick scroll by offset on button click
    const handleScrollBy = (amount: number) => {
        const table = targetRef.current;
        if (table) {
            table.scrollBy({ left: amount, behavior: 'smooth' });
        }
        const top = topScrollRef.current;
        if (top) {
            top.scrollBy({ left: amount, behavior: 'smooth' });
        }
    };

    return (
        <div className="bg-slate-100/90 border-2 border-slate-300 rounded-xl p-2 mb-2 no-print shadow-sm flex items-center gap-2">
            <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleScrollBy(-350)}
                className="h-8 px-3 bg-white hover:bg-slate-50 text-slate-800 font-black text-xs flex items-center gap-1 shrink-0 border-slate-300 shadow-sm select-none"
                title="টেবিল বামে সরান"
            >
                <ChevronLeft className="w-4 h-4 text-blue-600" /> বামে
            </Button>

            <div
                ref={topScrollRef}
                onScroll={() => handleScrollSync('top')}
                className="flex-1 overflow-x-scroll permanent-scroll top-scrollbar-track rounded-lg border border-slate-300 bg-white cursor-pointer"
                style={{ height: '24px' }}
                title="স্ক্রোলবারটি ডানে-বামে টেনে পুরো টেবিল সরান"
            >
                <div style={{ width: `${scrollWidth}px`, height: '2px' }} />
            </div>

            <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleScrollBy(350)}
                className="h-8 px-3 bg-white hover:bg-slate-50 text-slate-800 font-black text-xs flex items-center gap-1 shrink-0 border-slate-300 shadow-sm select-none"
                title="টেবিল ডানে সরান"
            >
                ডানে <ChevronRight className="w-4 h-4 text-blue-600" />
            </Button>
        </div>
    );
}

// --- Sub Components ---

function AccountsDashboardTab({ transactions, isLoading, onActionClick }: { transactions: Transaction[], isLoading: boolean, onActionClick: (type: 'income' | 'expense') => void }) {
    const stats = useMemo(() => {
        const now = new Date();
        let todayIncome = 0;
        let monthlyIncome = 0;
        let monthlyExpense = 0;
        let cashBalance = 0;
        let bankBalance = 0;

        transactions.forEach(t => {
            const amount = Number(t.amount) || 0;
            const tDate = new Date(t.date);
            const method = t.method || 'cash';
            
            if (t.accountHead === 'ব্যাংকে জমা (Cash to Bank)') {
                cashBalance -= amount;
                bankBalance += amount;
                return;
            }
            if (t.accountHead === 'ব্যাংক থেকে উত্তোলন (Bank to Cash)') {
                cashBalance += amount;
                bankBalance -= amount;
                return;
            }

            if (t.type === 'income') {
                if (method === 'cash') cashBalance += amount;
                else bankBalance += amount;

                if (isToday(tDate)) todayIncome += amount;
                if (isSameMonth(tDate, now)) monthlyIncome += amount;
            } else {
                if (method === 'cash') cashBalance -= amount;
                else bankBalance -= amount;

                if (isSameMonth(tDate, now)) monthlyExpense += amount;
            }
        });

        return { todayIncome, monthlyIncome, monthlyExpense, cashBalance, bankBalance };
    }, [transactions]);

    const chartData = useMemo(() => {
        return [
            { name: 'আয়', value: stats.monthlyIncome, color: '#10b981' },
            { name: 'ব্যয়', value: stats.monthlyExpense, color: '#ef4444' }
        ];
    }, [stats]);

    const last7DaysData = useMemo(() => {
        const last7Days = Array.from({ length: 7 }, (_, i) => {
            const d = new Date();
            d.setHours(0, 0, 0, 0);
            d.setDate(d.getDate() - i);
            return d;
        }).reverse();

        return last7Days.map(date => {
            const dateStr = format(date, 'yyyy-MM-dd');
            let income = 0;
            let expense = 0;
            transactions.forEach(t => {
                if (format(new Date(t.date), 'yyyy-MM-dd') === dateStr) {
                    if (t.accountHead.includes('উত্তোলন') || t.accountHead.includes('জমা')) return;
                    if (t.type === 'income') income += t.amount;
                    else expense += t.amount;
                }
            });
            return {
                label: format(date, 'd MMM', { locale: bn }),
                income,
                expense
            };
        });
    }, [transactions]);

    if (isLoading) {
        return (
            <div className="p-12 text-center italic text-muted-foreground">
                <Loader2 className="h-10 w-10 animate-spin mx-auto mb-4 text-primary" /> 
                <span>ডেটা লোড হচ্ছে...</span>
            </div>
        );
    }

    return (
        <div className="space-y-8 animate-in fade-in duration-500">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
                <Card className="border-2 border-emerald-500/20 bg-emerald-50/30 shadow-md relative overflow-hidden group hover:scale-[1.02] transition-all">
                    <div className="absolute -right-4 -bottom-4 opacity-10 group-hover:scale-110 transition-transform duration-500">
                        <Banknote className="h-16 w-16 sm:h-24 sm:w-24 text-emerald-900" />
                    </div>
                    <CardHeader className="p-2.5 sm:p-6 pb-1 sm:pb-2 relative z-10">
                        <CardTitle className="text-[10px] sm:text-xs font-black uppercase text-emerald-700">আজকের মোট আদায়</CardTitle>
                    </CardHeader>
                    <CardContent className="p-2.5 sm:p-6 pt-0 sm:pt-0 relative z-10">
                        <div className="text-lg sm:text-3xl font-black text-emerald-950">{stats.todayIncome.toLocaleString('bn-BD')} ৳</div>
                        <p className="text-[9px] sm:text-[10px] font-bold text-emerald-600 mt-0.5 sm:mt-1 flex items-center gap-1">
                            <TrendingUp className="h-3 w-3" /> রিয়েল-টাইম
                        </p>
                    </CardContent>
                </Card>

                <Card className="border-2 border-primary/20 bg-primary/5 shadow-md relative overflow-hidden group hover:scale-[1.02] transition-all">
                    <div className="absolute -right-4 -bottom-4 opacity-10 group-hover:scale-110 transition-transform duration-500">
                        <Wallet className="h-16 w-16 sm:h-24 sm:w-24 text-primary" />
                    </div>
                    <CardHeader className="p-2.5 sm:p-6 pb-1 sm:pb-2 relative z-10">
                        <CardTitle className="text-[10px] sm:text-xs font-black uppercase text-primary">এই মাসের মোট আয়</CardTitle>
                    </CardHeader>
                    <CardContent className="p-2.5 sm:p-6 pt-0 sm:pt-0 relative z-10">
                        <div className="text-lg sm:text-3xl font-black text-slate-900">{stats.monthlyIncome.toLocaleString('bn-BD')} ৳</div>
                        <p className="text-[9px] sm:text-[10px] font-bold text-muted-foreground mt-0.5 sm:mt-1">{BENGALI_MONTHS[new Date().getMonth()]} মাস</p>
                    </CardContent>
                </Card>

                <Card className="border-2 border-amber-500/20 bg-amber-50/30 shadow-md relative overflow-hidden group hover:scale-[1.02] transition-all">
                    <div className="absolute -right-4 -bottom-4 opacity-10 group-hover:scale-110 transition-transform duration-500">
                        <Coins className="h-24 w-24 text-amber-900" />
                    </div>
                    <CardHeader className="pb-2 relative z-10">
                        <CardTitle className="text-xs font-black uppercase text-amber-700">হাতে নগদ (Cash)</CardTitle>
                    </CardHeader>
                    <CardContent className="relative z-10">
                        <div className="text-3xl font-black text-amber-950">{stats.cashBalance.toLocaleString('bn-BD')} ৳</div>
                        <p className="text-[10px] font-bold text-amber-600 mt-1">অফিস ব্যালেন্স</p>
                    </CardContent>
                </Card>

                <Card className="border-2 border-blue-500/20 bg-blue-50/30 shadow-md relative overflow-hidden group hover:scale-[1.02] transition-all">
                    <div className="absolute -right-4 -bottom-4 opacity-10 group-hover:scale-110 transition-transform duration-500">
                        <Landmark className="h-24 w-24 text-blue-900" />
                    </div>
                    <CardHeader className="pb-2 relative z-10">
                        <CardTitle className="text-xs font-black uppercase text-blue-700">ব্যাংক ব্যালেন্স</CardTitle>
                    </CardHeader>
                    <CardContent className="relative z-10">
                        <div className="text-3xl font-black text-blue-950">{stats.bankBalance.toLocaleString('bn-BD')} ৳</div>
                        <p className="text-[10px] font-bold text-blue-600 mt-1">ব্যাংক একাউন্ট</p>
                    </CardContent>
                </Card>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Button onClick={() => onActionClick('income')} className="h-16 text-lg font-black bg-emerald-600 hover:bg-emerald-700 shadow-xl border-b-4 border-emerald-800 active:border-b-0 transition-all">
                    <PlusCircle className="mr-2 h-6 w-6" /> আয় যোগ করুন
                </Button>
                <Button onClick={() => onActionClick('expense')} variant="destructive" className="h-16 text-lg font-black shadow-xl border-b-4 border-rose-800 active:border-b-0 transition-all">
                    <MinusCircle className="mr-2 h-6 w-6" /> ব্যয় যোগ করুন
                </Button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <Card className="lg:col-span-2 border-2 border-black/10 shadow-lg bg-white rounded-2xl overflow-hidden">
                    <CardHeader className="bg-primary/5 border-b border-black/5">
                        <CardTitle className="text-base font-black flex items-center gap-2">
                            <BarChart3 className="h-5 w-5 text-primary" /> গত ৭ দিনের আয়-ব্যয় চিত্র
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-6 h-[350px]">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={last7DaysData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11, fontWeight: 'bold', fill: '#64748b' }} />
                                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fontWeight: 'bold', fill: '#64748b' }} />
                                <Tooltip 
                                    cursor={{fill: '#f1f5f9'}}
                                    contentStyle={{ borderRadius: '16px', border: '3px solid black', fontWeight: 'bold', fontSize: '12px', boxShadow: '8px 8px 0px rgba(0,0,0,0.1)' }}
                                    formatter={(value: number) => [`${value.toLocaleString('bn-BD')} ৳`, '']}
                                />
                                <Legend verticalAlign="top" align="right" iconType="circle" />
                                <Bar dataKey="income" name="আয়" fill="#10b981" radius={[6, 6, 0, 0]} barSize={35} />
                                <Bar dataKey="expense" name="ব্যয়" fill="#ef4444" radius={[6, 6, 0, 0]} barSize={35} />
                            </BarChart>
                        </ResponsiveContainer>
                    </CardContent>
                </Card>

                <Card className="border-2 border-black/10 shadow-lg bg-white rounded-2xl overflow-hidden">
                    <CardHeader className="bg-primary/5 border-b border-black/5">
                        <CardTitle className="text-base font-black flex items-center gap-2">
                            <PieChartIcon className="h-5 w-5 text-primary" /> এই মাসের আয়-ব্যয় (Pie Chart)
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="h-[350px] pt-4">
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={chartData}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={70}
                                    outerRadius={95}
                                    paddingAngle={8}
                                    dataKey="value"
                                    strokeWidth={3}
                                    stroke="#fff"
                                >
                                    {chartData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={entry.color} />
                                    ))}
                                </Pie>
                                <Tooltip 
                                    contentStyle={{ borderRadius: '16px', border: '3px solid black', fontWeight: 'bold', fontSize: '12px', boxShadow: '8px 8px 0px rgba(0,0,0,0.1)' }}
                                    formatter={(value: number) => [`${value.toLocaleString('bn-BD')} ৳`, '']}
                                />
                                <Legend verticalAlign="bottom" align="center" iconType="circle" wrapperStyle={{ paddingTop: '20px' }} />
                            </PieChart>
                        </ResponsiveContainer>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}

function StudentFreeConfigDialog({ student, open, onOpenChange, onApply }: { student: Student | null, open: boolean, onOpenChange: (o: boolean) => void, onApply: (id: string, data: any) => void }) {
    const [waivers, setWaivers] = useState({
        tuition: 'none', // none, half, full
        exam: false,
        session: false,
        admission: false,
        other: false
    });

    useEffect(() => {
        if (student) {
            setWaivers({
                tuition: student.feeCategory === 'full-free' ? 'full' : (student.feeCategory === 'half-free' ? 'half' : 'none'),
                exam: false,
                session: false,
                admission: false,
                other: false
            });
        }
    }, [student]);

    if (!student) return null;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md font-kalpurush">
                <DialogHeader>
                    <DialogTitle className="text-xl font-black flex items-center gap-2 text-primary">
                        <Gift className="h-5 w-5" /> ফ্রি সেটিংস (Waiver Setup)
                    </DialogTitle>
                    <DialogDescription className="font-bold">
                        {student.studentNameBn} - রোল: {toBengaliNumber(student.roll)}
                    </DialogDescription>
                </DialogHeader>
                <div className="py-6 space-y-6">
                    <div className="space-y-3">
                        <Label className="font-black text-slate-700">মাসিক বেতন মওকুফ (Tuition Waiver)</Label>
                        <RadioGroup value={waivers.tuition} onValueChange={(v) => setWaivers({...waivers, tuition: v})} className="grid grid-cols-3 gap-2">
                            <div className="flex items-center space-x-2 border p-2 rounded-lg cursor-pointer hover:bg-slate-50">
                                <RadioGroupItem value="none" id="t-none" /><Label htmlFor="t-none" className="cursor-pointer font-bold">নেই</Label>
                            </div>
                            <div className="flex items-center space-x-2 border p-2 rounded-lg cursor-pointer hover:bg-slate-50">
                                <RadioGroupItem value="half" id="t-half" /><Label htmlFor="t-half" className="cursor-pointer font-bold">হাফ-ফ্রি</Label>
                            </div>
                            <div className="flex items-center space-x-2 border p-2 rounded-lg cursor-pointer hover:bg-slate-50">
                                <RadioGroupItem value="full" id="t-full" /><Label htmlFor="t-full" className="cursor-pointer font-bold">ফুল-ফ্রি</Label>
                            </div>
                        </RadioGroup>
                    </div>

                    <div className="space-y-3 border-t pt-4">
                        <Label className="font-black text-slate-700">অন্যান্য ফি মওকুফ করুন (১০০% মওকুফ হবে)</Label>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="flex items-center space-x-3 bg-muted/20 p-2 rounded-lg">
                                <Checkbox id="w-exam" checked={waivers.exam} onCheckedChange={(v) => setWaivers({...waivers, exam: !!v})} />
                                <Label htmlFor="w-exam" className="font-bold cursor-pointer">সকল পরীক্ষা ফি</Label>
                            </div>
                            <div className="flex items-center space-x-3 bg-muted/20 p-2 rounded-lg">
                                <Checkbox id="w-session" checked={waivers.session} onCheckedChange={(v) => setWaivers({...waivers, session: !!v})} />
                                <Label htmlFor="w-session" className="font-bold cursor-pointer">সেশন Charge</Label>
                            </div>
                            <div className="flex items-center space-x-3 bg-muted/20 p-2 rounded-lg">
                                <Checkbox id="w-admission" checked={waivers.admission} onCheckedChange={(v) => setWaivers({...waivers, admission: !!v})} />
                                <Label htmlFor="w-admission" className="font-bold cursor-pointer">ভর্তি ফি</Label>
                            </div>
                            <div className="flex items-center space-x-3 bg-muted/20 p-2 rounded-lg">
                                <Checkbox id="w-other" checked={waivers.other} onCheckedChange={(v) => setWaivers({...waivers, other: !!v})} />
                                <Label htmlFor="w-other" className="font-bold cursor-pointer">অন্যান্য ফি</Label>
                            </div>
                        </div>
                    </div>
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} className="font-bold">বাতিল</Button>
                    <Button onClick={() => onApply(student.id, waivers)} className="font-black shadow-lg">প্রয়োগ করুন</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function FeeSetupTab({ allStudents, selectedYear, onPrint }: { allStudents: Student[], selectedYear: string, onPrint: () => void }) {
    const db = useFirestore();
    const { toast } = useToast();
    const [selectedClass, setSelectedClass] = useState('6');
    const [isSaving, setIsSaving] = useState(false);
    
    const [bulkValues, setBulkValues] = useState<Record<string, string>>({
        monthly: '',
        halfYearly: '',
        annual: '',
        preTest: '',
        test: '',
        session: '',
        admission: '',
        other: ''
    });
    
    const [editedStudents, setEditedStudents] = useState<Record<string, Partial<Student>>>({});
    const [configFreeStudent, setConfigFreeStudent] = useState<Student | null>(null);
    const tableContainerRef = useRef<HTMLDivElement>(null);

    const filteredStudents = useMemo(() => {
        return allStudents
            .filter(s => s.academicYear === selectedYear && s.className === selectedClass)
            .sort((a, b) => (Number(a.roll) || 0) - (Number(b.roll) || 0));
    }, [allStudents, selectedYear, selectedClass]);

    const handleBulkApply = () => {
        const next = { ...editedStudents };
        filteredStudents.forEach(s => {
            if (!next[s.id]) next[s.id] = {};
            if (bulkValues.monthly) next[s.id].monthlyFee = parseInt(bulkValues.monthly, 10);
            if (bulkValues.halfYearly) next[s.id].examFeeHalfYearly = parseInt(bulkValues.halfYearly, 10);
            if (bulkValues.annual) next[s.id].examFeeAnnual = parseInt(bulkValues.annual, 10);
            if (bulkValues.preTest) next[s.id].examFeePreNirbachoni = parseInt(bulkValues.preTest, 10);
            if (bulkValues.test) next[s.id].examFeeNirbachoni = parseInt(bulkValues.test, 10);
            if (bulkValues.session) next[s.id].sessionFee = parseInt(bulkValues.session, 10);
            if (bulkValues.admission) next[s.id].admissionFee = parseInt(bulkValues.admission, 10);
            if (bulkValues.other) next[s.id].otherFee = parseInt(bulkValues.other, 10);
        });
        setEditedStudents(next);
        toast({ title: 'সকল শিক্ষার্থীর জন্য মানগুলো যুক্ত হয়েছে।' });
    };

    const handleIndividualChange = (id: string, field: keyof Student, value: any) => {
        setEditedStudents(prev => ({
            ...prev,
            [id]: { ...prev[id], [field]: value }
        }));
    };

    const handleSaveAll = async () => {
        if (!db || Object.keys(editedStudents).length === 0) return;
        setIsSaving(true);
        const batch = writeBatch(db);
        
        Object.entries(editedStudents).forEach(([id, data]) => {
            const ref = doc(db, 'students', id);
            batch.update(ref, { ...data, updatedAt: serverTimestamp() });
        });

        batch.commit()
            .then(() => {
                toast({ title: 'সকল তথ্য সফলভাবে আপডেট হয়েছে।' });
                setEditedStudents({});
            })
            .catch(async (serverError) => {
                errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'students', operation: 'update' }));
            })
            .finally(() => {
                setIsSaving(false);
            });
    };

    const handleFreeConfigUpdate = (studentId: string, waivers: Record<string, any>) => {
        const next = { ...(editedStudents[studentId] || {}) };
        
        if (waivers.tuition === 'full') next.feeCategory = 'full-free';
        else if (waivers.tuition === 'half') next.feeCategory = 'half-free';
        else next.feeCategory = 'general';

        if (waivers.exam) {
            next.examFeeHalfYearly = 0; next.examFeeAnnual = 0; next.examFeePreNirbachoni = 0; next.examFeeNirbachoni = 0;
        }
        if (waivers.session) next.sessionFee = 0;
        if (waivers.admission) next.admissionFee = 0;
        if (waivers.other) next.otherFee = 0;
        
        setEditedStudents(prev => ({ ...prev, [studentId]: next }));
        setConfigFreeStudent(null);
        toast({ title: 'ফ্রি সেটিংস প্রয়োগ করা হয়েছে' });
    };

    return (
        <div className="space-y-8 animate-in fade-in duration-500">
            <div className="flex flex-col gap-6 bg-primary/5 p-6 rounded-2xl border-2 border-primary/10">
                <div className="flex flex-col md:flex-row justify-between items-end gap-6">
                    <div className="space-y-2 w-full md:w-48">
                        <Label className="font-black text-primary">শ্রেণি নির্বাচন</Label>
                        <Select value={selectedClass} onValueChange={(v) => { setSelectedClass(v); setEditedStudents({}); }}>
                            <SelectTrigger className="bg-white border-2 h-11 font-bold"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {['6', '7', '8', '9', '10'].map(c => <SelectItem key={c} value={c}>{classNamesMap[c]}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    
                    <div className="flex-1 w-full grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4 items-end">
                        <div className="space-y-1">
                            <Label className="text-[9px] font-black uppercase text-muted-foreground">বেতন</Label>
                            <Input type="number" value={bulkValues.monthly} onChange={e => setBulkValues({...bulkValues, monthly: e.target.value})} className="h-9 font-black bg-white" placeholder="৳" />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-[9px] font-black uppercase text-muted-foreground">অর্ধ-বার্ষিক</Label>
                            <Input type="number" value={bulkValues.halfYearly} onChange={e => setBulkValues({...bulkValues, halfYearly: e.target.value})} className="h-9 font-black bg-white" placeholder="৳" />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-[9px] font-black uppercase text-muted-foreground">বার্ষিক ফি</Label>
                            <Input type="number" value={bulkValues.annual} onChange={e => setBulkValues({...bulkValues, annual: e.target.value})} className="h-9 font-black bg-white" placeholder="৳" />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-[9px] font-black uppercase text-muted-foreground">সেশন Charge</Label>
                            <Input type="number" value={bulkValues.session} onChange={e => setBulkValues({...bulkValues, session: e.target.value})} className="h-9 font-black bg-white" placeholder="৳" />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-[9px] font-black uppercase text-muted-foreground">ভর্তি ফি</Label>
                            <Input type="number" value={bulkValues.admission} onChange={e => setBulkValues({...bulkValues, admission: e.target.value})} className="h-9 font-black bg-white" placeholder="৳" />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-[9px] font-black uppercase text-muted-foreground">অন্যান্য</Label>
                            <Input type="number" value={bulkValues.other} onChange={e => setBulkValues({...bulkValues, other: e.target.value})} className="h-9 font-black bg-white" placeholder="৳" />
                        </div>
                        <div className="flex gap-2">
                            <Button onClick={handleBulkApply} variant="secondary" className="h-9 font-black bg-white border-2 border-primary/20 text-primary hover:bg-primary hover:text-white">
                                <Sparkles className="h-3.5 w-3.5 mr-2" /> অটো-ফিল
                            </Button>
                        </div>
                    </div>
                </div>
            </div>

            <Card className="border-2 border-black overflow-hidden shadow-xl">
                <CardHeader className="bg-muted/30 border-b-2 border-black">
                    <div className="flex justify-between items-center">
                        <div>
                            <CardTitle className="text-lg font-black text-primary">ব্যক্তিগতভাবে ফি বা ক্যাটাগরি সংশোধন করুন</CardTitle>
                            <CardDescription className="font-bold">বেতন হিসাবে প্রকৃত আদায়যোগ্য ফি ব্যবহার করুন।</CardDescription>
                        </div>
                        <div className="flex items-center gap-3">
                            <Button variant="outline" size="sm" onClick={onPrint} className="h-10 font-black border-slate-300 text-slate-700 bg-white hover:bg-slate-50 shadow-sm no-print">
                                <Printer className="h-4 w-4 mr-2" /> প্রিন্ট তালিকা
                            </Button>
                            {Object.keys(editedStudents).length > 0 && (
                                <Badge className="bg-amber-600 font-black animate-pulse">
                                    {toBengaliNumber(Object.keys(editedStudents).length)} টি পরিবর্তন করা হয়েছে
                                </Badge>
                            )}
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-0">
                    <div className="p-3 pb-0 no-print">
                        <TopTableScrollbar targetRef={tableContainerRef} minScrollWidth={1100} />
                    </div>
                    <div ref={tableContainerRef} className="table-container !max-h-[600px] !border-0 !rounded-none overflow-auto permanent-scroll">
                        <table className="w-full min-w-[1100px] border-collapse caption-bottom text-sm">
                            <TableHeader className="bg-slate-50 sticky top-0 z-30 shadow-sm">
                                <TableRow className="border-b-2 border-black">
                                    <TableHead className="w-16 text-center font-black border-r border-slate-300 text-black">রোল</TableHead>
                                    <TableHead className="min-w-[150px] font-black border-r border-slate-300 text-black">নাম ও সেটিংস</TableHead>
                                    <TableHead className="w-24 text-center font-black border-r border-slate-300 text-black">বেতন</TableHead>
                                    <TableHead className="w-24 text-center font-black border-r border-slate-300 text-black">অর্ধ-বার্ষিক</TableHead>
                                    <TableHead className="w-24 text-center font-black border-r border-slate-300 text-black">বার্ষিক ফি</TableHead>
                                    <TableHead className="w-24 text-center font-black border-r border-slate-300 text-black">সেশন ফি</TableHead>
                                    <TableHead className="w-24 text-center font-black border-r border-slate-300 text-black">ভর্তি ফি</TableHead>
                                    <TableHead className="w-24 text-center font-black border-r border-slate-300 text-black">অন্যান্য</TableHead>
                                    <TableHead className="w-32 text-center font-black border-r border-slate-300 text-black">ক্যাটাগরি</TableHead>
                                    <TableHead className="w-20 text-center font-black text-black">উপবৃত্তি</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredStudents.length === 0 ? (
                                    <TableRow><TableCell colSpan={10} className="text-center py-20 italic">এই শ্রেণিতে কোনো শিক্ষার্থী নেই।</TableCell></TableRow>
                                ) : filteredStudents.map(student => {
                                    const changes = editedStudents[student.id] || {};
                                    const getVal = (field: keyof Student): number => (changes[field] !== undefined ? (changes[field] as number) : ((student[field] as number) || 0));

                                    return (
                                        <TableRow key={student.id} className={cn("hover:bg-primary/5 transition-colors border-b border-slate-200", Object.keys(changes).length > 0 && "bg-amber-50")}>
                                             <TableCell className="text-center font-black border-r border-slate-300">{toBengaliNumber(student.roll)}</TableCell>
                                            <TableCell className="font-bold border-r border-slate-300 text-slate-800 text-xs">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="truncate">{student.studentNameBn}</span>
                                                    <Button variant="ghost" size="icon" className="h-6 w-6 text-primary hover:bg-primary/10 no-print" onClick={() => setConfigFreeStudent(student)} title="ফ্রি সেটিংস"><Gift className="h-3.5 w-3.5" /></Button>
                                                </div>
                                            </TableCell>
                                            <TableCell className="p-1 border-r border-slate-300"><Input type="number" value={getVal('monthlyFee') ?? ''} onChange={e => handleIndividualChange(student.id, 'monthlyFee', parseInt(e.target.value) || 0)} className="h-8 w-full text-center font-black text-blue-900 border-none bg-transparent shadow-none focus-visible:ring-0" /></TableCell>
                                            <TableCell className="p-1 border-r border-slate-300"><Input type="number" value={getVal('examFeeHalfYearly') ?? ''} onChange={e => handleIndividualChange(student.id, 'examFeeHalfYearly', parseInt(e.target.value) || 0)} className="h-8 w-full text-center font-black text-blue-900 border-none bg-transparent shadow-none focus-visible:ring-0" /></TableCell>
                                            <TableCell className="p-1 border-r border-slate-300"><Input type="number" value={getVal('examFeeAnnual') ?? ''} onChange={e => handleIndividualChange(student.id, 'examFeeAnnual', parseInt(e.target.value) || 0)} className="h-8 w-full text-center font-black text-blue-900 border-none bg-transparent shadow-none focus-visible:ring-0" /></TableCell>
                                            <TableCell className="p-1 border-r border-slate-300"><Input type="number" value={getVal('sessionFee') ?? ''} onChange={e => handleIndividualChange(student.id, 'sessionFee', parseInt(e.target.value) || 0)} className="h-8 w-full text-center font-black text-blue-900 border-none bg-transparent shadow-none focus-visible:ring-0" /></TableCell>
                                            <TableCell className="p-1 border-r border-slate-300"><Input type="number" value={getVal('admissionFee') ?? ''} onChange={e => handleIndividualChange(student.id, 'admissionFee', parseInt(e.target.value) || 0)} className="h-8 w-full text-center font-black text-blue-900 border-none bg-transparent shadow-none focus-visible:ring-0" /></TableCell>
                                            <TableCell className="p-1 border-r border-slate-300"><Input type="number" value={getVal('otherFee') ?? ''} onChange={e => handleIndividualChange(student.id, 'otherFee', parseInt(e.target.value) || 0)} className="h-8 w-full text-center font-black text-blue-900 border-none bg-transparent shadow-none focus-visible:ring-0" /></TableCell>
                                            <TableCell className="p-1 border-r border-slate-300">
                                                <Select value={changes.feeCategory !== undefined ? changes.feeCategory : (student.feeCategory || 'general')} onValueChange={v => handleIndividualChange(student.id, 'feeCategory', v)}>
                                                    <SelectTrigger className="h-8 text-[10px] font-bold border-none bg-transparent shadow-none focus:ring-0"><SelectValue /></SelectTrigger>
                                                    <SelectContent><SelectItem value="general">সাধারণ</SelectItem><SelectItem value="half-free">হাফ-ফ্রি</SelectItem><SelectItem value="full-free">ফুল-ফ্রি</SelectItem></SelectContent>
                                                </Select>
                                            </TableCell>
                                            <TableCell className="text-center"><Switch checked={changes.isStipendReceiver !== undefined ? changes.isStipendReceiver : (student.isStipendReceiver || false)} onCheckedChange={v => handleIndividualChange(student.id, 'isStipendReceiver', v)} className="data-[state=checked]:bg-emerald-600 scale-75" /></TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </table>
                    </div>
                    <div className="flex justify-between items-center p-6 border-t-2 border-black bg-slate-50 no-print">
                        <p className="text-xs font-bold text-muted-foreground flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-600" /> তথ্য পরিবর্তন করার পর অবশ্যই নিচের সেভ বাটনে ক্লিক করবেন।</p>
                        <Button onClick={handleSaveAll} disabled={isSaving || Object.keys(editedStudents).length === 0} className="px-12 h-14 text-lg font-black shadow-2xl transition-all">
                            {isSaving ? <Loader2 className="animate-spin h-5 w-5 mr-2" /> : <Save className="h-5 w-5 mr-2" />}সবগুলো তথ্য সেভ করুন
                        </Button>
                    </div>
                </CardContent>
            </Card>

            <StudentFreeConfigDialog student={configFreeStudent} open={!!configFreeStudent} onOpenChange={(o) => !o && setConfigFreeStudent(null)} onApply={handleFreeConfigUpdate} />
        </div>
    );
}

function DefaultersTab({ allStudents, selectedYear }: { allStudents: Student[], selectedYear: string }) {
    const db = useFirestore();
    const { toast } = useToast();
    const [selectedMonth, setSelectedMonth] = useState<string>(BENGALI_MONTHS[new Date().getMonth()]);
    const [selectedClass, setSelectedClass] = useState<string>('all');
    const [collections, setCollections] = useState<FeeCollection[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [reminderStudent, setReminderStudent] = useState<Student | null>(null);
    const [reminderMsg, setReminderMsg] = useState('');
    const classes = ['6', '7', '8', '9', '10'];

    useEffect(() => {
        if (!db) return;
        setIsLoading(true);
        const q = query(collection(db, 'feeCollections'), where('academicYear', '==', selectedYear));
        const unsubscribe = onSnapshot(q, (snapshot) => { setCollections(snapshot.docs.map(feeCollectionFromDoc).filter((f): f is FeeCollection => f !== null)); setIsLoading(false); }, (error) => { 
            if (error.code === 'permission-denied') {
                errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'feeCollections', operation: 'list' })); 
            }
            setIsLoading(false); 
        });
        return () => unsubscribe();
    }, [db, selectedYear]);

    const getDefaulterDataForClass = (cls: string) => {
        const studentsInClass = allStudents.filter(s => s.academicYear === selectedYear && s.className === cls);
        const selectedMonthIdx = BENGALI_MONTHS.indexOf(selectedMonth);
        
        return studentsInClass.map(student => {
            if (student.feeCategory === 'full-free') return null;
            
            const hasPaidSelectedMonth = collections.some(c => c.studentId === student.id && (c.description?.includes(selectedMonth)));
            if (hasPaidSelectedMonth) return null;

            // Calculate Dues
            let effectiveMonthlyFee = student.monthlyFee || 0;
            if (student.feeCategory === 'half-free') effectiveMonthlyFee = Math.floor(effectiveMonthlyFee / 2);

            const paidMonthsSet = new Set<string>();
            const paidCategories = new Set<string>();
            
            collections.forEach(c => {
                if (c.studentId === student.id) {
                    BENGALI_MONTHS.forEach(m => {
                        if (c.description?.includes(m)) paidMonthsSet.add(m);
                    });
                    if (c.breakdown) {
                        Object.entries(c.breakdown).forEach(([k, v]) => {
                            if (v && v > 0) paidCategories.add(k);
                        });
                    }
                }
            });

            const dueMonths = BENGALI_MONTHS.filter((m, idx) => idx <= selectedMonthIdx && !paidMonthsSet.has(m));
            const tuitionDue = dueMonths.length * effectiveMonthlyFee;

            let examDue = 0;
            const examKeys = ['examFeeHalfYearly', 'examFeeAnnual', 'examFeePreNirbachoni', 'examFeeNirbachoni'];
            examKeys.forEach(k => {
                const val = student[k as keyof Student] as number;
                if (val && val > 0 && !paidCategories.has(k)) examDue += val;
            });

            let otherDue = 0;
            const otherKeys = ['sessionFee', 'admissionFee', 'scoutFee', 'developmentFee', 'libraryFee', 'tiffinFee', 'otherFee'];
            otherKeys.forEach(k => {
                const val = student[k as keyof Student] as number;
                if (val && val > 0 && !paidCategories.has(k)) otherDue += val;
            });

            return {
                student,
                dueMonthsCount: dueMonths.length,
                tuitionDue,
                examDue,
                otherDue,
                totalDue: tuitionDue + examDue + otherDue
            };
        }).filter((d): d is any => d !== null).sort((a, b) => (Number(a.student.roll) || 0) - (Number(b.student.roll) || 0));
    };

    const prepareReminder = (student: Student) => {
        const mobile = student.guardianMobile || student.studentMobile;
        if (!mobile) { toast({ variant: 'destructive', title: 'মোবাইল নম্বর নেই' }); return; }
        setReminderMsg(`সম্মানিত অভিভাবক, আপনার সন্তান ${student.studentNameBn} এর ${selectedMonth} মাসের বিদ্যালয় ফি বকেয়া আছে। অনুগ্রহ করে দ্রুত পরিশোধ করুন।`);
        setReminderStudent(student);
    };

    const handleSendSMS = () => { if (!reminderStudent) return; const mobile = reminderStudent.guardianMobile || reminderStudent.studentMobile; const encodedMsg = encodeURIComponent(reminderMsg); const isIOS = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent); window.location.href = `sms:${mobile}${isIOS ? '&' : '?'}body=${encodedMsg}`; setReminderStudent(null); };
    const handleSendWhatsApp = () => { if (!reminderStudent) return; const mobile = reminderStudent.guardianMobile || reminderStudent.studentMobile || ''; let cleanNum = mobile.replace(/[^\d]/g, ''); if (cleanNum.startsWith('0')) cleanNum = '88' + cleanNum; if (!cleanNum.startsWith('88')) cleanNum = '880' + cleanNum; window.open(`https://wa.me/${cleanNum}?text=${encodeURIComponent(reminderMsg)}`, '_blank'); setReminderStudent(null); };

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b pb-4">
                <div>
                    <h3 className="text-xl font-black text-rose-800 flex items-center gap-2">
                        <AlertCircle className="h-5 w-5" /> বকেয়া তালিকা (শ্রেণিভিত্তিক)
                    </h3>
                    <p className="text-sm font-bold text-muted-foreground">বেতন পরিশোধ করেনি এমন শিক্ষার্থীদের বিস্তারিত তালিকা দেখুন</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                        <Label className="font-bold text-xs text-slate-700 uppercase">শ্রেণি:</Label>
                        <Select value={selectedClass} onValueChange={setSelectedClass}>
                            <SelectTrigger className="w-36 bg-white shadow-sm font-bold text-primary h-9 text-xs border-2">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">সকল শ্রেণি</SelectItem>
                                {classes.map(c => <SelectItem key={c} value={c}>{classNamesMap[c]}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="flex items-center gap-2">
                        <Label className="font-bold text-xs text-slate-700 uppercase">মাস:</Label>
                        <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                            <SelectTrigger className="w-36 bg-white shadow-sm font-bold text-primary h-9 text-xs border-2">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>{BENGALI_MONTHS.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>
                </div>
            </div>

            <div className="flex flex-col gap-8">
                {classes.filter(c => selectedClass === 'all' || c === selectedClass).map(cls => {
                    const defaultersData = getDefaulterDataForClass(cls);
                    if (defaultersData.length === 0) return null;
                    return (
                        <div key={cls} className="space-y-3">
                            <h3 className="font-black text-lg text-slate-800 border-l-4 border-red-500 pl-3 uppercase tracking-wider">{classNamesMap[cls]}</h3>
                            <div className="table-container shadow-lg border-2">
                                <Table>
                                    <TableHeader className="bg-muted/50">
                                        <TableRow>
                                            <TableHead className="w-16 text-center font-black">রোল</TableHead>
                                            <TableHead className="font-black">শিক্ষার্থীর নাম</TableHead>
                                            <TableHead className="text-center font-black">বকেয়া মাস</TableHead>
                                            <TableHead className="text-right font-black">মোট বকেয়া</TableHead>
                                            <TableHead className="text-right no-print font-black">কার্যক্রম</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {defaultersData.map(({ student, dueMonthsCount, totalDue }) => (
                                            <TableRow key={student.id} className="hover:bg-rose-50/30">
                                                <TableCell className="text-center font-black text-base">{toBengaliNumber(student.roll)}</TableCell>
                                                <TableCell className="font-bold text-slate-800">{student.studentNameBn}</TableCell>
                                                <TableCell className="text-center font-black text-rose-700">{toBengaliNumber(dueMonthsCount)} মাস</TableCell>
                                                <TableCell className="text-right font-black text-rose-600 bg-rose-50/50">{toBengaliNumber(totalDue)} ৳</TableCell>
                                                <TableCell className="text-right">
                                                    <Button variant="outline" size="sm" className="text-red-600 border-red-200 hover:bg-red-50 h-8 text-xs font-bold" onClick={() => prepareReminder(student)}><Smartphone className="h-3.5 w-3.5 mr-2" /> মেসেজ পাঠান</Button>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        </div>
                    )
                })}
                {isLoading && <div className="text-center p-20 italic"><span>লোড হচ্ছে...</span></div>}
                {!isLoading && classes.filter(c => selectedClass === 'all' || c === selectedClass).every(cls => getDefaulterDataForClass(cls).length === 0) && (<div className="text-center py-20 text-emerald-600 font-black text-xl italic border-4 border-dashed rounded-[32px] opacity-40">অভিনন্দন! কারো বেতন বকেয়া নেই।</div>)}
            </div>
            <Dialog open={!!reminderStudent} onOpenChange={(o) => !o && setReminderStudent(null)}><DialogContent className="font-kalpurush"><DialogHeader><DialogTitle className="flex items-center gap-2"><Smartphone className="h-5 w-5 text-primary" /> রিমাইন্ডার মেসেজ প্রিভিউ</DialogTitle><DialogDescription className="font-bold">{reminderStudent?.studentNameBn} এর অভিভাবককে মেসেজ পাঠান</DialogDescription></DialogHeader><div className="py-4 space-y-4"><div className="p-4 bg-muted/30 rounded-lg border-2 border-dashed font-bold leading-relaxed text-slate-700">{reminderMsg}</div></div><DialogFooter className="gap-2 sm:gap-0"><Button variant="outline" className="flex-1 font-bold h-11 border-blue-200 text-blue-700 hover:bg-blue-50" onClick={handleSendSMS}><MessageSquareDashed className="mr-2 h-4 w-4" /> SMS ড্রাফট করুন</Button><Button className="flex-1 font-black h-11 bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg" onClick={handleSendWhatsApp}><MessageCircle className="mr-2 h-4 w-4" /> WhatsApp করুন</Button></DialogFooter></DialogContent></Dialog>
        </div>
    );
}

function FeeCollectionTab({ studentsForYear, isLoading, onFeeCollected }: { studentsForYear: Student[], isLoading: boolean, onFeeCollected: () => void }) {
    const [feeStudent, setFeeStudent] = useState<Student | null>(null);
    const [selectedClass, setSelectedClass] = useState('6');
    const classes = ['6', '7', '8', '9', '10'];
    const filteredStudents = useMemo(() => studentsForYear.filter((student) => student.className === selectedClass).sort((a, b) => (Number(a.roll) || 0) - (Number(b.roll) || 0)), [studentsForYear, selectedClass]);

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <div className="flex flex-col sm:flex-row gap-4 p-4 border-2 border-primary/10 rounded-2xl bg-white/50 items-end shadow-sm"><div className="space-y-2 flex-1"><Label className="font-black text-primary">শ্রেণি নির্বাচন করুন</Label><Select value={selectedClass} onValueChange={setSelectedClass}><SelectTrigger className="bg-white h-11 border-2 font-bold"><SelectValue /></SelectTrigger><SelectContent>{classes.map(c => <SelectItem key={c} value={c}>{classNamesMap[c]}</SelectItem>)}</SelectContent></Select></div></div>
            <Card className="border-2 border-teal-100 shadow-xl rounded-2xl overflow-hidden">
                <CardContent className="p-0">
                    <div className="table-container">
                        <Table>
                            <TableHeader className="bg-muted/50 sticky top-0 z-10 shadow-sm"><TableRow><TableHead className="text-center w-20 font-black">রোল</TableHead><TableHead className="font-black">শিক্ষার্থীর নাম</TableHead><TableHead className="font-black">পিতার নাম</TableHead><TableHead className="text-right pr-10 font-black">কার্যক্রম</TableHead></TableRow></TableHeader>
                            <TableBody>{isLoading ? (<TableRow><TableCell colSpan={4} className="text-center py-20 italic"><span>লোড হচ্ছে...</span></TableCell></TableRow>) : filteredStudents.length === 0 ? (<TableRow><TableCell colSpan={4} className="text-center py-20 italic font-bold text-muted-foreground">এই শ্রেণিতে কোনো শিক্ষার্থী নেই।</TableCell></TableRow>) : (filteredStudents.map((student) => (<TableRow key={student.id} className="h-14 hover:bg-teal-50/30 transition-colors"><TableCell className="font-black text-center text-lg">{toBengaliNumber(student.roll)}</TableCell><TableCell className="whitespace-nowrap font-black text-slate-800">{student.studentNameBn}</TableCell><TableCell className="whitespace-nowrap font-bold text-muted-foreground">{student.fatherNameBn}</TableCell><TableCell className="text-right pr-6"><Button onClick={() => setFeeStudent(student)} size="sm" className="bg-teal-600 hover:bg-teal-700 font-black h-9 px-6 shadow-md text-white">বেতন আদায়</Button></TableCell></TableRow>)))}</TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>
            <StudentFeeDialog student={feeStudent} open={!!feeStudent} onOpenChange={() => setFeeStudent(null)} onFeeCollected={onFeeCollected} />
        </div>
    )
}

function CollectionReportTab({ allStudents, onDeleteSuccess, onPrintReceipt }: { allStudents: Student[], onDeleteSuccess: () => void, onPrintReceipt: (c: FeeCollection, s: Student) => void }) {
    const db = useFirestore();
    const { user, hasPermission } = useAuth();
    const { selectedYear } = useAcademicYear();
    const { toast } = useToast();
    const [notices, setNotices] = useState<FeeCollection[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [dateFilter, setDateFilter] = useState<Date | undefined>(undefined);
    const [collectorFilter, setCollectorFilter] = useState<string>('all');

    const canDelete = hasPermission('special:delete-transaction') || user?.role === 'admin';

    useEffect(() => {
        if (!db || !user?.uid) return;
        setIsLoading(true);
        const q = query(collection(db, 'feeCollections'), where('academicYear', '==', selectedYear));
        const unsubscribe = onSnapshot(q, (snapshot) => { const data = snapshot.docs.map(doc => feeCollectionFromDoc(doc)).filter((c): c is FeeCollection => c !== null).sort((a, b) => b.collectionDate.getTime() - a.collectionDate.getTime()); setNotices(data); setIsLoading(false); }, (error) => { 
            if (error.code === 'permission-denied') {
                errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'feeCollections', operation: 'list' })); 
            }
            setIsLoading(false); 
        });
        return () => unsubscribe();
    }, [db, user?.uid, selectedYear]);

    const studentMap = useMemo(() => { const map = new Map<string, Student>(); allStudents.forEach(s => map.set(s.id, s)); return map; }, [allStudents]);
    const uniqueCollectors = useMemo(() => { const collectors = new Set<string>(); notices.forEach(c => { if (c.collectorName) collectors.add(c.collectorName); }); return Array.from(collectors).sort(); }, [notices]);
    const filteredCollections = useMemo(() => notices.filter(c => { const matchesCollector = collectorFilter === 'all' || c.collectorName === collectorFilter; const matchesDate = !dateFilter || format(c.collectionDate, 'yyyy-MM-dd') === format(dateFilter, 'yyyy-MM-dd'); return matchesCollector && matchesDate; }), [notices, collectorFilter, dateFilter]);

    const handlePrintRequest = (collection: FeeCollection) => { const student = studentMap.get(collection.studentId); if (!student) return; onPrintReceipt(collection, student); };

    const handleDeleteCollection = async (collectionData: FeeCollection) => {
        if (!db || !canDelete) return;
        const batch = writeBatch(db);
        batch.delete(doc(db, 'feeCollections', collectionData.id));
        if (collectionData.transactionIds) collectionData.transactionIds.forEach(id => batch.delete(doc(db, 'transactions', id)));
        
        batch.commit().then(() => {
            toast({ title: "আদায়ের রেকর্ডটি মুছে ফেলা হয়েছে।" });
            onDeleteSuccess();
        }).catch((error) => {
            errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'feeCollections', operation: 'delete' }));
        });
    };

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <div className="flex flex-col md:flex-row gap-4 bg-muted/30 p-4 rounded-xl shadow-sm border-2 no-print"><div className="space-y-2 flex-1"><Label className="text-xs font-black uppercase text-primary">তারিখ দিয়ে ফিল্টার</Label><DatePicker value={dateFilter} onChange={setDateFilter} placeholder="তারিখ নির্বাচন করুন" /></div><div className="space-y-2 flex-1"><Label className="font-black text-xs uppercase text-primary">আদায়কারী</Label><Select value={collectorFilter} onValueChange={setCollectorFilter}><SelectTrigger className="bg-white h-10 border-2 font-bold"><SelectValue placeholder="সকল আদায়কারী" /></SelectTrigger><SelectContent><SelectItem value="all">সকল আদায়কারী</SelectItem>{uniqueCollectors.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></div></div>
            <Card className="border-none shadow-none no-print"><CardHeader className="px-0 pt-0"><CardTitle className="text-xl font-black flex items-center gap-2 text-slate-800"><ListChecks className="h-6 w-6 text-primary" /> আদায় রিপোর্ট ও ইতিহাস</CardTitle></CardHeader><CardContent className="px-0 pt-2"><div className="table-container shadow-xl border-2"><Table>
                            <TableHeader className="bg-muted/50 sticky top-0 z-10 shadow-sm"><TableRow><TableHead className="font-black">তারিখ</TableHead><TableHead className="text-center w-20 font-black">রোল</TableHead><TableHead className="font-black">নাম</TableHead><TableHead className="font-black">শ্রেণি</TableHead><TableHead className="text-right font-black">মোট আদায়</TableHead><TableHead className="text-center font-black">রসিদ</TableHead><TableHead className="font-black">আদায়কারী</TableHead><TableHead className="text-right no-print pr-6 font-black">একশন</TableHead></TableRow></TableHeader>
                            <TableBody>{isLoading ? (<TableRow><TableCell colSpan={8} className="text-center py-20 italic"><span>লোড হচ্ছে...</span></TableCell></TableRow>) : filteredCollections.length === 0 ? (<TableRow><TableCell colSpan={8} className="text-center py-20 italic font-bold text-muted-foreground">কোনো রেকর্ড পাওয়া যায়নি।</TableCell></TableRow>) : (filteredCollections.map(c => { const student = studentMap.get(c.studentId); return (<TableRow key={c.id} className="hover:bg-accent/5 h-14 transition-colors"><TableCell className="whitespace-nowrap font-bold text-slate-600">{format(c.collectionDate, 'PP', { locale: bn })}</TableCell><TableCell className="font-black text-center text-lg">{toBengaliNumber(student?.roll || '')}</TableCell><TableCell className="whitespace-nowrap font-black text-primary">{student?.studentNameBn || '-'}</TableCell><TableCell className="whitespace-nowrap font-bold text-slate-600">{student ? (classNamesMap[student.className] || student.className) : '-'}</TableCell><TableCell className="text-right font-black text-emerald-700 text-lg">{toBengaliNumber(c.totalAmount ?? 0)} ৳</TableCell><TableCell className="text-center"><Button variant="ghost" size="icon" className="h-9 w-9 text-slate-500 hover:text-primary hover:bg-primary/5" onClick={() => handlePrintRequest(c)}><Printer className="h-5 w-5" /></Button></TableCell><TableCell className="whitespace-nowrap text-xs font-bold text-slate-600">{c.collectorName || '-'}</TableCell><TableCell className="text-right no-print pr-6">{canDelete && (<AlertDialog><AlertDialogTrigger asChild><Button variant="ghost" size="icon" className="h-9 w-9 text-rose-500 hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-5 w-5" /></Button></AlertDialogTrigger><AlertDialogContent className="font-kalpurush"><AlertDialogHeader><AlertDialogTitle>রেকর্ডটি মুছতে চান?</AlertDialogTitle><AlertDialogDescription className="font-bold">আদায়ের এই রেকর্ডটি স্থায়ীভাবে মুছে ফেলা হবে।</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel className="font-bold">না, বাতিল</AlertDialogCancel><AlertDialogAction onClick={() => handleDeleteCollection(c)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90 font-black">হ্যাঁ, মুছুন</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>)}</TableCell></TableRow>); }))}</TableBody></Table></div></CardContent></Card>
        </div>
    );
}

function ExpenseReportTab({ transactions, isLoading, onDeleteSuccess }: { transactions: Transaction[], isLoading: boolean, onDeleteSuccess: () => void }) {
    const db = useFirestore(); const { user, hasPermission } = useAuth(); const { toast } = useToast(); const [dateFilter, setDateFilter] = useState<Date | undefined>(undefined); const [headFilter, setHeadFilter] = useState<string>('all'); const canDelete = hasPermission('special:delete-transaction') || user?.role === 'admin';
    const expenseHeads = useMemo(() => { const heads = new Set<string>(); transactions.filter(t => t.type === 'expense').forEach(t => heads.add(t.accountHead)); return Array.from(heads).sort(); }, [transactions]);
    const filteredExpenses = useMemo(() => transactions.filter(t => { const isExpense = t.type === 'expense'; const matchesHead = headFilter === 'all' || t.accountHead === headFilter; const matchesDate = !dateFilter || format(t.date, 'yyyy-MM-dd') === format(dateFilter, 'yyyy-MM-dd'); return isExpense && matchesHead && matchesDate; }).sort((a, b) => b.date.getTime() - a.date.getTime()), [transactions, headFilter, dateFilter]);
    
    const handleDelete = async (id: string) => { 
        if (!db) return; 
        deleteTransaction(db, id).then(() => {
            toast({ title: 'ব্যয়ের রেকর্ডটি মুছে ফেলা হয়েছে।' });
            onDeleteSuccess();
        }).catch((error) => {
            errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'transactions', operation: 'delete' }));
        });
    };

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <div className="flex flex-col md:flex-row gap-4 bg-muted/30 p-4 rounded-xl shadow-sm border-2"><div className="space-y-2 flex-1"><Label className="text-xs font-black uppercase text-primary">তারিখ দিয়ে ফিল্টার</Label><DatePicker value={dateFilter} onChange={setDateFilter} placeholder="তারিখ নির্বাচন করুন" /></div><div className="space-y-2 flex-1"><Label className="font-black text-xs uppercase text-primary">ব্যয়ের খাত</Label><Select value={headFilter} onValueChange={setHeadFilter}><SelectTrigger className="bg-white h-10 border-2 font-bold"><SelectValue placeholder="সকল খাত" /></SelectTrigger><SelectContent><SelectItem value="all">সকল খাত</SelectItem>{expenseHeads.map(h => <SelectItem key={h} value={h}>{h}</SelectItem>)}</SelectContent></Select></div></div>
            <Card className="border-none shadow-none"><CardHeader className="px-0 pt-0"><CardTitle className="text-xl font-black flex items-center gap-2 text-slate-800"><Receipt className="h-6 w-6 text-rose-600" /> ব্যয় রিপোর্ট ও তালিকা</CardTitle></CardHeader><CardContent className="px-0 pt-2"><div className="table-container shadow-xl border-2"><Table><TableHeader className="bg-muted/50 sticky top-0 z-10 shadow-sm"><TableRow><TableHead className="font-black">তারিখ</TableHead><TableHead className="font-black">ব্যয়ের খাত</TableHead><TableHead className="font-black">বিবরণ</TableHead><TableHead className="text-center font-black">পদ্ধতি</TableHead><TableHead className="text-center font-black">ভাউচার/চেক</TableHead><TableHead className="text-right font-black">পরিমাণ</TableHead><TableHead className="text-right no-print pr-6 font-black">একশন</TableHead></TableRow></TableHeader><TableBody>{isLoading ? (<TableRow><TableCell colSpan={7} className="text-center py-20 italic"><span>লোড হচ্ছে...</span></TableCell></TableRow>) : filteredExpenses.length === 0 ? (<TableRow><TableCell colSpan={7} className="text-center py-20 italic font-bold text-muted-foreground">কোনো রেকর্ড পাওয়া যায়নি।</TableCell></TableRow>) : (filteredExpenses.map(e => (<TableRow key={e.id} className="hover:bg-accent/5 h-14 transition-colors"><TableCell className="whitespace-nowrap font-bold text-slate-600">{format(e.date, 'PP', { locale: bn })}</TableCell><TableCell className="font-black text-rose-700">{e.accountHead}</TableCell><TableCell className="max-w-[200px] truncate text-xs font-bold text-slate-700">{e.description}</TableCell><TableCell className="text-center"><Badge variant="outline" className={cn("text-[9px] font-black uppercase h-5 px-2", e.method === 'bank' ? "text-blue-700 bg-blue-50 border-blue-200" : "text-amber-700 bg-amber-50 border-amber-200")}>{e.method === 'bank' ? 'Bank' : 'Cash'}</Badge></TableCell><TableCell className="text-center"><div className="flex flex-col gap-1 items-center">{e.voucherNo && <Badge className="text-[8px] bg-rose-50 text-rose-600 font-black border-rose-100">V: {e.voucherNo}</Badge>}{e.checkNo && <Badge className="text-[8px] bg-blue-50 text-blue-600 font-black border-blue-100">C: {e.checkNo}</Badge>}</div></TableCell><TableCell className="text-right font-black text-rose-600 text-lg">{toBengaliNumber(e.amount ?? 0)} ৳</TableCell><TableCell className="text-right no-print pr-6">{canDelete && (<AlertDialog><AlertDialogTrigger asChild><Button variant="ghost" size="icon" className="h-9 w-9 text-rose-500 hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-5 w-5" /></Button></AlertDialogTrigger><AlertDialogContent className="font-kalpurush"><AlertDialogHeader><AlertDialogTitle>ব্যয়ের রেকর্ডটি মুছতে চান?</AlertDialogTitle><AlertDialogDescription className="font-bold">আপনি কি নিশ্চিতভাবে এই ব্যয়ের রেকর্ডটি মুছে ফেলতে চান?</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>বাতিল</AlertDialogCancel><AlertDialogAction onClick={() => handleDelete(e.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90 font-black">হ্যাঁ, মুছুন</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>)}</TableCell></TableRow>)))}</TableBody></Table></div></CardContent></Card>
        </div>
    );
}

function IncomeComparisonTab({ allStudents, selectedYear, onPrintPotentialReport }: { allStudents: Student[], selectedYear: string, onPrintPotentialReport: (cls: string) => void }) {
    const db = useFirestore();
    const [collections, setCollections] = useState<FeeCollection[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [previewClass, setPreviewClass] = useState<string>('6');
    const potentialTableRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!db) return;
        setIsLoading(true);
        const q = query(collection(db, 'feeCollections'), where('academicYear', '==', selectedYear));
        const unsubscribe = onSnapshot(q, (snapshot) => { setCollections(snapshot.docs.map(feeCollectionFromDoc).filter((f): f is FeeCollection => f !== null)); setIsLoading(false); }, (error) => { 
            if (error.code === 'permission-denied') {
                errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'feeCollections', operation: 'list' })); 
            }
            setIsLoading(false); 
        });
        return () => unsubscribe();
    }, [db, selectedYear]);

    const chartData = useMemo(() => {
        return BENGALI_MONTHS.map((month, idx) => {
            let potential = 0; let actual = 0;
            const studentsInYear = allStudents.filter(s => s.academicYear === selectedYear);
            studentsInYear.forEach(s => {
                let effectiveTuition = s.monthlyFee || 0;
                if (s.feeCategory === 'full-free') effectiveTuition = 0;
                else if (s.feeCategory === 'half-free') effectiveTuition = Math.floor(effectiveTuition / 2);
                potential += effectiveTuition;
                if (idx === 0) potential += (s.admissionFee || 0) + (s.sessionFee || 0) + (s.otherFee || 0);
                if (idx === 5) potential += (s.examFeeHalfYearly || 0);
                if (idx === 11) potential += (s.examFeeAnnual || 0);
            });
            collections.forEach(c => { if (new Date(c.collectionDate).getMonth() === idx) actual += (c.totalAmount || 0); });
            return { name: month, potential, actual };
        });
    }, [allStudents, collections, selectedYear]);

    const stats = useMemo(() => {
        const potential = chartData.reduce((acc, curr) => acc + curr.potential, 0);
        const actual = chartData.reduce((acc, curr) => acc + curr.actual, 0);
        return { potential, actual, due: Math.max(0, potential - actual) };
    }, [chartData]);

    const potentialPreviewData = useMemo(() => {
        const students = allStudents
            .filter(s => s.academicYear === selectedYear && s.className === previewClass)
            .sort((a, b) => (Number(a.roll) || 0) - (Number(b.roll) || 0));

        return students.map(student => {
            let tuition = student.monthlyFee || 0;
            if (student.feeCategory === 'full-free') tuition = 0;
            else if (student.feeCategory === 'half-free') tuition = Math.floor(tuition / 2);

            const admission = student.admissionFee || 0;
            const session = student.sessionFee || 0;
            const exam = (student.examFeeHalfYearly || 0) + (student.examFeeAnnual || 0) + (student.examFeePreNirbachoni || 0) + (student.examFeeNirbachoni || 0);
            const other = (student.otherFee || 0) + (student.scoutFee || 0) + (student.developmentFee || 0) + (student.libraryFee || 0) + (student.tiffinFee || 0);
            const total = admission + session + (tuition * 12) + exam + other;

            return { roll: student.roll, name: student.studentNameBn, admission, session, tuition, exam, other, total };
        });
    }, [allStudents, selectedYear, previewClass]);

    const potentialGrandTotals = useMemo(() => {
        const totals = { admission: 0, session: 0, months: Array(12).fill(0), exam: 0, other: 0, total: 0 };
        potentialPreviewData.forEach(row => {
            totals.admission += row.admission;
            totals.session += row.session;
            totals.exam += row.exam;
            totals.other += row.other;
            totals.total += row.total;
            for(let i=0; i<12; i++) totals.months[i] += row.tuition;
        });
        return totals;
    }, [potentialPreviewData]);

    if (isLoading) {
        return (
            <div className="p-12 text-center italic text-muted-foreground">
                <Loader2 className="h-10 w-10 animate-spin mx-auto mb-4 text-primary" /> 
                <span>ডাটা বিশ্লেষণ করা হচ্ছে...</span>
            </div>
        );
    }

    return (
        <div className="space-y-8 animate-in fade-in duration-500">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <Card className="border-[4px] border-black rounded-[32px] overflow-hidden shadow-[8px_8px_0px_rgba(0,0,0,0.1)] bg-white"><CardHeader className="bg-primary/5 p-4 border-b-[3px] border-black"><CardTitle className="text-[10px] font-black uppercase text-primary tracking-widest">বার্ষিক মোট সম্ভাব্য পাওনা</CardTitle></CardHeader><CardContent className="p-6"><div className="text-3xl font-black text-slate-900">{toBengaliNumber(stats.potential)} ৳</div><p className="text-[10px] font-bold text-muted-foreground mt-1 uppercase tracking-tighter">টিউশন ও সকল ওয়ান-টাইম ফি মিলিয়ে</p></CardContent></Card>
                <Card className="border-[4px] border-black rounded-[32px] overflow-hidden shadow-[8px_8px_0px_rgba(0,0,0,0.1)] bg-white"><CardHeader className="bg-emerald-50 p-4 border-b-[3px] border-black"><CardTitle className="text-[10px] font-black uppercase text-emerald-700 tracking-widest">বার্ষিক মোট প্রকৃত আদায়</CardTitle></CardHeader><CardContent className="p-6"><div className="text-3xl font-black text-emerald-950">{toBengaliNumber(stats.actual)} ৳</div><p className="text-[10px] font-bold text-emerald-600 mt-1 uppercase tracking-tighter">নগদ ও ব্যাংক আদায়ের সমষ্টি</p></CardContent></Card>
                <Card className="border-[4px] border-black rounded-[32px] overflow-hidden shadow-[8px_8px_0px_rgba(0,0,0,0.1)] bg-white"><CardHeader className="bg-rose-50 p-4 border-b-[3px] border-black"><CardTitle className="text-[10px] font-black uppercase text-rose-700 tracking-widest">মোট বকেয়া / অনাদায়ী</CardTitle></CardHeader><CardContent className="p-6"><div className="text-3xl font-black text-rose-950">{toBengaliNumber(stats.due)} ৳</div><p className="text-[10px] font-bold text-rose-600 mt-1 uppercase tracking-tighter">প্রাক্কলিত অবশিষ্ট পাওনা</p></CardContent></Card>
            </div>
            
            <Card className="border-[4px] border-black rounded-[32px] shadow-2xl bg-white overflow-hidden"><CardHeader className="bg-primary/5 border-b-[3px] border-black"><div><CardTitle className="text-xl font-black flex items-center gap-2 text-primary uppercase tracking-tight"><BarChart3 className="h-6 w-6" /> সম্ভাব্য আয় বনাম প্রকৃত আদায় (তুলনামূলক চিত্র)</CardTitle><CardDescription className="font-bold text-[10px] uppercase">প্রতি মাসের সম্ভাব্য পাওনা এবং আদায়ের গ্রাফিকাল বিশ্লেষণ</CardDescription></div></CardHeader><CardContent className="pt-8 h-[400px]"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" /><XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fontWeight: 'bold', fill: '#64748b' }} /><YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fontWeight: 'bold', fill: '#64748b' }} /><Tooltip cursor={{fill: '#f1f5f9'}} contentStyle={{ borderRadius: '16px', border: '3px solid black', fontWeight: 'bold', fontSize: '12px', boxShadow: '8px 8px 0px rgba(0,0,0,0.1)' }} formatter={(value: number) => [`${toBengaliNumber(value)} ৳`, '']} /><Legend verticalAlign="top" align="right" iconType="circle" /><Bar dataKey="potential" name="সম্ভাব্য পাওনা" fill="#6366f1" radius={[4, 4, 0, 0]} /><Bar dataKey="actual" name="প্রকৃত আদায়" fill="#10b981" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></CardContent></Card>
            
            <Card className="border-[4px] border-black rounded-[32px] bg-white shadow-2xl overflow-hidden">
                <CardHeader className="bg-emerald-50/50 border-b-2 sm:border-b-[3px] border-black flex flex-col sm:flex-row items-start sm:items-center justify-between p-3 sm:p-6 gap-3">
                    <div className="space-y-1">
                        <CardTitle className="text-base sm:text-xl font-black text-emerald-800 flex items-center gap-2 uppercase tracking-tight"><TableIcon className="h-5 w-5 sm:h-6 sm:w-6" /> শ্রেণিভিত্তিক বার্ষিক সম্ভাব্য পাওনা বিবরণী</CardTitle>
                        <CardDescription className="font-bold text-xs sm:text-sm">সারা বছরের সম্ভাব্য পাওনার বিস্তারিত প্রিভিউ এবং প্রিন্ট রিপোর্ট</CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 sm:gap-4 no-print w-full sm:w-auto">
                        <div className="flex items-center gap-1.5 sm:gap-2">
                            <Label className="font-black text-xs uppercase text-slate-700">শ্রেণি:</Label>
                            <Select value={previewClass} onValueChange={setPreviewClass}>
                                <SelectTrigger className="w-28 sm:w-40 bg-white border-2 border-black font-black h-9 sm:h-10 text-xs sm:text-sm"><SelectValue /></SelectTrigger>
                                <SelectContent className="font-kalpurush border-2 border-black">{['6', '7', '8', '9', '10'].map(c => <SelectItem key={c} value={c} className="font-bold">{classNamesMap[c]}</SelectItem>)}</SelectContent>
                            </Select>
                        </div>
                        <Button onClick={() => onPrintPotentialReport(previewClass)} className="font-black h-9 sm:h-10 bg-emerald-600 hover:bg-emerald-700 text-white shadow-md border-2 border-black px-4 sm:px-6 text-xs sm:text-sm uppercase tracking-wider"><Printer className="mr-1.5 sm:mr-2 h-3.5 w-3.5 sm:h-4 sm:w-4" /> প্রিন্ট করুন</Button>
                    </div>
                </CardHeader>
                <CardContent className="p-0">
                    <div className="p-4 pb-0 no-print">
                        <TopTableScrollbar targetRef={potentialTableRef} minScrollWidth={1300} />
                    </div>
                    <div ref={potentialTableRef} className="table-container !max-h-[500px] border-2 border-black !rounded-none overflow-x-auto touch-pan-x permanent-scroll w-full max-w-full">
                        <table className="border-separate border-spacing-0 w-full min-w-[1300px] caption-bottom text-sm">
                            <TableHeader className="bg-slate-100 sticky top-0 z-30 shadow-sm">
                                <TableRow className="h-12 bg-slate-100">
                                    <TableHead className="border-r-2 border-b-2 border-black font-black text-[11px] sm:text-[13px] text-center w-10 sm:w-14 text-black sticky left-0 z-40 bg-slate-100 uppercase">রোল</TableHead>
                                    <TableHead className="border-r-2 border-b-2 border-black font-black text-[11px] sm:text-[13px] w-[100px] max-w-[100px] sm:w-[150px] sm:max-w-none text-black sticky left-10 sm:left-14 z-40 bg-slate-100 uppercase">শিক্ষার্থীর নাম</TableHead>
                                    <TableHead className="border-r-2 border-b-2 border-black font-black text-[12px] text-center text-black uppercase">ভর্তি ফি</TableHead>
                                    <TableHead className="border-r-2 border-b-2 border-black font-black text-[12px] text-center text-black uppercase">সেশন ফি</TableHead>
                                    {BENGALI_MONTHS.map(m => <TableHead key={m} className="border-r-2 border-b-2 border-black font-black text-[11px] text-center text-black px-1 uppercase">{m}</TableHead>)}
                                    <TableHead className="border-r-2 border-b-2 border-black font-black text-[12px] text-center text-black uppercase">পরীক্ষা ফি</TableHead>
                                    <TableHead className="border-r-2 border-b-2 border-black font-black text-[12px] text-center text-black uppercase">অন্যান্য</TableHead>
                                    <TableHead className="border-b-2 border-black font-black text-[13px] text-right pr-6 text-white bg-blue-900 xl:sticky xl:right-0 z-40 uppercase">মোট পাওনা</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {potentialPreviewData.map((row, i) => (
                                    <TableRow key={i} className="h-10 hover:bg-slate-50 transition-colors">
                                        <TableCell className="border-r-2 border-b-2 border-black text-center font-black text-[11px] sm:text-[13px] sticky left-0 z-20 bg-white w-10 sm:w-14">{toBengaliNumber(row.roll)}</TableCell>
                                        <TableCell className="border-r-2 border-b-2 border-black font-black text-[11px] sm:text-[13px] truncate sticky left-10 sm:left-14 z-20 bg-white px-1.5 sm:px-3 w-[100px] max-w-[100px] sm:w-[150px] sm:max-w-none overflow-hidden text-ellipsis">{row.name}</TableCell>
                                        <TableCell className="border-r-2 border-b-2 border-black text-center text-[12px] font-bold text-slate-800">{row.admission > 0 ? toBengaliNumber(row.admission) : '-'}</TableCell>
                                        <TableCell className="border-r-2 border-b-2 border-black text-center text-[12px] font-bold text-slate-800">{row.session > 0 ? toBengaliNumber(row.session) : '-'}</TableCell>
                                        {Array(12).fill(row.tuition).map((val, j) => (
                                            <TableCell key={j} className="border-r-2 border-b-2 border-black text-center text-[11px] font-bold text-slate-800">{val > 0 ? toBengaliNumber(val) : '-'}</TableCell>
                                        ))}
                                        <TableCell className="border-r-2 border-b-2 border-black text-center text-[12px] font-bold text-slate-800">{row.exam > 0 ? toBengaliNumber(row.exam) : '-'}</TableCell>
                                        <TableCell className="border-r-2 border-b-2 border-black text-center text-[12px] font-bold text-slate-800">{row.other > 0 ? toBengaliNumber(row.other) : '-'}</TableCell>
                                        <TableCell className="text-right pr-6 font-black text-[16px] bg-blue-50 text-blue-900 xl:sticky xl:right-0 z-20 border-l-2 border-b-2 border-black">{toBengaliNumber(row.total)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                            <TableFooter className="sticky bottom-0 z-30">
                                <TableRow className="h-12 border-t-[3px] border-black bg-slate-200 font-black">
                                    <TableCell colSpan={2} className="text-right pr-4 border-r-2 border-b-2 border-black text-[12px] sm:text-[14px] sticky left-0 z-50 bg-slate-200 uppercase tracking-tighter">সর্বমোট সম্ভাব্য পাওনা:</TableCell>
                                    <TableCell className="border-r-2 border-b-2 border-black text-center text-[13px]">{toBengaliNumber(potentialGrandTotals.admission)}</TableCell>
                                    <TableCell className="border-r-2 border-b-2 border-black text-center text-[13px]">{toBengaliNumber(potentialGrandTotals.session)}</TableCell>
                                    {potentialGrandTotals.months.map((val: number, j: number) => <TableCell key={j} className="border-r-2 border-b-2 border-black text-center text-[12px]">{toBengaliNumber(Math.round(val))}</TableCell>)}
                                    <TableCell className="border-r-2 border-b-2 border-black text-center text-[13px]">{toBengaliNumber(potentialGrandTotals.exam)}</TableCell>
                                    <TableCell className="border-r-2 border-b-2 border-black text-center text-[13px]">{toBengaliNumber(potentialGrandTotals.other)}</TableCell>
                                    <TableCell className="text-right pr-6 text-[18px] sm:text-[22px] bg-blue-950 text-white xl:sticky xl:right-0 z-50 border-l-2 border-b-2 border-black leading-none">{toBengaliNumber(potentialGrandTotals.total)} ৳</TableCell>
                                </TableRow>
                            </TableFooter>
                        </table>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}

function ClasswiseAnnualReportTab({ allStudents, selectedYear, onPrint }: { allStudents: Student[], selectedYear: string, onPrint: (reportData: any[]) => void }) {
    const db = useFirestore();
    const [selectedClass, setSelectedClass] = useState('6');
    const [collections, setCollections] = useState<FeeCollection[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const classwiseTableRef = useRef<HTMLDivElement>(null);

    const fetchCollections = useCallback(async () => {
        if (!db) return;
        setIsLoading(true);
        const q = query(collection(db, 'feeCollections'), where('academicYear', '==', selectedYear));
        const snap = await getDocs(q);
        setCollections(snap.docs.map(feeCollectionFromDoc).filter((c): c is FeeCollection => c !== null));
        setIsLoading(false);
    }, [db, selectedYear]);

    useEffect(() => { fetchCollections(); }, [fetchCollections]);

    const reportData = useMemo(() => {
        const classStudents = allStudents
            .filter(s => s.academicYear === selectedYear && s.className === selectedClass)
            .sort((a, b) => (Number(a.roll) || 0) - (Number(b.roll) || 0));

        return classStudents.map(student => {
            const studentCollections = collections.filter(c => c.studentId === student.id);
            const row: any = { 
                roll: student.roll, 
                name: student.studentNameBn, 
                admission: 0, 
                session: 0, 
                months: Array(12).fill(0), 
                exam: 0, 
                other: 0, 
                total: 0 
            };

            studentCollections.forEach(c => {
                row.total += (c.totalAmount || 0);
                if (c.breakdown) {
                    row.admission += (c.breakdown.admissionFee || 0);
                    row.session += (c.breakdown.sessionFee || 0);
                    row.other += (c.breakdown.otherFee || 0) + (c.breakdown.scoutFee || 0) + (c.breakdown.developmentFee || 0) + (c.breakdown.libraryFee || 0) + (c.breakdown.tiffinFee || 0) + (c.breakdown.tuitionFine || 0);
                    row.exam += (c.breakdown.examFeeHalfYearly || 0) + (c.breakdown.examFeeAnnual || 0) + (c.breakdown.examFeePreNirbachoni || 0) + (c.breakdown.examFeeNirbachoni || 0);
                    
                    const monthlyTuition = (c.breakdown.tuitionCurrent || 0) + (c.breakdown.tuitionDue || 0) + (c.breakdown.tuitionAdvance || 0);
                    if (monthlyTuition > 0) {
                        const monthsInDesc = BENGALI_MONTHS.filter(month => c.description.includes(month));
                        if (monthsInDesc.length > 0) {
                            const perMonth = monthlyTuition / monthsInDesc.length;
                            BENGALI_MONTHS.forEach((m, i) => {
                                if (monthsInDesc.includes(m)) {
                                    row.months[i] += perMonth;
                                }
                            });
                        }
                    }
                }
            });
            return row;
        });
    }, [allStudents, selectedYear, selectedClass, collections]);

    const grandTotals = useMemo(() => {
        const totals = { admission: 0, session: 0, months: Array(12).fill(0), exam: 0, other: 0, total: 0 };
        reportData.forEach(row => {
            totals.admission += row.admission;
            totals.session += row.session;
            totals.exam += row.exam;
            totals.other += row.other;
            totals.total += row.total;
            row.months.forEach((val: number, i: number) => totals.months[i] += val);
        });
        return totals;
    }, [reportData]);

    if (isLoading) {
        return (
            <div className="p-12 text-center italic text-muted-foreground">
                <Loader2 className="h-10 w-10 animate-spin mx-auto mb-4 text-primary" /> 
                <span>বিশ্লেষণ করা হচ্ছে...</span>
            </div>
        );
    }

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <div className="flex flex-col sm:flex-row justify-between items-end gap-4 p-5 border-2 border-black/5 rounded-2xl bg-white shadow-sm no-print">
                <div className="space-y-2 w-full sm:w-48">
                    <Label className="font-black text-primary uppercase text-[10px] ml-1">শ্রেণি নির্বাচন করুন</Label>
                    <Select value={selectedClass} onValueChange={setSelectedClass}>
                        <SelectTrigger className="bg-slate-50 border-2 border-black/10 font-black h-11 text-lg"><SelectValue /></SelectTrigger>
                        <SelectContent className="font-kalpurush border-2 border-black">
                            {['6', '7', '8', '9', '10'].map(c => <SelectItem key={c} value={c} className="font-bold">{classNamesMap[c]}</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
                <Button onClick={() => onPrint(reportData)} className="font-black px-12 h-11 shadow-2xl border-2 border-black bg-indigo-600 hover:bg-indigo-700 text-white text-lg uppercase tracking-wider"><Printer className="mr-2 h-5 w-5" /> রিপোর্ট প্রিন্ট করুন</Button>
            </div>

            <Card className="border-[4px] border-black rounded-[32px] overflow-hidden shadow-2xl bg-white">
                <CardHeader className="bg-primary/5 border-b-[3px] border-black no-print p-3 sm:p-6">
                    <CardTitle className="text-base sm:text-xl font-black flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 sm:gap-4 uppercase tracking-tight">
                        <span>শ্রেণিভিত্তিক বার্ষিক আদায় বিবরণী - {toBengaliNumber(selectedYear)} ({classNamesMap[selectedClass]})</span>
                        <Badge variant="outline" className="font-black border-primary text-primary px-3 sm:px-6 h-7 sm:h-8 bg-white shadow-sm shrink-0 text-xs sm:text-sm">মোট শিক্ষার্থী: {toBengaliNumber(reportData.length)} জন</Badge>
                    </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                    <div className="p-4 pb-0 no-print">
                        <TopTableScrollbar targetRef={classwiseTableRef} minScrollWidth={1300} />
                    </div>
                    <div ref={classwiseTableRef} className="table-container !max-h-[500px] border-2 border-black !rounded-none overflow-x-auto touch-pan-x permanent-scroll w-full max-w-full">
                        <table className="border-separate border-spacing-0 w-full min-w-[1300px] caption-bottom text-sm">
                            <TableHeader className="bg-slate-100 sticky top-0 z-30 shadow-sm">
                                <TableRow className="h-12 bg-slate-100">
                                    <TableHead className="border-r-2 border-b-2 border-black font-black text-[11px] sm:text-[13px] text-center w-10 sm:w-14 text-black sticky left-0 z-40 bg-slate-100 uppercase">রোল</TableHead>
                                    <TableHead className="border-r-2 border-b-2 border-black font-black text-[11px] sm:text-[13px] w-[100px] max-w-[100px] sm:w-[150px] sm:max-w-none text-black sticky left-10 sm:left-14 z-40 bg-slate-100 uppercase">শিক্ষার্থীর নাম</TableHead>
                                    <TableHead className="border-r-2 border-b-2 border-black font-black text-[12px] text-center text-black uppercase">ভর্তি ফি</TableHead>
                                    <TableHead className="border-r-2 border-b-2 border-black font-black text-[12px] text-center text-black uppercase">সেশন ফি</TableHead>
                                    {BENGALI_MONTHS.map(m => <TableHead key={m} className="border-r-2 border-b-2 border-black font-black text-[11px] text-center text-black px-1 uppercase">{m}</TableHead>)}
                                    <TableHead className="border-r-2 border-b-2 border-black font-black text-[12px] text-center text-black uppercase">পরীক্ষা ফি</TableHead>
                                    <TableHead className="border-r-2 border-b-2 border-black font-black text-[12px] text-center text-black uppercase">অন্যান্য</TableHead>
                                    <TableHead className="border-b-2 border-black font-black text-[13px] text-right pr-6 text-white bg-blue-900 xl:sticky xl:right-0 z-40 uppercase">মোট আদায়</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {reportData.map((row, i) => (
                                    <TableRow key={i} className="h-10 hover:bg-slate-50 transition-colors">
                                        <TableCell className="border-r-2 border-b-2 border-black text-center font-black text-[11px] sm:text-[13px] sticky left-0 z-20 bg-white w-10 sm:w-14">{toBengaliNumber(row.roll)}</TableCell>
                                        <TableCell className="border-r-2 border-b-2 border-black font-black text-[11px] sm:text-[13px] truncate sticky left-10 sm:left-14 z-20 bg-white px-1.5 sm:px-3 w-[100px] max-w-[100px] sm:w-[150px] sm:max-w-none overflow-hidden text-ellipsis">{row.name}</TableCell>
                                        <TableCell className="border-r-2 border-b-2 border-black text-center text-[12px] font-bold text-slate-800">{row.admission > 0 ? toBengaliNumber(row.admission) : '-'}</TableCell>
                                        <TableCell className="border-r-2 border-b-2 border-black text-center text-[12px] font-bold text-slate-800">{row.session > 0 ? toBengaliNumber(row.session) : '-'}</TableCell>
                                        {row.months.map((val: number, j: number) => (
                                            <TableCell key={j} className="border-r-2 border-b-2 border-black text-center text-[11px] font-bold text-slate-800">{val > 0 ? toBengaliNumber(Math.round(val)) : '-'}</TableCell>
                                        ))}
                                        <TableCell className="border-r-2 border-b-2 border-black text-center text-[12px] font-bold text-slate-800">{row.exam > 0 ? toBengaliNumber(row.exam) : '-'}</TableCell>
                                        <TableCell className="border-r-2 border-b-2 border-black text-center text-[12px] font-bold text-slate-800">{row.other > 0 ? toBengaliNumber(row.other) : '-'}</TableCell>
                                        <TableCell className="text-right pr-6 font-black text-[16px] bg-blue-50 text-blue-900 xl:sticky xl:right-0 z-20 border-l-2 border-b-2 border-black text-xs sm:text-base">{toBengaliNumber(row.total)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                            <TableFooter className="sticky bottom-0 z-30">
                                <TableRow className="h-12 border-t-[3px] border-black bg-slate-200 font-black">
                                    <TableCell colSpan={2} className="text-right pr-4 border-r-2 border-b-2 border-black text-[12px] sm:text-[14px] sticky left-0 z-50 bg-slate-200 uppercase tracking-tighter">সর্বমোট আদায়:</TableCell>
                                    <TableCell className="border-r-2 border-b-2 border-black text-center text-[13px]">{toBengaliNumber(grandTotals.admission)}</TableCell>
                                    <TableCell className="border-r-2 border-b-2 border-black text-center text-[13px]">{toBengaliNumber(grandTotals.session)}</TableCell>
                                    {grandTotals.months.map((val: number, j: number) => <TableCell key={j} className="border-r-2 border-b-2 border-black text-center text-[12px]">{toBengaliNumber(Math.round(val))}</TableCell>)}
                                    <TableCell className="border-r-2 border-b-2 border-black text-center text-[13px]">{toBengaliNumber(grandTotals.exam)}</TableCell>
                                    <TableCell className="border-r-2 border-b-2 border-black text-center text-[13px]">{toBengaliNumber(grandTotals.other)}</TableCell>
                                    <TableCell className="text-right pr-6 text-[18px] sm:text-[22px] bg-blue-950 text-white xl:sticky xl:right-0 z-50 border-l-2 border-b-2 border-black leading-none text-base sm:text-[22px]">{toBengaliNumber(grandTotals.total)} ৳</TableCell>
                                </TableRow>
                            </TableFooter>
                        </table>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}

function MonthlyReportTab({ transactions, selectedYear }: { transactions: Transaction[], selectedYear: string }) {
    const db = useFirestore();
    const { schoolInfo } = useSchoolInfo(); 
    const { availableYears } = useAcademicYear();
    const [reportYear, setReportYear] = useState<string>(selectedYear);
    const [selectedMonth, setSelectedMonth] = useState<string>(new Date().getMonth().toString());
    const [allTransactions, setAllTransactions] = useState<Transaction[]>(transactions);

    useEffect(() => {
        if (selectedYear) {
            setReportYear(selectedYear);
        }
    }, [selectedYear]);

    useEffect(() => {
        if (!db) return;
        const q = collection(db, 'transactions');
        const unsub = onSnapshot(q, (snap) => {
            setAllTransactions(snap.docs.map(transactionFromDoc));
        }, (err) => {
            console.error("Monthly report transactions snapshot error:", err);
        });
        return () => unsub();
    }, [db]);
    
    const reportData = useMemo(() => {
        const monthIndex = parseInt(selectedMonth, 10); 
        const numericYear = parseInt(String(reportYear).replace(/[০-৯]/g, d => "০১২৩৪৫৬৭৮৯".indexOf(d).toString()), 10) || new Date().getFullYear();
        
        let openingCash = 0; 
        let openingBank = 0; 
        const incomeHeads: Record<string, number> = {}; 
        const expenseHeads: Record<string, number> = {};
        
        const isCashToBank = (head: string) => 
            head === 'Cash to Bank' || head === 'ব্যাংকে জমা (Cash to Bank)' || head.includes('Cash to Bank') || (head.includes('ব্যাংক') && head.includes('জমা'));
        const isBankToCash = (head: string) => 
            head === 'Bank to Cash' || head === 'ব্যাংক থেকে উত্তোলন (Bank to Cash)' || head.includes('Bank to Cash') || (head.includes('ব্যাংক') && head.includes('উত্তোলন'));

        const txList = allTransactions.length > 0 ? allTransactions : transactions;

        txList.forEach(t => { 
            let tDate: Date | null = null;
            if (t.date instanceof Date) {
                tDate = t.date;
            } else if ((t.date as any)?.toDate && typeof (t.date as any).toDate === 'function') {
                tDate = (t.date as any).toDate();
            } else if (t.date) {
                tDate = new Date(t.date);
            }
            if (!tDate || isNaN(tDate.getTime())) return;

            const amount = Number(t.amount) || 0; 
            const method = t.method || 'cash';
            const head = t.accountHead || 'অন্যান্য';

            const txYear = tDate.getFullYear();
            const txMonth = tDate.getMonth();

            const isPrior = txYear < numericYear || (txYear === numericYear && txMonth < monthIndex);
            const isCurrentMonth = txYear === numericYear && txMonth === monthIndex;

            if (isPrior) { 
                if (isCashToBank(head)) { 
                    openingCash -= amount; 
                    openingBank += amount; 
                } else if (isBankToCash(head)) { 
                    openingCash += amount; 
                    openingBank -= amount; 
                } else if (t.type === 'income') { 
                    if (method === 'cash') openingCash += amount; 
                    else openingBank += amount; 
                } else { 
                    if (method === 'cash') openingCash -= amount; 
                    else openingBank -= amount; 
                } 
            } else if (isCurrentMonth) { 
                if (isCashToBank(head) || isBankToCash(head)) {
                    return; 
                }
                if (t.type === 'income') {
                    incomeHeads[head] = (incomeHeads[head] || 0) + amount; 
                } else {
                    expenseHeads[head] = (expenseHeads[head] || 0) + amount; 
                }
            } 
        });

        const totalIncome = Object.values(incomeHeads).reduce((a, b) => a + b, 0); 
        const totalExpense = Object.values(expenseHeads).reduce((a, b) => a + b, 0); 
        
        let closingCash = openingCash; 
        let closingBank = openingBank;

        txList.forEach(t => {
            let tDate: Date | null = null;
            if (t.date instanceof Date) {
                tDate = t.date;
            } else if ((t.date as any)?.toDate && typeof (t.date as any).toDate === 'function') {
                tDate = (t.date as any).toDate();
            } else if (t.date) {
                tDate = new Date(t.date);
            }
            if (!tDate || isNaN(tDate.getTime())) return;

            const txYear = tDate.getFullYear();
            const txMonth = tDate.getMonth();

            if (txYear === numericYear && txMonth === monthIndex) {
                const amount = Number(t.amount) || 0; 
                const method = t.method || 'cash'; 
                const head = t.accountHead || 'অন্যান্য';

                if (isCashToBank(head)) { 
                    closingCash -= amount; 
                    closingBank += amount; 
                } else if (isBankToCash(head)) { 
                    closingCash += amount; 
                    closingBank -= amount; 
                } else if (t.type === 'income') { 
                    if (method === 'cash') closingCash += amount; 
                    else closingBank += amount; 
                } else { 
                    if (method === 'cash') closingCash -= amount; 
                    else closingBank -= amount; 
                } 
            }
        });

        return { openingCash, openingBank, incomeHeads, expenseHeads, totalIncome, totalExpense, closingCash, closingBank };
    }, [allTransactions, transactions, selectedMonth, reportYear]);

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <style jsx global>{`
                @media print {
                    @page {
                        size: A4 portrait;
                        margin: 0.5in !important;
                    }
                    html, body {
                        margin: 0 !important;
                        padding: 0 !important;
                        background: #fff !important;
                        width: 100% !important;
                        min-width: 100% !important;
                        max-width: 100% !important;
                        height: auto !important;
                        -webkit-print-color-adjust: exact !important;
                        print-color-adjust: exact !important;
                    }
                    .no-print, header, nav, aside, footer, button {
                        display: none !important;
                    }
                    body * {
                        visibility: hidden;
                    }
                    #monthly-report-printable, #monthly-report-printable * {
                        visibility: visible;
                    }
                    #monthly-report-printable {
                        position: absolute !important;
                        left: 0 !important;
                        top: 0 !important;
                        width: 100% !important;
                        max-width: 100% !important;
                        margin: 0 !important;
                        padding: 0 !important;
                        border: none !important;
                        box-shadow: none !important;
                        border-radius: 0 !important;
                        background: #fff !important;
                    }
                    .report-print-grid {
                        display: grid !important;
                        grid-template-columns: 1fr 1fr !important;
                        gap: 1rem !important;
                    }
                }
            `}</style>
            <div className="flex flex-col sm:flex-row justify-between items-end gap-4 no-print bg-white p-5 rounded-2xl border-2 border-indigo-100 shadow-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1 w-full">
                    <div className="space-y-2">
                        <Label className="font-black text-primary uppercase text-[10px] ml-1">মাস নির্বাচন করুন:</Label>
                        <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                            <SelectTrigger className="h-11 font-black border-2 border-black/10 bg-slate-50 text-lg"><SelectValue /></SelectTrigger>
                            <SelectContent className="font-kalpurush border-2 border-black">
                                {BENGALI_MONTHS.map((m, i) => <SelectItem key={m} value={i.toString()} className="font-bold">{m}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label className="font-black text-primary uppercase text-[10px] ml-1">বছর নির্বাচন করুন:</Label>
                        <Select value={reportYear} onValueChange={setReportYear}>
                            <SelectTrigger className="h-11 font-black border-2 border-black/10 bg-slate-50 text-lg"><SelectValue /></SelectTrigger>
                            <SelectContent className="font-kalpurush border-2 border-black">
                                {(availableYears && availableYears.length > 0 ? availableYears : [reportYear, '2026', '2025', '2024']).map(y => (
                                    <SelectItem key={y} value={y} className="font-bold">{toBengaliNumber(y)}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>
                <Button onClick={() => window.print()} className="font-black px-12 h-11 shadow-2xl border-2 border-black bg-indigo-600 hover:bg-indigo-700 text-white text-lg uppercase tracking-wider shrink-0">
                    <Printer className="mr-2 h-5 w-5" /> রিপোর্ট প্রিন্ট করুন
                </Button>
            </div>

            <div id="monthly-report-printable" className="printable-area bg-white text-black p-10 print:p-0 font-kalpurush border-[3px] border-black print:border-none shadow-2xl print:shadow-none rounded-3xl print:rounded-none overflow-hidden print:overflow-visible print:w-full print:m-0">
                <div className="text-center mb-8 print:mb-3 border-b-4 border-emerald-800 pb-6 print:pb-2">
                    <h1 className="text-4xl print:text-2xl font-black text-emerald-950 mb-1">{schoolInfo.name}</h1>
                    <p className="font-bold text-slate-700 text-lg print:text-xs">{schoolInfo.address}</p>
                    <div className="mt-4 print:mt-1.5 inline-block bg-emerald-50 px-10 print:px-5 py-1.5 print:py-0.5 rounded-full border-2 border-emerald-800">
                        <h2 className="text-2xl print:text-base font-black uppercase tracking-widest">
                            মাসিক আয়-ব্যয় বিবরণী - {BENGALI_MONTHS[parseInt(selectedMonth)]} {toBengaliNumber(reportYear)}
                        </h2>
                    </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-12 print:gap-4 report-print-grid">
                    <div className="space-y-6 print:space-y-3">
                        <h3 className="text-2xl print:text-lg font-black border-b-2 border-emerald-700 pb-2 print:pb-1 text-emerald-800 flex items-center gap-2"><div className="h-6 w-1.5 bg-emerald-600 rounded-full" /> আয় (Incomes)</h3>
                        <Table className="border-2 border-black overflow-hidden rounded-lg">
                            <TableHeader className="bg-slate-100 border-b-2 border-black">
                                <TableRow>
                                    <TableHead className="font-black text-black">বিবরণ</TableHead>
                                    <TableHead className="text-right font-black text-black">পরিমাণ (৳)</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                <TableRow className="bg-emerald-50/50 font-black text-emerald-900 h-10 print:h-8 border-b">
                                    <TableCell>প্রারম্ভিক জের (Opening Balance)</TableCell>
                                    <TableCell className="text-right">{toBengaliNumber(reportData.openingCash + reportData.openingBank)}</TableCell>
                                </TableRow>
                                {Object.entries(reportData.incomeHeads).map(([head, amount]) => (
                                    <TableRow key={head} className="h-10 print:h-8 border-b last:border-0 hover:bg-slate-50 transition-colors">
                                        <TableCell className="pl-6 print:pl-3 font-bold">{head}</TableCell>
                                        <TableCell className="text-right font-black">{toBengaliNumber(amount)}</TableCell>
                                    </TableRow>
                                ))}
                                {Object.entries(reportData.incomeHeads).length === 0 && (
                                    <TableRow className="h-10 print:h-8 border-b text-slate-400 italic">
                                        <TableCell colSpan={2} className="text-center">এই মাসে কোনো আয়ের লেনদেন নেই</TableCell>
                                    </TableRow>
                                )}
                                <TableRow className="bg-emerald-100 font-black text-emerald-950 border-t-2 border-black h-12 print:h-9">
                                    <TableCell className="text-lg print:text-sm">সর্বমোট আয় (জের সহ)</TableCell>
                                    <TableCell className="text-right text-xl print:text-base">{toBengaliNumber(reportData.openingCash + reportData.openingBank + reportData.totalIncome)} ৳</TableCell>
                                </TableRow>
                            </TableBody>
                        </Table>
                    </div>
                    <div className="space-y-6 print:space-y-3">
                        <h3 className="text-2xl print:text-lg font-black border-b-2 border-rose-700 pb-2 print:pb-1 text-rose-800 flex items-center gap-2"><div className="h-6 w-1.5 bg-rose-600 rounded-full" /> ব্যয় (Expenditures)</h3>
                        <Table className="border-2 border-black overflow-hidden rounded-lg">
                            <TableHeader className="bg-slate-100 border-b-2 border-black">
                                <TableRow>
                                    <TableHead className="font-black text-black">বিবরণ</TableHead>
                                    <TableHead className="text-right font-black text-black">পরিমাণ (৳)</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {Object.entries(reportData.expenseHeads).map(([head, amount]) => (
                                    <TableRow key={head} className="h-10 print:h-8 border-b last:border-0 hover:bg-slate-50 transition-colors">
                                        <TableCell className="pl-6 print:pl-3 font-bold">{head}</TableCell>
                                        <TableCell className="text-right font-black">{toBengaliNumber(amount)}</TableCell>
                                    </TableRow>
                                ))}
                                {Object.entries(reportData.expenseHeads).length === 0 && (
                                    <TableRow className="h-10 print:h-8 border-b text-slate-400 italic">
                                        <TableCell colSpan={2} className="text-center">এই মাসে কোনো ব্যয়ের লেনদেন নেই</TableCell>
                                    </TableRow>
                                )}
                                <TableRow className="bg-rose-100 font-black text-rose-950 border-t-2 border-black h-12 print:h-9">
                                    <TableCell className="text-lg print:text-sm">সর্বমোট ব্যয়</TableCell>
                                    <TableCell className="text-right text-xl print:text-base">{toBengaliNumber(reportData.totalExpense)} ৳</TableCell>
                                </TableRow>
                                <TableRow className="bg-slate-50 font-black border-t-2 border-black h-12 print:h-9 text-slate-900">
                                    <TableCell className="text-lg print:text-sm">সমাপনী জের (Closing):</TableCell>
                                    <TableCell className="text-right text-xl print:text-base">{toBengaliNumber(reportData.closingCash + reportData.closingBank)} ৳</TableCell>
                                </TableRow>
                                <TableRow className="text-[11px] print:text-[10px] italic text-muted-foreground bg-slate-100/50">
                                    <TableCell className="pl-8 print:pl-4">- হাতে নগদ (Cash): {toBengaliNumber(reportData.closingCash)} ৳</TableCell>
                                    <TableCell className="text-right pr-6 print:pr-3">- ব্যাংকে (Bank): {toBengaliNumber(reportData.closingBank)} ৳</TableCell>
                                </TableRow>
                            </TableBody>
                        </Table>
                    </div>
                </div>
                <div className="mt-20 print:mt-8 flex justify-between px-10 print:px-0">
                    <div className="text-center w-56 print:w-36 border-t-2 border-black pt-1.5 font-black text-lg print:text-xs">ক্যাশিয়ার / হিসাবরক্ষক</div>
                    <div className="text-center w-56 print:w-36 border-t-2 border-black pt-1.5 font-black text-lg print:text-xs">অডিটর / কমিটির স্বাক্ষর</div>
                    <div className="text-center w-56 print:w-36 border-t-2 border-black pt-1.5 font-black text-lg print:text-xs">প্রধান শিক্ষকের স্বাক্ষর</div>
                </div>
            </div>
        </div>
    );
}

function NewTransactionTab({ onTransactionAdded, initialType = 'income' }: { onTransactionAdded: () => void, initialType?: TransactionType }) {
    const { toast } = useToast(); const db = useFirestore(); const { user } = useAuth(); const { selectedYear } = useAcademicYear(); const [date, setDate] = useState<Date | undefined>(new Date()); const [type, setType] = useState<TransactionType>(initialType); const [method, setMethod] = useState<PaymentMethod>('cash'); const [accountHead, setAccountHead] = useState(''); const [description, setDescription] = useState(''); const [amount, setAmount] = useState<number | ''>(''); const [voucherNo, setVoucherNo] = useState(''); const [checkNo, setCheckNo] = useState(''); const incomeHeads = ['Tuition Fee', 'Exam Fee', 'Admission Fee', 'Session Fee', 'Donation', 'Bank to Cash', 'Other']; const expenseHeads = ['Staff Salary', 'Electricity & Utility', 'Stationery', 'Repair & Maintenance', 'Entertainment', 'Cash to Bank', 'Other'];
    useEffect(() => { setType(initialType); setAccountHead(''); }, [initialType]);
    
    const handleSubmit = async (e: React.FormEvent) => { e.preventDefault(); if (!db || !user?.uid || !date || !type || !accountHead || !amount || amount <= 0) { toast({ variant: 'destructive', title: 'অনুগ্রহ করে সকল তথ্য পূরণ করুন।' }); return; } const newTransaction: NewTransactionData = { date, type, method, accountHead, description, amount: Number(amount), academicYear: selectedYear, voucherNo: type === 'expense' ? voucherNo : undefined, checkNo: method === 'bank' ? checkNo : undefined }; 
        addTransaction(db, newTransaction).then(() => {
            toast({ title: 'লেনদেন সফলভাবে যোগ হয়েছে।' }); setAccountHead(''); setDescription(''); setAmount(''); setVoucherNo(''); setCheckNo(''); onTransactionAdded();
        }).catch((error) => { errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'transactions', operation: 'create' })); });
    };

    return (
        <Card className={cn("border-[4px] rounded-[32px] shadow-2xl animate-in fade-in duration-500 overflow-hidden bg-white", type === 'income' ? "border-emerald-600" : "border-rose-600")}><CardHeader className={cn("p-6 border-b-[3px] border-black", type === 'income' ? "bg-emerald-50" : "bg-rose-50")}><CardTitle className="flex items-center gap-3 text-2xl font-black text-slate-800">{type === 'income' ? <PlusCircle className="text-emerald-600 h-8 w-8" /> : <MinusCircle className="text-rose-600 h-8 w-8" />}নতুন {type === 'income' ? 'আয় (Income)' : 'ব্যয় (Expense)'} এন্ট্রি করুন</CardTitle></CardHeader><CardContent className="p-8"><form onSubmit={handleSubmit} className="space-y-8"><div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8"><div className="space-y-2"><Label className="text-xs font-black uppercase text-primary tracking-widest ml-1">তারিখ</Label><DatePicker value={date} onChange={setDate} /></div><div className="space-y-2"><Label className="text-xs font-black uppercase text-primary tracking-widest ml-1">লেনদেনের ধরণ</Label><RadioGroup value={type} onValueChange={(v) => { setType(v as TransactionType); setAccountHead(''); }} className="flex items-center space-x-8 pt-3"><div className="flex items-center space-x-3"><RadioGroupItem value="income" id="inc" className="h-5 w-5" /><Label htmlFor="inc" className="font-black text-lg text-emerald-800 cursor-pointer">আয়</Label></div><div className="flex items-center space-x-3"><RadioGroupItem value="expense" id="exp" className="h-5 w-5" /><Label htmlFor="exp" className="font-black text-lg text-rose-800 cursor-pointer">ব্যয়</Label></div></RadioGroup></div><div className="space-y-2"><Label className="text-xs font-black uppercase text-primary tracking-widest ml-1">পেমেন্ট পদ্ধতি</Label><RadioGroup value={method} onValueChange={(v) => setMethod(v as PaymentMethod)} className="flex items-center space-x-8 pt-3"><div className="flex items-center space-x-3"><RadioGroupItem value="cash" id="m-cash" className="h-5 w-5" /><Label htmlFor="m-cash" className="font-black text-lg cursor-pointer">নগদ</Label></div><div className="flex items-center space-x-3"><RadioGroupItem value="bank" id="m-bank" className="h-5 w-5" /><Label htmlFor="m-bank" className="font-black text-lg cursor-pointer">ব্যাংক</Label></div></RadioGroup></div><div className="space-y-2"><Label className="text-xs font-black uppercase text-primary tracking-widest ml-1">খাত (Account Head)</Label><Select value={accountHead} onValueChange={setAccountHead}><SelectTrigger className="bg-slate-50 border-2 font-black h-12 text-lg"><SelectValue placeholder="খাত নির্বাচন করুন" /></SelectTrigger><SelectContent className="font-kalpurush border-2 border-black">{(type === 'income' ? incomeHeads : expenseHeads).map(head => <SelectItem key={head} value={head} className="font-bold">{head}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label className="text-xs font-black uppercase text-primary tracking-widest ml-1">টাকার পরিমাণ</Label><Input type="number" value={amount} onChange={e => setAmount(e.target.value === '' ? '' : Number(e.target.value))} required className="h-12 text-2xl font-black border-2 focus:ring-4 focus:ring-primary/10 transition-all" /></div><div className="space-y-2"><Label className="text-xs font-black uppercase text-primary tracking-widest ml-1">বিস্তারিত বিবরণ (Description)</Label><Input value={description} onChange={e => setDescription(e.target.value)} placeholder="লেনদেনের বিবরণ লিখুন..." className="h-12 border-2 font-bold" /></div></div><div className="flex justify-end pt-6 border-t-[3px] border-black"><Button type="submit" size="lg" className={cn("px-20 h-16 text-xl font-black shadow-2xl transition-all active:scale-95 border-b-[6px] border-black/20 hover:border-b-[2px] hover:translate-y-[4px]", type === 'income' ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700")}>লেনদেন সেভ করুন</Button></div></form></CardContent></Card>
    );
}

function CashbookTab({ transactions, isLoading, refetch }: { transactions: Transaction[], isLoading: boolean, refetch: () => void }) {
    const db = useFirestore(); const { toast } = useToast(); const { user, hasPermission } = useAuth(); const isAdmin = user?.role === 'admin'; const canDeleteTransaction = hasPermission('special:edit-transaction') || isAdmin; const [selectedMonth, setSelectedMonth] = useState<string>('all');
    const cashbookData = useMemo(() => { let balance = 0; const sorted = [...transactions].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()); const calculated = sorted.map(tx => { if (tx.accountHead === 'ব্যাংকে জমা (Cash to Bank)') balance -= tx.amount; else if (tx.accountHead === 'ব্যাংক থেকে উত্তোলন (Bank to Cash)') balance += tx.amount; else if (tx.type === 'income') balance += tx.amount; else balance -= tx.amount; return { ...tx, balance }; }); if (selectedMonth === 'all') return calculated; return calculated.filter(tx => new Date(tx.date).getMonth().toString() === selectedMonth); }, [transactions, selectedMonth]);
    
    const handleDelete = async (id: string) => { 
        if(!db || !canDeleteTransaction) return; 
        deleteTransaction(db, id).then(() => {
            toast({ title: 'লেনদেন মুছে ফেলা হয়েছে।' }); refetch();
        }).catch((error) => { errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'transactions', operation: 'delete' })); });
    };

    return (
        <Card className="border-none shadow-none animate-in fade-in duration-500"><CardHeader className="px-0 pt-0"><div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4"><CardTitle className="text-2xl font-black text-slate-800 flex items-center gap-2"><BookOpen className="h-7 w-7 text-primary" /> ক্যাশবুক রেজিস্টার</CardTitle><div className="flex items-center gap-3 bg-white p-2 rounded-2xl border-2 border-black shadow-sm"><Label className="font-black text-xs uppercase text-slate-500">মাস নির্বাচন:</Label><Select value={selectedMonth} onValueChange={setSelectedMonth}><SelectTrigger className="w-44 bg-slate-50 h-10 text-base font-black border-none focus:ring-0"><SelectValue placeholder="সকল মাস" /></SelectTrigger><SelectContent className="font-kalpurush border-2 border-black"><SelectItem value="all" className="font-bold">সকল মাস</SelectItem>{BENGALI_MONTHS.map((m, i) => (<SelectItem key={m} value={i.toString()} className="font-bold">{m}</SelectItem>))}</SelectContent></Select></div></div></CardHeader><CardContent className="px-0 pt-6"><div className="table-container shadow-2xl border-[4px] border-black rounded-[32px] overflow-hidden"><Table className="min-w-[1000px]"><TableHeader className="bg-slate-800 text-white sticky top-0 z-10"><TableRow className="h-14 border-b-[3px] border-black"><TableHead className="text-white font-black pl-6">তারিখ</TableHead><TableHead className="text-white font-black">বিবরণ</TableHead><TableHead className="text-center text-white font-black">পদ্ধতি</TableHead><TableHead className="text-center text-white font-black">ভাউচার/চেক</TableHead><TableHead className="text-right text-emerald-400 font-black">আয়</TableHead><TableHead className="text-right text-rose-400 font-black">ব্যয়</TableHead><TableHead className="text-right text-white font-black pr-6">ব্য্যালেন্স</TableHead><TableHead className="text-right text-white font-black pr-6">কার্যক্রম</TableHead></TableRow></TableHeader><TableBody>{isLoading ? (<TableRow><TableCell colSpan={8} className="text-center py-24 italic">লোড হচ্ছে...</TableCell></TableRow>) : cashbookData.length === 0 ? (<TableRow><TableCell colSpan={8} className="text-center py-24 italic font-bold text-muted-foreground">কোনো লেনদেন পাওয়া যায়নি।</TableCell></TableRow>) : ([...cashbookData].reverse().map(tx => (<TableRow key={tx.id} className="h-14 hover:bg-slate-50 transition-colors border-b-2 border-slate-100 last:border-0"><TableCell className="whitespace-nowrap font-bold text-slate-600 pl-6">{format(new Date(tx.date), 'PP', { locale: bn })}</TableCell><TableCell><p className="font-black text-sm text-slate-800">{tx.accountHead}</p><p className="text-[10px] font-bold text-muted-foreground truncate max-w-[250px]">{tx.description}</p></TableCell><TableCell className="text-center"><Badge variant="outline" className={cn("text-[9px] font-black uppercase h-5 px-2", tx.method === 'bank' ? "text-blue-700 bg-blue-50 border-blue-200" : "text-amber-700 bg-amber-50 border-amber-200")}>{tx.method === 'bank' ? 'Bank' : 'Cash'}</Badge></TableCell><TableCell className="text-center"><div className="flex flex-col gap-1 items-center">{tx.voucherNo && <Badge className="text-[8px] bg-rose-50 text-rose-600 font-black border-rose-100">V: {tx.voucherNo}</Badge>}{tx.checkNo && <Badge className="text-[8px] bg-blue-50 text-blue-600 font-black border-blue-100">C: {tx.checkNo}</Badge>}</div></TableCell><TableCell className="text-right text-emerald-700 font-black text-lg">{tx.type === 'income' ? toBengaliNumber(tx.amount) : '-'}</TableCell><TableCell className="text-right text-rose-700 font-black text-lg">{tx.type === 'expense' ? toBengaliNumber(tx.amount) : '-'}</TableCell><TableCell className="text-right font-black text-slate-900 text-xl pr-6">{toBengaliNumber(tx.balance)} ৳</TableCell><TableCell className="text-right pr-6"><div className="flex justify-end gap-1">{canDeleteTransaction && (<AlertDialog><AlertDialogTrigger asChild><Button variant="ghost" size="icon" disabled={!!tx.feeCollectionId && !isAdmin} className="h-9 w-9 text-rose-300 hover:text-rose-600 hover:bg-rose-50 transition-colors"><Trash2 className="h-5 w-5" /></Button></AlertDialogTrigger><AlertDialogContent className="font-kalpurush"><AlertDialogHeader><AlertDialogTitle className="text-2xl font-black text-rose-700">লেনদেনটি মুছে ফেলতে চান?</AlertDialogTitle><AlertDialogDescription className="font-bold">সতর্কতা: এটি ক্যাশবুক এবং স্টুডেন্ট ব্যালেন্স উভয়কেই প্রভাবিত করতে পারে।</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel className="font-bold">না, বাতিল</AlertDialogCancel><AlertDialogAction onClick={() => handleDelete(tx.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90 font-black h-12 px-10">হ্যাঁ, মুছুন</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>)}</div></TableCell></TableRow>)))}</TableBody></Table></div></CardContent></Card>
    );
}

function LedgerTab({ transactions, isLoading }: { transactions: Transaction[], isLoading: boolean }) {
    const [selectedMonth, setSelectedMonth] = useState<string>('all');
    const ledgerData = useMemo(() => { const grouped: Record<string, { income: number, expense: number, items: Transaction[] }> = {}; const filtered = selectedMonth === 'all' ? transactions : transactions.filter(tx => new Date(tx.date).getMonth().toString() === selectedMonth); filtered.forEach(tx => { if (!grouped[tx.accountHead]) grouped[tx.accountHead] = { income: 0, expense: 0, items: [] }; if (tx.type === 'income') grouped[tx.accountHead].income += tx.amount; else grouped[tx.accountHead].expense += tx.amount; grouped[tx.accountHead].items.push(tx); }); return grouped; }, [transactions, selectedMonth]);
    return (<Card className="border-none shadow-none animate-in fade-in duration-500"><CardHeader className="px-0 pt-0"><div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4"><CardTitle className="text-2xl font-black text-slate-800 flex items-center gap-2"><LayoutGrid className="h-7 w-7 text-primary" /> খতিয়ান (Ledger) মডিউল</CardTitle><div className="flex items-center gap-3 bg-white p-2 rounded-2xl border-2 border-black shadow-sm"><Label className="font-black text-xs uppercase text-slate-500">মাস নির্বাচন:</Label><Select value={selectedMonth} onValueChange={setSelectedMonth}><SelectTrigger className="w-44 bg-slate-50 h-10 text-base font-black border-none focus:ring-0"><SelectValue placeholder="সকল মাস" /></SelectTrigger><SelectContent className="font-kalpurush border-2 border-black"><SelectItem value="all" className="font-bold">সকল মাস</SelectItem>{BENGALI_MONTHS.map((m, i) => (<SelectItem key={m} value={i.toString()} className="font-bold">{m}</SelectItem>))}</SelectContent></Select></div></div></CardHeader><CardContent className="px-0 pt-6">{isLoading ? <div className="p-24 text-center italic font-bold">লোড হচ্ছে...</div> : Object.keys(ledgerData).length === 0 ? <div className="p-24 text-center border-4 border-dashed rounded-[32px] opacity-30 font-black text-xl italic text-slate-400">বর্তমানে কোনো খতিয়ান ডাটা নেই।</div> : (<Accordion type="multiple" className="w-full space-y-4">{Object.entries(ledgerData).map(([head, data]) => (<AccordionItem value={head} key={head} className="border-[3px] border-black rounded-[24px] px-6 bg-white shadow-xl overflow-hidden"><AccordionTrigger className="hover:no-underline font-black text-xl py-6 group"><div className="flex flex-col sm:flex-row justify-between w-full pr-8 text-left gap-4"><div className="flex items-center gap-3"><div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary group-hover:bg-primary group-hover:text-white transition-all"><FileText className="w-6 h-6" /></div><span>{head}</span></div><div className="flex wrap gap-3"><Badge variant="outline" className="text-emerald-700 bg-emerald-50 border-emerald-200 font-black h-8 px-5 shadow-sm">আয়: {toBengaliNumber(data.income)} ৳</Badge><Badge variant="outline" className="text-rose-700 bg-rose-50 border-rose-200 font-black h-8 px-5 shadow-sm">ব্যয়: {toBengaliNumber(data.expense)} ৳</Badge></div></div></AccordionTrigger><AccordionContent className="pt-2 p-0"><div className="table-container !max-h-[400px] border-t-2 border-black border-dashed"><Table><TableHeader className="bg-slate-50 border-b-2 border-black"><TableRow className="h-12"><TableHead className="font-black text-slate-800">তারিখ</TableHead><TableHead className="font-black text-slate-800">বিবরণ (Description)</TableHead><TableHead className="text-right font-black text-emerald-800">আয় (+)</TableHead><TableHead className="text-right font-black text-rose-800 pr-8">ব্যয় (-)</TableHead></TableRow></TableHeader><TableBody>{data.items.sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime()).map(tx => (<TableRow key={tx.id} className="h-12 hover:bg-slate-50 transition-colors"><TableCell className="font-bold text-xs text-slate-600">{format(new Date(tx.date), 'PP', { locale: bn })}</TableCell><TableCell className="text-[11px] font-bold text-slate-700">{tx.description || '-'}</TableCell><TableCell className="text-right font-black text-emerald-600 text-base">{tx.type === 'income' ? toBengaliNumber(tx.amount) : '-'}</TableCell><TableCell className="text-right font-black text-rose-600 text-base pr-8">{tx.type === 'expense' ? toBengaliNumber(tx.amount) : '-'}</TableCell></TableRow>))}</TableBody></Table></div></AccordionContent></AccordionItem>))}</Accordion>)}</CardContent></Card>);
}

// --- Helper Functions ---

function toBengaliNumber(str: string | number | undefined | null) { if (!str && str !== 0) return ''; const bengaliDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯']; return String(str).replace(/[0-9]/g, (w) => bengaliDigits[parseInt(w, 10)]); }

// --- Main Page Component ---

import { PermissionNotice } from '@/components/PermissionNotice';
export default function AccountsPage() {
  const [isClient, setIsClient] = useState(false); const db = useFirestore(); const { user, hasPermission, hasAnyPermission } = useAuth(); const { selectedYear } = useAcademicYear(); const { schoolInfo } = useSchoolInfo(); const [transactions, setTransactions] = useState<Transaction[]>([]); const [allStudents, setAllStudents] = useState<Student[]>([]); const [isLoading, setIsLoading] = useState(true); const [isLoadingStudents, setIsLoadingStudents] = useState(true); const [activeSection, setActiveSection] = useState("dashboard"); const [pendingEntryType, setPendingEntryType] = useState<TransactionType>('income');
  
  const [activePrintReport, setActivePrintReport] = useState<AccountsPrintType>(null);
  const [potentialPrintParams, setPotentialPrintParams] = useState<{ cls: string } | null>(null);
  const [annualReportPrintData, setAnnualReportPrintData] = useState<any[]>([]);
  
  // Branch mode: 'academic' (default) vs 'prep_batch' (প্রস্তুতি ব্যাচ)
  const [accountBranch, setAccountBranch] = useState<'academic' | 'prep_batch'>('academic');
  const [prepCollections, setPrepCollections] = useState<PrepBatchCollectionRecord[]>([]);

  // States for individual collection printing
  const [printingCollection, setPrintingCollection] = useState<FeeCollection | null>(null);
  const [printingStudent, setPrintingStudent] = useState<Student | null>(null);

  const fetchTransactions = useCallback(async () => { if (!db || !user?.uid) return; setIsLoading(true); const fetched = await getTransactions(db, selectedYear); setTransactions(fetched); setIsLoading(false); }, [db, user?.uid, selectedYear]);
  const fetchStudents = useCallback(() => { if (!db || !user?.uid) return; setIsLoadingStudents(true); const q = query(collection(db, 'students'), where('academicYear', '==', selectedYear)); const unsubscribe = onSnapshot(q, (snap) => { setAllStudents(snap.docs.map(studentFromDoc)); setIsLoadingStudents(false); }, (error) => { 
    if (error.code === 'permission-denied') {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'students', operation: 'list' })); 
    }
    setIsLoadingStudents(false); 
  }); return unsubscribe; }, [db, user?.uid, selectedYear]);

  // Real-time listener for preparation batch collections
  const fetchPrepCollections = useCallback(() => {
    if (!db || !user?.uid) return;
    const qPrep = query(collection(db, 'prepBatchCollections'), where('academicYear', '==', selectedYear));
    const unsub = onSnapshot(qPrep, (snap) => {
      const records: PrepBatchCollectionRecord[] = snap.docs.map((d) => {
        const data = d.data();
        let pDate = new Date();
        if (data.paymentDate?.toDate) pDate = data.paymentDate.toDate();
        else if (data.paymentDate) pDate = new Date(data.paymentDate);
        return {
          id: d.id,
          ...data,
          paymentDate: pDate
        } as PrepBatchCollectionRecord;
      });
      // Sort newest first
      records.sort((a, b) => new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime());
      setPrepCollections(records);
    }, (error) => {
      console.warn('Prep batch collections fetch notice:', error);
    });
    return unsub;
  }, [db, user?.uid, selectedYear]);

  useEffect(() => { 
    setIsClient(true); 
    if (!db || !user?.uid) return;
    setIsLoading(true);
    const qTx = query(collection(db, 'transactions'), where('academicYear', '==', selectedYear));
    const unsubTx = onSnapshot(qTx, (snap) => {
        setTransactions(snap.docs.map(transactionFromDoc));
        setIsLoading(false);
    }, (error) => {
        if (error.code === 'permission-denied') {
            errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'transactions', operation: 'list' }));
        }
        setIsLoading(false);
    });
    const unsubStudents = fetchStudents(); 
    const unsubPrep = fetchPrepCollections();
    return () => {
        unsubTx();
        unsubStudents?.();
        unsubPrep?.();
    }; 
  }, [db, user?.uid, selectedYear, fetchStudents, fetchPrepCollections]);
  
  const sidebarItems = useMemo(() => { 
      if (!hasPermission('view:accounts')) return [];
      // If Preparation Batch branch is selected
      if (accountBranch === 'prep_batch') {
        const prepItems: any[] = [];
        if (hasAnyPermission(['view:prep-batch-accounts', 'manage:prep-batch-accounts'])) {
          prepItems.push(
            { id: 'prep-dashboard', label: 'প্রস্তুতি ড্যাশবোর্ড', icon: LayoutDashboard, color: 'text-purple-600 bg-purple-50' },
            { id: 'prep-fee-setup', label: 'প্রস্তুতি ফি সেটআপ', icon: Settings2, color: 'text-indigo-600 bg-indigo-50' },
            { id: 'prep-collection', label: 'ফি আদায়', icon: Banknote, color: 'text-emerald-600 bg-emerald-50' },
            { id: 'prep-defaulters', label: 'প্রস্তুতি বকেয়া তালিকা', icon: AlertCircle, color: 'text-rose-600 bg-rose-50' },
            { id: 'prep-report', label: 'প্রস্তুতি আদায় রিপোর্ট', icon: ListChecks, color: 'text-violet-600 bg-violet-50' }
          );
        }
        if (hasPermission('view:accounts-phonebook')) {
          prepItems.push({ id: 'phone-book', label: 'ফোন বুক', icon: Smartphone, color: 'text-sky-600 bg-sky-50' });
        }
        return prepItems;
      }

      // Academic branch
      const items: any[] = [];
      if (hasPermission('view:accounts-dashboard')) items.push({ id: 'dashboard', label: 'ড্যাশবোর্ড', icon: LayoutDashboard, color: 'text-indigo-600 bg-indigo-50' }); 
      if (hasAnyPermission(['view:fee-setup', 'manage:fee-setup'])) items.push({ id: 'fee-setup', label: 'ফি সেটআপ', icon: Settings2, color: 'text-blue-600 bg-blue-50' }); 
      if (hasAnyPermission(['view:collect-fees', 'collect:fees'])) { items.push({ id: 'fee-collection', label: 'বেতন আদায়', icon: Banknote, color: 'text-emerald-600 bg-emerald-50' }); items.push({ id: 'defaulters', label: 'বকেয়া তালিকা', icon: AlertCircle, color: 'text-rose-600 bg-rose-50' }); } 
      if (hasPermission('view:collection-report')) { items.push({ id: 'collection-report', label: 'আদায় রিপোর্ট', icon: ListChecks, color: 'text-violet-600 bg-violet-50' }); items.push({ id: 'income-comparison', label: 'সম্ভাব্য পাওনা বনাম আদায়', icon: BarChart3, color: 'text-amber-600 bg-amber-50' }); items.push({ id: 'classwise-annual-report', label: 'শ্রেণিভিত্তিক বার্ষিক আদায়', icon: TableIcon, color: 'text-emerald-600 bg-emerald-50' }); } 
      if (hasPermission('view:expense-report')) items.push({ id: 'expense-report', label: 'ব্যয় রিপোর্ট', icon: Receipt, color: 'text-rose-600 bg-rose-50' }); 
      if (hasPermission('view:cashbook-ledger')) { items.push({ id: 'cashbook', label: 'ক্যাশবুক', icon: BookOpen, color: 'text-blue-600 bg-blue-50' }); items.push({ id: 'ledger', label: 'খতিয়ান (লেজার)', icon: LayoutGrid, color: 'text-amber-600 bg-amber-50' }); } 
      if (hasPermission('view:accounts-monthly-report')) items.push({ id: 'monthly-report', label: 'মাসিক রিপোর্ট', icon: FileBarChart, color: 'text-emerald-600 bg-emerald-50' }); 
      if (hasAnyPermission(['view:transactions', 'manage:transactions'])) items.push({ id: 'new-transaction', label: 'আয়/ব্যয় এন্ট্রি', icon: PlusCircle, color: 'text-primary bg-primary/10' }); 
      
      // Phone book
      if (hasPermission('view:accounts-phonebook')) items.push({ id: 'phone-book', label: 'ফোন বুক', icon: Smartphone, color: 'text-sky-600 bg-sky-50' });
      return items; 
  }, [accountBranch, hasPermission, hasAnyPermission]);

  useEffect(() => {
    if (sidebarItems.length > 0 && !sidebarItems.some(i => i.id === activeSection)) {
      setActiveSection(sidebarItems[0].id);
    }
  }, [sidebarItems, activeSection]);
  
  const handlePrintPotentialReport = (cls: string) => {
    setPotentialPrintParams({ cls });
    setActivePrintReport('annual-potential');
    setTimeout(() => {
        window.print();
        setActivePrintReport(null);
    }, 3000);
  };

  const handlePrintAnnualReport = (data: any[]) => {
      setAnnualReportPrintData(data);
      setActivePrintReport('annual-collection');
      setTimeout(() => {
          window.print();
          setActivePrintReport(null);
      }, 3000);
  };

  const handlePrintFeeSetup = () => {
      setActivePrintReport('fee-setup');
      setTimeout(() => {
          window.print();
          setActivePrintReport(null);
      }, 500);
  };

  const handleReceiptPrint = (c: FeeCollection, s: Student) => {
    setPrintingCollection(c);
    setPrintingStudent(s);
    setTimeout(() => {
        window.print();
        setPrintingCollection(null);
        setPrintingStudent(null);
    }, 300);
  };

  if (!isClient) return null;

  if (!hasPermission('view:accounts')) {
    return <PermissionNotice title="হিসাব ও ফি শাখা দেখার অনুমতি নেই" />;
  }

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#F6F7F9] font-kalpurush">
      {/* Global print style: hides everything except the active printable area */}
      <style jsx global>{`
        @media print {
          @page { size: A4 portrait; margin: 10mm 12mm 10mm 12mm; }
          html, body {
            margin: 0 !important; padding: 0 !important;
            background: #fff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          /* Hide everything by default */
          body * { visibility: hidden !important; }
          /* Show only printable content */
          .printable-area, .printable-area * { visibility: visible !important; }
          .printable-area {
            position: absolute !important;
            left: 0 !important; top: 0 !important;
            width: 100% !important;
            margin: 0 !important; padding: 0 !important;
            border: none !important;
            box-shadow: none !important;
            background: #fff !important;
          }
          .no-print { display: none !important; }
        }
      `}</style>
      <main className={cn("flex-1 p-1 sm:p-4 md:p-6 lg:p-10 gap-4 sm:gap-8 pb-[250px]", (activePrintReport || activeSection === 'print' || !!printingCollection) && "no-print")}>
        <div className="max-w-[1600px] mx-auto flex flex-col md:flex-row gap-4 sm:gap-8">
            <aside className="w-full md:w-64 shrink-0 space-y-3 no-print bg-white md:bg-transparent p-2 sm:p-3 md:p-0 border-b md:border-0 sticky top-14 sm:top-20 md:top-28 self-start z-20">
              <div className="hidden md:flex items-center justify-between px-2 mb-1">
                <h2 className="text-2xl font-black text-slate-900 tracking-tight">হিসাব শাখা</h2>
                <Badge variant="outline" className="font-bold text-[10px] bg-white text-slate-600 border-slate-300">
                  {toBengaliNumber(selectedYear)}
                </Badge>
              </div>

              {/* Branch Toggle: Academic vs Prep Batch */}
              <div className="bg-slate-200/80 p-1 rounded-2xl flex items-center gap-1 shadow-inner border border-slate-300/60">
                <button
                  type="button"
                  onClick={() => {
                    setAccountBranch('academic');
                    setActiveSection('dashboard');
                  }}
                  className={cn(
                    "flex-1 py-2 px-2 rounded-xl text-xs font-black transition-all duration-200 flex items-center justify-center gap-1.5 shadow-sm",
                    accountBranch === 'academic'
                      ? "bg-white text-primary shadow-md border-b-2 border-primary"
                      : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
                  )}
                >
                  <GraduationCap className="h-4 w-4" />
                  <span>একাডেমিক</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAccountBranch('prep_batch');
                    setActiveSection('prep-dashboard');
                  }}
                  className={cn(
                    "flex-1 py-2 px-2 rounded-xl text-xs font-black transition-all duration-200 flex items-center justify-center gap-1.5 shadow-sm",
                    accountBranch === 'prep_batch'
                      ? "bg-purple-700 text-white shadow-md border-b-2 border-purple-900"
                      : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
                  )}
                >
                  <Sparkles className="h-4 w-4" />
                  <span>প্রস্তুতি ব্যাচ</span>
                </button>
              </div>

              {/* Navigation Items */}
              <div className="flex flex-row md:flex-col overflow-x-auto md:overflow-x-visible pb-2 md:pb-0 gap-1 sm:gap-1.5 scrollbar-none">
                {sidebarItems.map(item => (
                  <button 
                    key={item.id} 
                    onClick={() => setActiveSection(item.id)} 
                    className={cn(
                      "flex items-center gap-2 sm:gap-3 px-3 py-2 sm:px-4 sm:py-3 rounded-xl transition-all duration-300 font-black whitespace-nowrap min-w-fit border-2 text-xs sm:text-sm", 
                      activeSection === item.id 
                        ? "bg-white border-primary border-b-4 shadow-xl text-primary scale-105 -translate-y-0.5" 
                        : "bg-slate-50/50 border-slate-200 border-b-2 text-muted-foreground hover:bg-white hover:border-primary/30"
                    )}
                  > 
                    <div className={cn("p-1.5 rounded-lg shrink-0", activeSection === item.id ? item.color : "bg-muted")}> 
                      <item.icon className="h-4 w-4" /> 
                    </div> 
                    <span className="text-xs sm:text-sm font-black">{item.label}</span> 
                    {activeSection === item.id && <ChevronRight className="ml-auto h-4 w-4 hidden md:block" />}
                  </button>
                ))}
              </div>
            </aside>

            <div className="flex-1 min-w-0 bg-white md:rounded-[32px] shadow-2xl md:border-[1px] border-slate-200/50 overflow-hidden min-h-[700px] flex flex-col transition-all duration-500 animate-in fade-in slide-in-from-right-4">
              <div className="p-2 sm:p-6 lg:p-8 flex-1">
                {isLoadingStudents && allStudents.length === 0 ? (
                  <div className="space-y-4">
                    <Skeleton className="h-12 w-full" />
                    <Skeleton className="h-64 w-full" />
                  </div>
                ) : (
                  <>
                    <div className="mb-6 border-b pb-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 no-print">
                      <div>
                        <div className="flex items-center gap-2">
                          <Badge className={cn(
                            "text-xs font-black px-2.5 py-0.5 shadow-sm",
                            accountBranch === 'academic' ? "bg-primary text-white" : "bg-purple-700 text-white"
                          )}>
                            {accountBranch === 'academic' ? 'একাডেমিক শাখা' : 'প্রস্তুতি ব্যাচ শাখা'}
                          </Badge>
                          <h2 className="text-2xl font-black text-slate-800">
                            {sidebarItems.find(i => i.id === activeSection)?.label || 'হিসাব ড্যাশবোর্ড'}
                          </h2>
                        </div>
                        <p className="text-xs font-bold text-muted-foreground mt-1">
                          শিক্ষাবর্ষ: {toBengaliNumber(selectedYear)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link href="/fee-due-report">
                          <Button className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs h-9 shadow-md">
                            <CreditCard className="h-4 w-4 mr-1.5" /> কেন্দ্রীয় ফি বকেয়া ও আদায় রিপোর্ট
                          </Button>
                        </Link>
                      </div>
                    </div>

                    {/* ACADEMIC BRANCH TABS */}
                    {activeSection === 'dashboard' && <AccountsDashboardTab transactions={transactions} isLoading={isLoading} onActionClick={(t) => { setPendingEntryType(t); setActiveSection('new-transaction'); }} />}
                    {activeSection === 'fee-setup' && <FeeSetupTab allStudents={allStudents} selectedYear={selectedYear} onPrint={handlePrintFeeSetup} />}
                    {activeSection === 'fee-collection' && <FeeCollectionTab studentsForYear={allStudents.filter(s => s.academicYear === selectedYear)} isLoading={isLoadingStudents} onFeeCollected={fetchTransactions} />}
                    {activeSection === 'defaulters' && <DefaultersTab allStudents={allStudents} selectedYear={selectedYear} />}
                    {activeSection === 'collection-report' && <CollectionReportTab allStudents={allStudents} onDeleteSuccess={fetchTransactions} onPrintReceipt={handleReceiptPrint} />}
                    {activeSection === 'income-comparison' && <IncomeComparisonTab allStudents={allStudents} selectedYear={selectedYear} onPrintPotentialReport={handlePrintPotentialReport} />}
                    {activeSection === 'classwise-annual-report' && <ClasswiseAnnualReportTab allStudents={allStudents} selectedYear={selectedYear} onPrint={handlePrintAnnualReport} />}
                    {activeSection === 'expense-report' && <ExpenseReportTab transactions={transactions} isLoading={isLoading} onDeleteSuccess={fetchTransactions} />}
                    {activeSection === 'cashbook' && <CashbookTab transactions={transactions} isLoading={isLoading} refetch={fetchTransactions} />}
                    {activeSection === 'ledger' && <LedgerTab transactions={transactions} isLoading={isLoading} />}
                    {activeSection === 'monthly-report' && <MonthlyReportTab transactions={transactions} selectedYear={selectedYear} />}
                    {activeSection === 'new-transaction' && <NewTransactionTab onTransactionAdded={fetchTransactions} initialType={pendingEntryType} />}

                    {/* PHONE BOOK TAB (Available from both branches) */}
                    {activeSection === 'phone-book' && (
                      <PhoneBookTab allStudents={allStudents} selectedYear={selectedYear} />
                    )}

                    {/* PREPARATION BATCH TABS */}
                    {activeSection === 'prep-dashboard' && (
                      <PrepBatchDashboardTab
                        allStudents={allStudents}
                        prepCollections={prepCollections}
                        selectedYear={selectedYear}
                        onNavigate={(sec) => setActiveSection(sec)}
                      />
                    )}
                    {activeSection === 'prep-fee-setup' && (
                      <PrepBatchFeeSetupTab
                        allStudents={allStudents}
                        selectedYear={selectedYear}
                      />
                    )}
                    {activeSection === 'prep-collection' && (
                      <PrepBatchCollectionTab
                        allStudents={allStudents}
                        prepCollections={prepCollections}
                        selectedYear={selectedYear}
                        onRefresh={fetchTransactions}
                      />
                    )}
                    {activeSection === 'prep-defaulters' && (
                      <PrepBatchDefaultersTab
                        allStudents={allStudents}
                        prepCollections={prepCollections}
                        selectedYear={selectedYear}
                      />
                    )}
                    {activeSection === 'prep-report' && (
                      <PrepBatchReportTab
                        prepCollections={prepCollections}
                        selectedYear={selectedYear}
                      />
                    )}
                  </>
                )}
              </div>
            </div>
        </div>
      </main>

      {/* Printable Areas */}
      {activePrintReport === 'fee-setup' && <PrintableFeeSetupArea allStudents={allStudents} selectedYear={selectedYear} schoolInfo={schoolInfo} />}
      {activePrintReport === 'annual-potential' && potentialPrintParams && <PrintablePotentialAnnualReport allStudents={allStudents} selectedYear={selectedYear} schoolInfo={schoolInfo} cls={potentialPrintParams.cls} />}
      {activePrintReport === 'annual-collection' && <PrintableClasswiseAnnualReport reportData={annualReportPrintData} selectedYear={selectedYear} schoolInfo={schoolInfo} />}
      {printingCollection && printingStudent && (
        <div className="printable-area bg-white w-full receipt-print-wrap">
            <MoneyReceipt collection={printingCollection} student={printingStudent} schoolInfo={schoolInfo} />
        </div>
      )}
    </div>
  );
}

function PrintableFeeSetupArea({ allStudents, selectedYear, schoolInfo }: { allStudents: Student[], selectedYear: string, schoolInfo: any }) {
    const classes = ['6', '7', '8', '9', '10'];
    return (
        <div className="printable-area bg-white text-black font-kalpurush w-full p-0 m-0">
            <style jsx global>{`
                @media print {
                    @page { size: A4 portrait; margin: 0.5in !important; }
                    html, body { margin: 0 !important; padding: 0 !important; width: 100% !important; max-width: 100% !important; }
                    main, .container { margin: 0 !important; padding: 0 !important; width: 100% !important; max-width: 100% !important; }
                    .printable-area { padding: 0 !important; margin: 0 !important; width: 100% !important; max-width: 100% !important; }
                    .printable-area table { width: 100% !important; border-collapse: collapse !important; border: 2px solid black !important; table-layout: fixed !important; }
                    .printable-area th, .printable-area td { border: 1px solid black !important; padding: 5px 6px !important; }
                    .printable-area th { background-color: #f1f5f9 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                }
            `}</style>
            {classes.map(cls => {
                const classStudents = allStudents.filter(s => s.academicYear === selectedYear && s.className === cls).sort((a, b) => (Number(a.roll) || 0) - (Number(b.roll) || 0));
                if (classStudents.length === 0) return null;
                return (
                    <div key={cls} className="mb-10 break-after-page w-full">
                        <header className="flex items-center gap-6 border-b-4 border-emerald-800 pb-4 mb-6 w-full">
                            {schoolInfo.logoUrl && <Image src={schoolInfo.logoUrl} alt="Logo" width={60} height={60} className="object-contain" />}
                            <div className="text-center flex-grow">
                                <h1 className="text-3xl font-black text-emerald-950 leading-tight">{schoolInfo.name}</h1>
                                <p className="text-sm font-bold text-slate-700 leading-tight">{schoolInfo.address}</p>
                                <div className="mt-2 inline-block bg-emerald-50 px-6 py-0.5 rounded-full border-2 border-emerald-800">
                                    <h2 className="text-lg font-black uppercase">শিক্ষার্থীর ফি নির্ধারণ তালিকা - {toBengaliNumber(selectedYear)}</h2>
                                </div>
                                <p className="text-sm font-black mt-1">শ্রেণি: {classNamesMap[cls]}</p>
                            </div>
                        </header>
                        <table className="w-full text-sm border-collapse">
                            <thead>
                                <tr className="bg-slate-100">
                                    <th className="w-[8%] text-center font-black">রোল</th>
                                    <th className="w-[28%] font-black text-left pl-3">শিক্ষার্থীর নাম</th>
                                    <th className="w-[11%] text-center font-black">বেতন</th>
                                    <th className="w-[11%] text-center font-black">অর্ধ-বার্ষিক</th>
                                    <th className="w-[11%] text-center font-black">বার্ষিক ফি</th>
                                    <th className="w-[11%] text-center font-black">সেশন ফি</th>
                                    <th className="w-[10%] text-center font-black">ভর্তি ফি</th>
                                    <th className="w-[10%] text-center font-black">অন্যান্য</th>
                                </tr>
                            </thead>
                            <tbody>
                                {classStudents.map(student => (
                                    <tr key={student.id} className="h-10">
                                        <td className="text-center font-black">{toBengaliNumber(student.roll)}</td>
                                        <td className="font-bold px-3 truncate text-left">{student.studentNameBn}</td>
                                        <td className="text-center">{toBengaliNumber(student.monthlyFee || 0)}</td>
                                        <td className="text-center">{toBengaliNumber(student.examFeeHalfYearly || 0)}</td>
                                        <td className="text-center">{toBengaliNumber(student.examFeeAnnual || 0)}</td>
                                        <td className="text-center">{toBengaliNumber(student.sessionFee || 0)}</td>
                                        <td className="text-center">{toBengaliNumber(student.admissionFee || 0)}</td>
                                        <td className="text-center">{toBengaliNumber(student.otherFee || 0)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        <footer className="mt-16 flex justify-between px-10 w-full">
                            <div className="text-center w-48 border-t-2 border-black pt-1 font-black">হিসাবরক্ষক</div>
                            <div className="text-center w-48 border-t-2 border-black pt-1 font-black">প্রধান শিক্ষক</div>
                        </footer>
                    </div>
                );
            })}
        </div>
    );
}

function PrintablePotentialAnnualReport({ allStudents, selectedYear, schoolInfo, cls }: { allStudents: Student[], selectedYear: string, schoolInfo: any, cls: string }) {
    const isEn = typeof document !== 'undefined' && document.cookie.includes('googtrans=/bn/en');
    const months = isEn ? ENGLISH_MONTHS : BENGALI_MONTHS;
    const displaySchoolName = isEn ? (schoolInfo.nameEn || schoolInfo.name) : schoolInfo.name;
    const fmt = (val: number | string) => isEn ? String(val) : toBengaliNumber(val);

    const students = allStudents.filter(s => s.academicYear === selectedYear && s.className === cls).sort((a, b) => (Number(a.roll) || 0) - (Number(b.roll) || 0));
    const grandTotals = { admission: 0, session: 0, months: Array(12).fill(0), exam: 0, other: 0, total: 0 };
    const studentRows = students.map(student => {
        let tuition = student.monthlyFee || 0;
        if (student.feeCategory === 'half-free') tuition = Math.floor(tuition / 2);
        else if (student.feeCategory === 'full-free') tuition = 0;
        const admission = student.admissionFee || 0;
        const session = student.sessionFee || 0;
        const exam = (student.examFeeHalfYearly || 0) + (student.examFeeAnnual || 0) + (student.examFeePreNirbachoni || 0) + (student.examFeeNirbachoni || 0);
        const other = student.otherFee || 0;
        const total = admission + session + (tuition * 12) + exam + other;
        grandTotals.admission += admission; grandTotals.session += session; grandTotals.exam += exam; grandTotals.other += other; grandTotals.total += total;
        const monthTotals = Array(12).fill(tuition);
        for(let i=0; i<12; i++) grandTotals.months[i] += tuition;
        const studentName = isEn ? (student.studentNameEn || student.studentNameBn) : student.studentNameBn;
        return { roll: student.roll, name: studentName, admission, session, months: monthTotals, exam, other, total };
    });

    return (
        <div className="printable-area bg-white text-black font-kalpurush w-full p-0 m-0">
            <style jsx global>{`
                @media print { 
                    @page { size: A4 landscape; margin: 0.5in !important; } 
                    html, body { margin: 0 !important; padding: 0 !important; width: 100% !important; max-width: 100% !important; } 
                    main, .container { margin: 0 !important; padding: 0 !important; width: 100% !important; max-width: 100% !important; } 
                    .printable-area { width: 100% !important; max-width: 100% !important; padding: 0 !important; margin: 0 !important; } 
                    .printable-area table { border-collapse: collapse !important; border: 2px solid black !important; width: 100% !important; table-layout: fixed !important; } 
                    .printable-area th, .printable-area td { border: 1px solid black !important; padding: 4px 2px !important; } 
                    .printable-area th { background-color: #f1f5f9 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                }
            `}</style>
            <div className="mb-20 break-after-page min-h-screen w-full">
                <header className="flex items-center justify-between border-b-4 border-emerald-800 pb-2 mb-4 w-full">
                    {schoolInfo.logoUrl && <Image src={schoolInfo.logoUrl} alt="Logo" width={50} height={50} className="object-contain" />}
                    <div className="text-center flex-grow">
                        <h1 className="text-2xl font-black text-slate-900">{displaySchoolName}</h1>
                        <p className="text-xs font-bold text-slate-700">{schoolInfo.address}</p>
                        <h2 className="text-base font-black underline uppercase mt-1 text-black">
                            {isEn ? `Class-wise Annual Estimated Dues Statement - ${selectedYear}` : `শ্রেণিভিত্তিক বার্ষিক সম্ভাব্য পাওনা বিবরণী - ${toBengaliNumber(selectedYear)}`}
                        </h2>
                        <p className="text-xs font-black">{isEn ? `Class: ${cls}` : `শ্রেণি: ${classNamesMap[cls]}`}</p>
                    </div>
                </header>
                <table className="w-full text-[10px] border-collapse">
                    <thead>
                        <tr className="bg-slate-100">
                            <th className="border-2 border-black font-black text-center text-black w-[4%]">{isEn ? 'Roll' : 'রোল'}</th>
                            <th className="border-2 border-black font-black text-black text-left pl-2 w-[18%]">{isEn ? "Student's Name" : 'শিক্ষার্থীর নাম'}</th>
                            <th className="border-2 border-black font-black text-center text-black w-[5.5%]">{isEn ? 'Admission' : 'ভর্তি ফি'}</th>
                            <th className="border-2 border-black font-black text-center text-black w-[5.5%]">{isEn ? 'Session Fee' : 'সেশন ফি'}</th>
                            {months.map(m => <th key={m} className="border-2 border-black font-black text-center text-black px-0.5 w-[4.3%] text-[9px]">{m.slice(0,3)}</th>)}
                            <th className="border-2 border-black font-black text-center text-black w-[5.2%]">{isEn ? 'Exam' : 'পরীক্ষা'}</th>
                            <th className="border-2 border-black font-black text-center text-black w-[4.5%]">{isEn ? 'Other' : 'অন্যান্য'}</th>
                            <th className="font-black border-2 border-black text-right pr-2 text-white bg-blue-900 w-[6%]">{isEn ? 'Total Dues' : 'মোট পাওনা'}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {studentRows.map((row, i) => (
                            <tr key={i} className="h-7 border-b-2 border-black">
                                <td className="border-2 border-black text-center font-black text-black">{fmt(row.roll)}</td>
                                <td className="border-2 border-black font-bold truncate text-black text-left pl-2">{row.name}</td>
                                <td className="border-2 border-black text-center text-black font-black">{row.admission > 0 ? fmt(row.admission) : '-'}</td>
                                <td className="border-2 border-black text-center text-black font-black">{row.session > 0 ? fmt(row.session) : '-'}</td>
                                {row.months.map((val, j) => (
                                    <td key={j} className="border-2 border-black text-center text-black font-black text-[9px]">{val > 0 ? fmt(Math.round(val)) : '-'}</td>
                                ))}
                                <td className="border-2 border-black text-center text-black font-black">{row.exam > 0 ? fmt(row.exam) : '-'}</td>
                                <td className="border-2 border-black text-center text-black font-black">{row.other > 0 ? fmt(row.other) : '-'}</td>
                                <td className="text-right pr-2 font-black bg-blue-50 text-blue-900 border-2 border-black">{fmt(row.total)}</td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot>
                        <tr className="h-10 border-t-[3px] border-black bg-slate-200 font-black">
                            <td colSpan={2} className="text-right pr-2 border-r-2 border-black text-black">{isEn ? 'Grand Total:' : 'সর্বমোট:'}</td>
                            <td className="border-2 border-black text-center text-black">{fmt(grandTotals.admission)}</td>
                            <td className="border-2 border-black text-center text-black">{fmt(grandTotals.session)}</td>
                            {grandTotals.months.map((val, j) => <td key={j} className="border-2 border-black text-center text-black text-[9px]">{fmt(Math.round(val))}</td>)}
                            <td className="border-2 border-black text-center text-black">{fmt(grandTotals.exam)}</td>
                            <td className="border-2 border-black text-center text-black">{fmt(grandTotals.other)}</td>
                            <td className="text-right pr-2 text-[14px] bg-blue-950 text-white border-2 border-black">{fmt(grandTotals.total)} ৳</td>
                        </tr>
                    </tfoot>
                </table>
                <footer className="mt-12 flex justify-between px-10 w-full">
                    <div className="text-center w-40 border-t-2 border-black pt-1 font-black text-[12px]">{isEn ? 'Accountant' : 'হিসাবরক্ষক'}</div>
                    <div className="text-center w-40 border-t-2 border-black pt-1 font-black text-[12px]">{isEn ? 'Headmaster' : 'প্রধান শিক্ষক'}</div>
                </footer>
            </div>
        </div>
    );
}

function PrintableClasswiseAnnualReport({ reportData, selectedYear, schoolInfo }: { reportData: any[], selectedYear: string, schoolInfo: any }) {
    const isEn = typeof document !== 'undefined' && document.cookie.includes('googtrans=/bn/en');
    const months = isEn ? ENGLISH_MONTHS : BENGALI_MONTHS;
    const displaySchoolName = isEn ? (schoolInfo.nameEn || schoolInfo.name) : schoolInfo.name;
    const fmt = (val: number | string) => isEn ? String(val) : toBengaliNumber(val);

    const grandTotals = useMemo(() => {
        const totals = { admission: 0, session: 0, months: Array(12).fill(0), exam: 0, other: 0, total: 0 };
        reportData.forEach(row => {
            totals.admission += row.admission; totals.session += row.session; totals.exam += row.exam; totals.other += row.other; totals.total += row.total;
            row.months.forEach((val: number, i: number) => totals.months[i] += val);
        });
        return totals;
    }, [reportData]);

    if (reportData.length === 0) {
        return (
            <div className="printable-area p-20 text-center font-black">
                <span>{isEn ? 'Loading report data... Please wait.' : 'তথ্য লোড হচ্ছে... অনুগ্রহ করে কিছুক্ষণ অপেক্ষা করুন।'}</span>
            </div>
        );
    }

    return (
        <div className="printable-area bg-white text-black font-kalpurush w-full p-0 m-0 box-border">
             <style jsx global>{`
                @media print { 
                    @page { size: A4 landscape; margin: 0.5in !important; } 
                    html, body { margin: 0 !important; padding: 0 !important; width: 100% !important; max-width: 100% !important; } 
                    main, .container { margin: 0 !important; padding: 0 !important; width: 100% !important; max-width: 100% !important; } 
                    .printable-area { width: 100% !important; max-width: 100% !important; padding: 0 !important; margin: 0 !important; } 
                    .printable-area table { border-collapse: collapse !important; border: 2px solid black !important; width: 100% !important; table-layout: fixed !important; } 
                    .printable-area th, .printable-area td { border: 1px solid black !important; padding: 4px 2px !important; } 
                    .printable-area th { background-color: #f1f5f9 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                }
             `}</style>
            <div className="mb-20 break-after-page min-h-screen w-full">
                <header className="flex items-center justify-between border-b-4 border-emerald-800 pb-2 mb-4 w-full">
                    {schoolInfo.logoUrl && <Image src={schoolInfo.logoUrl} alt="Logo" width={50} height={50} className="object-contain" />}
                    <div className="text-center flex-grow">
                        <h1 className="text-2xl font-black text-emerald-950">{displaySchoolName}</h1>
                        <p className="text-xs font-bold text-slate-700">{schoolInfo.address}</p>
                        <h2 className="text-base font-black underline uppercase mt-1 text-black">
                            {isEn ? `Class-wise Annual Fee Collection Statement - ${selectedYear}` : `শ্রেণিভিত্তিক বার্ষিক আদায় বিবরণী - ${toBengaliNumber(selectedYear)}`}
                        </h2>
                    </div>
                </header>
                <table className="w-full text-[10px] border-collapse">
                    <thead>
                        <tr className="bg-slate-100">
                            <th className="border-2 border-black font-black text-center text-black w-[4%]">{isEn ? 'Roll' : 'রোল'}</th>
                            <th className="border-2 border-black font-black text-black text-left pl-2 w-[18%]">{isEn ? "Student's Name" : 'শিক্ষার্থীর নাম'}</th>
                            <th className="border-2 border-black font-black text-center text-black w-[5.5%]">{isEn ? 'Admission' : 'ভর্তি ফি'}</th>
                            <th className="border-2 border-black font-black text-center text-black w-[5.5%]">{isEn ? 'Session Fee' : 'সেশন ফি'}</th>
                            {months.map(m => <th key={m} className="border-2 border-black font-black text-center text-black px-0.5 w-[4.3%] text-[9px]">{m.slice(0,3)}</th>)}
                            <th className="border-2 border-black font-black text-center text-black w-[5.2%]">{isEn ? 'Exam' : 'পরীক্ষা'}</th>
                            <th className="border-2 border-black font-black text-center text-black w-[4.5%]">{isEn ? 'Other' : 'অন্যান্য'}</th>
                            <th className="font-black border-2 border-black text-right pr-2 text-white bg-emerald-900 w-[6%]">{isEn ? 'Total' : 'মোট'}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {reportData.map((row, i) => (
                            <tr key={i} className="h-7 border-b-2 border-black">
                                <td className="border-2 border-black text-center font-black text-black">{fmt(row.roll)}</td>
                                <td className="border-2 border-black font-bold truncate text-black text-left pl-2">{row.name}</td>
                                <td className="border-2 border-black text-center text-black font-black">{row.admission > 0 ? fmt(row.admission) : '-'}</td>
                                <td className="border-2 border-black text-center text-black font-black">{row.session > 0 ? fmt(row.session) : '-'}</td>
                                {row.months.map((val: number, j: number) => (
                                    <td key={j} className="border-2 border-black text-center text-black font-black text-[9px]">{val > 0 ? fmt(Math.round(val)) : '-'}</td>
                                ))}
                                <td className="border-2 border-black text-center text-black font-black">{row.exam > 0 ? fmt(row.exam) : '-'}</td>
                                <td className="border-2 border-black text-center text-black font-black">{row.other > 0 ? fmt(row.other) : '-'}</td>
                                <td className="text-right pr-2 font-black bg-emerald-50 text-emerald-900 border-2 border-black">{fmt(row.total)}</td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot>
                        <tr className="h-10 border-t-[3px] border-black bg-slate-200 font-black">
                            <td colSpan={2} className="text-right pr-2 border-r-2 border-black text-black">{isEn ? 'Grand Total:' : 'সর্বমোট:'}</td>
                            <td className="border-2 border-black text-center text-black">{fmt(grandTotals.admission)}</td>
                            <td className="border-2 border-black text-center text-black">{fmt(grandTotals.session)}</td>
                            {grandTotals.months.map((val, j) => <td key={j} className="border-2 border-black text-center text-black text-[9px]">{fmt(Math.round(val))}</td>)}
                            <td className="border-2 border-black text-center text-black">{fmt(grandTotals.exam)}</td>
                            <td className="border-2 border-black text-center text-black">{fmt(grandTotals.other)}</td>
                            <td className="text-right pr-2 text-[14px] bg-emerald-950 text-white border-2 border-black">{fmt(grandTotals.total)} ৳</td>
                        </tr>
                    </tfoot>
                </table>
                <footer className="mt-12 flex justify-between px-10 w-full">
                    <div className="text-center w-40 border-t-2 border-black pt-1 font-black text-[12px]">{isEn ? 'Accountant' : 'হিসাবরক্ষক'}</div>
                    <div className="text-center w-40 border-t-2 border-black pt-1 font-black text-[12px]">{isEn ? 'Headmaster' : 'প্রধান শিক্ষক'}</div>
                </footer>
            </div>
        </div>
    );
}

type AccountsPrintType = 'fee-setup' | 'annual-potential' | 'annual-collection' | null;
