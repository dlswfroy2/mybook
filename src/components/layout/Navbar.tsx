"use client";

import { useMemo, useState, useEffect, Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { 
  BookOpenText, 
  LogIn, 
  LogOut, 
  Settings as SettingsIcon,
  Menu,
  LayoutDashboard,
  NotebookPen,
  PlusCircle,
  BookOpen,
  Users,
  Library,
  ChevronRight,
  Bell,
  UserPlus,
  Search,
  CalendarCheck,
  Award,
  Calendar,
  MessageSquare,
  Banknote,
  UserCog,
  FileArchive,
  Clock,
  FolderOpen,
  Edit3,
  BrainCircuit
} from 'lucide-react';
import { useUser, useAuth, useFirestore, useDoc } from '@/firebase';
import { useAuth as useAppAuth } from '@/hooks/useAuth';
import { signOut } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  SheetClose,
} from '@/components/ui/sheet';
import { toast } from '@/hooks/use-toast';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { cn } from '@/lib/utils';
import { useAcademicYear } from '@/context/AcademicYearContext';
import { useSchoolInfo } from '@/context/SchoolInfoContext';
import { APP_ICON_URL, defaultSchoolInfo } from '@/lib/school-info';
import { ThemeToggle } from '@/components/ThemeToggle';

const toBengaliNumber = (str: string | number | undefined | null) => {
    if (!str && str !== 0) return '';
    const bengaliDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
    return String(str).replace(/[0-9]/g, (w) => bengaliDigits[parseInt(w, 10)]);
};

function NavbarGate() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isPrintMode = searchParams.get('print') === 'true';

  if (pathname === '/auth' || pathname === '/whiteboard' || isPrintMode) {
    return null;
  }

  return <NavbarContent />;
}

function NavbarContent() {
  const { user, loading } = useUser();
  const { hasAnyPermission } = useAppAuth();
  const auth = useAuth();
  const db = useFirestore();
  const pathname = usePathname();

  const { schoolInfo } = useSchoolInfo();

  const userProfileRef = useMemo(() => user ? doc(db, 'users', user.uid) : null, [db, user]);
  const { data: userProfile } = useDoc(userProfileRef);

  const appName = schoolInfo?.name?.trim() || defaultSchoolInfo.name;
  const rawLogoUrl = schoolInfo?.logoUrl?.trim() || APP_ICON_URL;
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [rawLogoUrl]);

  const appLogoUrl = logoFailed ? APP_ICON_URL : rawLogoUrl;

  const userName = userProfile?.displayName || user?.displayName || 'ব্যবহারকারী';
  const userPhoto = userProfile?.photoURL || user?.photoURL || '';

  const handleLogout = async () => {
    try {
      if (user) {
        await updateDoc(doc(db, 'users', user.uid), {
          isOnline: false,
          lastActiveAt: serverTimestamp(),
        }).catch(() => {});
      }
      await signOut(auth);
      toast({ title: "লগআউট", description: "আপনি সফলভাবে লগআউট করেছেন।" });
    } catch (error) {
      toast({ variant: "destructive", title: "ত্রুটি", description: "লগআউট করা সম্ভব হয়নি।" });
    }
  };

  const { selectedYear, setSelectedYear, availableYears } = useAcademicYear();

  const navItems = useMemo(() => {
    const allItems = [
      { label: 'হোম', icon: LayoutDashboard, href: '/', bg: 'bg-[#0284c7] hover:bg-[#0369a1] border-b-[2.5px] border-[#075985]', shadow: 'shadow-sky-900/40', perms: ['view:dashboard'] },
      { label: 'বার্ষিক ক্যালেন্ডার', icon: Calendar, href: '/calendar', bg: 'bg-[#d97706] hover:bg-[#b45309] border-b-[2.5px] border-[#92400e]', shadow: 'shadow-amber-900/40', perms: ['view:calendar', 'manage:calendar', 'view:academic-module'] },
      { label: 'হোয়াইটবোর্ড', icon: Edit3, href: '/whiteboard', bg: 'bg-[#ea580c] hover:bg-[#c2410c] border-b-[2.5px] border-[#9a3412]', shadow: 'shadow-orange-900/40', perms: ['view:whiteboard', 'manage:whiteboard', 'view:teaching-tools-module'] },
      { label: 'বোর্ড বই', icon: BookOpenText, href: '/board-books', bg: 'bg-[#2563eb] hover:bg-[#1d4ed8] border-b-[2.5px] border-[#1e40af]', shadow: 'shadow-blue-900/40', perms: ['view:board-books', 'manage:board-books', 'view:content-module'] },
      { label: 'নোটিশ বোর্ড', icon: Bell, href: '/notices-management', bg: 'bg-[#65a30d] hover:bg-[#4d7c0f] border-b-[2.5px] border-[#3f6212]', shadow: 'shadow-lime-900/40', perms: ['view:notices', 'manage:notices'] },
      { label: 'শিক্ষার্থী প্রোফাইল', icon: Search, href: '/student-profile', bg: 'bg-[#f59e0b] hover:bg-[#d97706] border-b-[2.5px] border-[#b45309]', shadow: 'shadow-yellow-900/40', perms: ['view:student-profile', 'view:students', 'view:students-module'] },
      { label: 'নতুন শিক্ষার্থী ভর্তি', icon: UserPlus, href: '/add-student', bg: 'bg-[#9333ea] hover:bg-[#7e22ce] border-b-[2.5px] border-[#6b21a8]', shadow: 'shadow-purple-900/40', perms: ['view:add-student', 'manage:students', 'view:home-quick-admission', 'manage:home-quick-admission'] },
      { label: 'শিক্ষার্থী তালিকা', icon: Users, href: '/student-list', bg: 'bg-[#db2777] hover:bg-[#be185d] border-b-[2.5px] border-[#9d174d]', shadow: 'shadow-pink-900/40', perms: ['view:students', 'manage:students', 'view:students-module'] },
      { label: 'দৈনিক হাজিরা', icon: CalendarCheck, href: '/attendance', bg: 'bg-[#0d9488] hover:bg-[#0f766e] border-b-[2.5px] border-[#115e59]', shadow: 'shadow-teal-900/40', perms: ['view:attendance-module', 'view:attendance', 'manage:attendance', 'manage:digital-attendance', 'input:quick-roll-attendance', 'view:missed-attendance', 'view:absent-student-list', 'view:attendance-report'] },
      { label: 'ফলাফল ব্যবস্থাপনা', icon: Award, href: '/results', bg: 'bg-[#4f46e5] hover:bg-[#4338ca] border-b-[2.5px] border-[#3730a3]', shadow: 'shadow-indigo-900/40', perms: ['view:results-module', 'view:result-marks-entry', 'input:results', 'manage:results', 'view:result-subject-report', 'view:result-sheet', 'view:result-search', 'view:full-marks', 'manage:full-marks', 'view:merit-list', 'view:promotion', 'promote:students', 'view:upload-marks', 'upload:marks', 'view:special-results', 'manage:special-results'] },
      { label: 'হিসাব শাখা', icon: Banknote, href: '/accounts', bg: 'bg-[#059669] hover:bg-[#047857] border-b-[2.5px] border-[#065f46]', shadow: 'shadow-emerald-900/40', perms: ['view:accounts', 'view:accounts-dashboard', 'view:fee-setup', 'manage:fee-setup', 'view:collect-fees', 'collect:fees', 'view:fee-due-report', 'view:collection-report', 'view:expense-report', 'view:cashbook-ledger', 'view:accounts-monthly-report', 'view:transactions', 'manage:transactions', 'view:prep-batch-accounts', 'manage:prep-batch-accounts', 'view:accounts-phonebook'] },
      { label: 'মেসেজ শাখা', icon: MessageSquare, href: '/messaging', bg: 'bg-[#3b82f6] hover:bg-[#2563eb] border-b-[2.5px] border-[#1d4ed8]', shadow: 'shadow-blue-900/40', perms: ['view:messaging', 'send:messaging', 'manage:messaging'] },
      { label: 'স্টাফ পোর্টাল', icon: UserCog, href: '/staff', bg: 'bg-[#b45309] hover:bg-[#92400e] border-b-[2.5px] border-[#78350f]', shadow: 'shadow-amber-900/40', perms: ['view:staff-module', 'view:staff', 'manage:staff', 'view:staff-attendance', 'manage:staff-attendance', 'view:staff-attendance-report'] },
      { label: 'ডকুমেন্ট পোর্টাল', icon: FolderOpen, href: '/documents', bg: 'bg-[#c026d3] hover:bg-[#a21caf] border-b-[2.5px] border-[#86198f]', shadow: 'shadow-fuchsia-900/40', perms: ['view:documents', 'manage:documents'] },
      { label: 'নথিপত্র (আর্কাইভ)', icon: FileArchive, href: '/documents/archive', bg: 'bg-[#e11d48] hover:bg-[#be123c] border-b-[2.5px] border-[#9f1239]', shadow: 'shadow-rose-900/40', perms: ['view:archive', 'manage:archive'] },
      { label: 'রুটিন শাখা', icon: Clock, href: '/routines', bg: 'bg-[#7c3aed] hover:bg-[#6d28d9] border-b-[2.5px] border-[#5b21b6]', shadow: 'shadow-violet-900/40', perms: ['view:routines', 'manage:routines', 'view:proxy-classes', 'manage:proxy-classes'] },
      { label: 'রেকর্ড শাখা', icon: Award, href: '/public-exam-records', bg: 'bg-[#0891b2] hover:bg-[#0e7490] border-b-[2.5px] border-[#155e75]', shadow: 'shadow-cyan-900/40', perms: ['view:public-records', 'manage:public-records'] },
      { label: 'টিচার্স ডায়েরি', icon: NotebookPen, href: '/diary', bg: 'bg-[#4338ca] hover:bg-[#3730a3] border-b-[2.5px] border-[#312e81]', shadow: 'shadow-indigo-900/40', perms: ['view:diary', 'manage:diary'] },
      { label: 'সিলেবাস নির্মাতা', icon: BookOpen, href: '/syllabus', bg: 'bg-[#7c3aed] hover:bg-[#6d28d9] border-b-[2.5px] border-[#5b21b6]', shadow: 'shadow-violet-900/40', perms: ['view:syllabus', 'manage:syllabus', 'view:diary', 'manage:diary'] },
      { label: 'প্রশ্ন তৈরি', icon: PlusCircle, href: '/create-question', bg: 'bg-[#f97316] hover:bg-[#ea580c] border-b-[2.5px] border-[#c2410c]', shadow: 'shadow-orange-900/40', perms: ['view:create-questions', 'create:questions', 'view:questions-module'] },
      { label: 'প্রশ্ন ব্যাংক', icon: BrainCircuit, href: '/question-bank', bg: 'bg-[#6366f1] hover:bg-[#4f46e5] border-b-[2.5px] border-[#4338ca]', shadow: 'shadow-indigo-900/40', perms: ['view:question-bank', 'manage:questions', 'view:questions-module'] },
      { label: 'শিট তৈরি', icon: BookOpen, href: '/create-lecture-sheet', bg: 'bg-[#10b981] hover:bg-[#059669] border-b-[2.5px] border-[#047857]', shadow: 'shadow-emerald-900/40', perms: ['view:lecture-sheets', 'create:lecture-sheets', 'manage:lecture-sheets'] },
      { label: 'আমার লাইব্রেরি', icon: Library, href: '/my-questions', bg: 'bg-[#be123c] hover:bg-[#9f1239] border-b-[2.5px] border-[#881337]', shadow: 'shadow-rose-900/40', perms: ['view:my-questions', 'manage:my-questions'] },
      { label: 'সেটিংস', icon: SettingsIcon, href: '/settings', bg: 'bg-[#475569] hover:bg-[#334155] border-b-[2.5px] border-[#1e293b]', shadow: 'shadow-slate-900/40', perms: ['view:settings-module', 'view:settings-profile', 'manage:settings-profile', 'view:settings-school', 'manage:settings-school', 'view:settings-books', 'manage:settings-books', 'view:settings-sheets', 'view:settings-requests', 'view:settings-result-pub', 'view:settings-software', 'view:settings-holidays', 'view:settings-users', 'manage:settings', 'view:settings-backup', 'manage:backup-export', 'view:settings-gallery', 'manage:gallery', 'view:settings-system'] },
    ];
    return allItems.filter(item => hasAnyPermission(item.perms));
  }, [hasAnyPermission]);

  return (
    <nav className="fixed top-0 left-0 right-0 h-14 md:h-[78px] bg-primary text-primary-foreground z-[100] shadow-xl flex items-center px-2.5 sm:px-4 md:px-6 no-print border-b border-white/10 font-kalpurush">
      {/* Sidebar Menu Trigger */}
      <Sheet>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon" className="mr-1.5 sm:mr-2 h-9 w-9 sm:h-10 sm:w-10 text-white hover:bg-white/10 shrink-0">
            <Menu className="w-6 h-6" />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-[235px] sm:w-[240px] p-0 border-r-white/20 font-kalpurush flex flex-col h-full max-h-screen bg-[#0f172a] overflow-hidden">
          <SheetHeader className="p-3.5 bg-gradient-to-b from-primary to-primary/80 text-white border-b border-white/10 shrink-0 relative overflow-hidden">
            <div className="absolute inset-0 bg-white/5 backdrop-blur-[2px] pointer-events-none" />
            <div className="flex items-center gap-3 relative z-10">
              <div className="bg-white p-1.5 rounded-2xl text-primary shadow-[0_4px_15px_rgba(255,255,255,0.3)] shrink-0 border-2 border-white/50">
                {appLogoUrl ? (
                  <img
                    src={appLogoUrl}
                    alt={appName}
                    className="w-7 h-7 object-contain rounded-lg"
                    onError={() => {
                      if (!logoFailed) setLogoFailed(true);
                    }}
                  />
                ) : (
                  <BookOpenText className="w-6 h-6" />
                )}
              </div>
              <SheetTitle className="text-white text-[12px] font-black leading-tight text-left drop-shadow-md">
                {appName}
              </SheetTitle>
            </div>
          </SheetHeader>

          {/* Academic Year Selector inside Sidebar Menu */}
          <div className="p-2.5 mx-2.5 my-2 rounded-xl bg-gradient-to-r from-white/10 to-white/5 border border-white/15 flex items-center justify-between shadow-lg shrink-0">
            <div className="flex items-center gap-2 text-white">
              <div className="p-1.5 rounded-lg bg-yellow-400/20 text-yellow-400 border border-yellow-400/30">
                <Calendar className="w-4 h-4 shrink-0" />
              </div>
              <div className="flex flex-col text-left">
                <span className="text-[11px] font-black text-white/95">শিক্ষাবর্ষ / সেশন</span>
                <span className="text-[8.5px] font-bold text-white/60">সেশন পরিবর্তন করুন</span>
              </div>
            </div>
            <Select value={selectedYear} onValueChange={setSelectedYear}>
              <SelectTrigger className="h-8 w-[92px] bg-black/50 border border-white/20 text-yellow-300 font-black text-xs focus:ring-0 px-2 py-0 shadow-inner cursor-pointer rounded-lg">
                <SelectValue>{toBengaliNumber(selectedYear)}</SelectValue>
              </SelectTrigger>
              <SelectContent className="font-kalpurush font-bold bg-white text-slate-900 shadow-2xl border-2 border-slate-200 z-[140]">
                {availableYears.map(yr => (
                  <SelectItem key={yr} value={yr} className="font-bold text-xs">
                    {toBengaliNumber(yr)} শিক্ষাবর্ষ
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          
          <div className="flex-1 overflow-y-auto py-1 px-2.5 space-y-1.5 bg-[#0f172a] scrollbar-thin scrollbar-thumb-white/20">
            {navItems.map((item) => {
              const isActive = pathname === item.href || (item.href !== '/' && pathname?.startsWith(item.href));
              return (
                <SheetClose asChild key={item.href}>
                  <Link
                    href={item.href}
                    className={cn(
                      "flex items-center justify-between px-2.5 py-1.5 rounded-lg transition-all duration-200 group text-white min-h-[34px]",
                      item.bg,
                      item.shadow,
                      "shadow-sm active:translate-y-0.5 active:border-b-0",
                      isActive ? "ring-1.5 ring-white scale-[1.01] shadow-md" : "hover:brightness-110"
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {/* Crisp White Glass Badge with Icon */}
                      <div className="p-1 rounded-md bg-black/20 text-white shrink-0 border border-white/30 shadow-inner group-hover:scale-105 transition-transform">
                        <item.icon className="w-3 h-3 drop-shadow-sm" />
                      </div>
                      <span className="font-black text-[11px] md:text-xs tracking-tight text-white drop-shadow-sm whitespace-nowrap overflow-hidden text-ellipsis">
                        {item.label}
                      </span>
                    </div>
                    <ChevronRight className={cn(
                      "w-3 h-3 text-white/80 shrink-0 transition-transform",
                      isActive ? "scale-105 opacity-100 translate-x-0.5" : "opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5"
                    )} />
                  </Link>
                </SheetClose>
              );
            })}
          </div>
          
          <div className="shrink-0 p-2.5 border-t border-white/10 bg-black/40 backdrop-blur-md">
             <p className="text-[10px] font-black text-white/40 uppercase tracking-widest text-center">© ২০২৪-২৬ {appName}</p>
          </div>
        </SheetContent>
      </Sheet>

      <Link href="/" className="flex items-center gap-1.5 sm:gap-3 group shrink min-w-0 mr-1.5 sm:mr-3">
        <div className="flex bg-white p-0.5 sm:p-1 rounded-lg sm:rounded-xl text-primary group-hover:scale-105 transition-transform items-center justify-center shadow-lg shrink-0 overflow-hidden">
          {appLogoUrl ? (
            <img
              src={appLogoUrl}
              alt={appName}
              className="w-8 h-8 sm:w-10 sm:h-10 object-contain rounded-md sm:rounded-lg"
              onError={() => {
                if (!logoFailed) setLogoFailed(true);
              }}
            />
          ) : (
            <BookOpenText className="w-7 h-7 sm:w-10 sm:h-10" />
          )}
        </div>
        <div className="flex flex-col min-w-0">
          <h1 className="text-[14px] sm:text-[22px] md:text-[32px] lg:text-[35px] font-black font-headline tracking-tight sm:tracking-tighter drop-shadow-[0_2px_3px_rgba(0,0,0,0.85)] sm:drop-shadow-[0_4px_4px_rgba(0,0,0,1)] leading-tight text-white uppercase whitespace-nowrap truncate">
            {appName}
          </h1>
          <p className="text-[8.5px] sm:text-[9px] md:text-xs font-bold text-yellow-400 italic leading-none mt-0.5 drop-shadow-[0_1px_1px_rgba(0,0,0,0.5)] whitespace-nowrap truncate">
            Smart learning, Bright Future.
          </p>
        </div>
      </Link>
      
      <div className="ml-auto flex items-center gap-1.5 sm:gap-2 md:gap-3 shrink-0">
        {/* Quick Question Bank Shortcut */}
        {hasAnyPermission(['view:question-bank', 'manage:questions', 'view:questions-module']) && (
          <Link
            href="/question-bank"
            className="hidden sm:inline-flex items-center gap-1.5 bg-white/15 hover:bg-white/25 text-white border border-white/25 rounded-xl px-2.5 py-1.5 text-xs font-black transition-all shadow-sm active:scale-95"
            title="প্রশ্ন ব্যাংকে দ্রুত যান"
          >
            <BrainCircuit className="w-3.5 h-3.5 text-yellow-300 shrink-0" />
            <span>প্রশ্ন ব্যাংক</span>
          </Link>
        )}
        {/* Academic Year Selector - Visible on Desktop, inside sidebar menu on mobile */}
        <div className="hidden sm:flex items-center gap-1.5 bg-black/25 hover:bg-black/35 border border-white/20 rounded-xl px-2.5 py-1 text-white shadow-inner">
          <Calendar className="w-3.5 h-3.5 text-yellow-400 shrink-0" />
          <span className="text-xs font-black">শিক্ষাবর্ষ:</span>
          <Select value={selectedYear} onValueChange={setSelectedYear}>
            <SelectTrigger className="h-7 w-[80px] bg-transparent border-0 text-white font-black text-xs focus:ring-0 px-1 py-0 shadow-none cursor-pointer">
              <SelectValue>{toBengaliNumber(selectedYear)}</SelectValue>
            </SelectTrigger>
            <SelectContent className="font-kalpurush font-bold bg-white text-slate-900 shadow-xl border border-slate-200 z-[150]">
              {availableYears.map(yr => (
                <SelectItem key={yr} value={yr}>
                  {toBengaliNumber(yr)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Dark Mode Theme Toggle */}
        <ThemeToggle />

        {!loading && (
          user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="relative h-8 w-8 sm:h-10 sm:w-10 rounded-full border-2 border-white/30 hover:border-white/60 transition-colors p-0 overflow-hidden">
                  <Avatar className="h-full w-full">
                    <AvatarImage src={userPhoto} alt={userName} />
                    <AvatarFallback className="bg-secondary text-primary font-black">
                      {userName.charAt(0)}
                    </AvatarFallback>
                  </Avatar>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-56 font-kalpurush z-[150] shadow-xl border border-slate-200" align="end" sideOffset={12} forceMount>
                <DropdownMenuLabel className="font-normal">
                  <div className="flex flex-col space-y-1">
                    <p className="text-sm font-bold leading-none">{userName}</p>
                    <p className="text-xs leading-none text-muted-foreground">{user.email}</p>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                   <Link href="/settings" className="cursor-pointer">
                    <SettingsIcon className="mr-2 h-4 w-4" />
                    <span>সেটিংস</span>
                   </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                   <Link href="/calendar" className="cursor-pointer">
                    <Calendar className="mr-2 h-4 w-4" />
                    <span>বার্ষিক ক্যালেন্ডার</span>
                   </Link>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleLogout} className="text-destructive focus:text-destructive cursor-pointer">
                  <LogOut className="mr-2 h-4 w-4" />
                  <span>লগআউট</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Link href="/auth">
              <Button 
                variant="secondary" 
                size="sm" 
                className="gap-2 font-black shadow-lg h-8"
              >
                <LogIn className="w-3.5 h-3.5" />
                লগইন
              </Button>
            </Link>
          )
        )}
      </div>
    </nav>
  );
}

export function Navbar() {
  return (
    <Suspense fallback={null}>
      <NavbarGate />
    </Suspense>
  );
}
