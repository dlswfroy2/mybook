
'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';

import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { useAcademicYear } from '@/context/AcademicYearContext';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { getFullRoutine, saveRoutinesBatch, ClassRoutine, ROUTINE_COLLECTION, RoutineColumnConfig, DEFAULT_ROUTINE_COLUMNS, getRoutineColumns, saveRoutineColumns, DateRoutineRow, getDateRoutine, saveDateRoutine, StandaloneClassRoutine, getStandaloneRoutine, saveStandaloneRoutine, SubjectClassLimit, getSubjectClassLimits, saveSubjectClassLimits, RoutineSettings, getRoutineSettings, saveRoutineSettings, getRoutineDays, saveRoutineDays, RoutineScope, RoutineFormat, RoutineTypeKey, ALL_ROUTINE_TYPES, getRoutineTypeKey, ROUTINE_TYPE_LABELS, getAllSubjectClassLimitsByType, clearRoutineDataByType, copyFullRoutineYear } from '@/lib/routine-data';
import SubjectLimitsTab from './SubjectLimitsTab';
import { useFirestore } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { 
    Copy, Printer, FilePen, FilePlus, Users, Info, User, 
    FileUp, Download, CalendarClock, UserMinus, Plus, LayoutGrid, CheckCircle2, Trash2, Loader2, Save, ChevronRight, BarChart3, List, AlertTriangle, UserX, Briefcase, BookOpen, GraduationCap, CheckSquare
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { subjectNameNormalization as baseSubjectNameNormalization, getSubjects, normalizeSubjectName } from '@/lib/subjects';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { useSchoolInfo } from '@/context/SchoolInfoContext';
import Image from 'next/image';
import { useAuth } from '@/hooks/useAuth';
import { PermissionNotice } from '@/components/PermissionNotice';
import { Badge } from '@/components/ui/badge';
import * as XLSX from 'xlsx';
import { format } from 'date-fns';
import { bn } from 'date-fns/locale';
import { DatePicker } from '@/components/ui/date-picker';
import { getProxyClasses, saveProxyClass, deleteProxyClass, ProxyClass, NewProxyData } from '@/lib/proxy-data';
import { getStaff, Staff } from '@/lib/staff-data';
import { getStaffAttendanceByDate } from '@/lib/staff-attendance-data';
import { collection, query, where, onSnapshot, writeBatch, doc, getDocs, deleteDoc } from 'firebase/firestore';
import { TeacherAllocationRecord, SubjectAllocation, saveTeacherAllocation, getTeacherAllocations, getAllocationRoutineType } from '@/lib/teacher-allocation-data';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

const classNamesMap: { [key: string]: string } = { '6': 'ষষ্ঠ', '7': '৭ম', '8': '৮ম', '9': '৯ম', '10': '১০ম' };

const dayMap = ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"];
const periodLabels = ["১ম", "২য়", "৩য়", "৪র্থ", "৫ম", "৬ষ্ঠ"];

const subjectNameNormalization: { [key: string]: string } = {
    ...baseSubjectNameNormalization,
    'শারীরিক': 'শারীরিক শিক্ষা',
    'শারীরিক শিক্ষা': 'শারীরিক শিক্ষা',
    'ধর্ম': 'ধর্ম ও নৈতিক শিক্ষা',
    'বা ও বি': 'বাংলাদেশ ও বিশ্ব পরিচয়',
    'বাও বি': 'বাংলাদেশ ও বিশ্ব পরিচয়',
    'বা ও বি পরিচয়': 'বাংলাদেশ ও বিশ্ব পরিচয়',
    'বিজিএস': 'বাংলাদেশ ও বিশ্ব পরিচয়',
    'বিজ্ঞান': 'সাধারণ বিজ্ঞান',
    'সাধারণ বিজ্ঞান': 'সাধারণ বিজ্ঞান',
    'ইতিহাস': 'বাংলাদেশের ইতিহাস ও বিশ্বসভ্যতা',
    'ভূগোল': 'ভূগোল ও পরিবেশ',
    'পৌরনীতি': 'পৌরনীতি ও নাগরিকতা',
    'পৌর': 'পৌরনীতি ও নাগরিকতা',
    'উচ্চতর গণিত': 'উচ্চতর গণিত',
    'উচ্চতর': 'উচ্চতর গণিত',
    'জীব': 'জীব বিজ্ঞান',
    'জীববিজ্ঞান': 'জীব বিজ্ঞান',
    'কৃষি': 'কৃষি শিক্ষা',
    'বাংলা ১': 'বাংলা প্রথম',
    'বাংলা ২য়': 'বাংলা দ্বিতীয়',
    'ইংরেজি ১': 'ইংরেজি প্রথম',
    'ইংরেজি ২য়': 'ইংরেজি দ্বিতীয়',
    'আইসিটি': 'তথ্য ও যোগাযোগ প্রযুক্তি',
};

const CLASS_9_10_COMBINED_PAIRS: {
    subjects: [string, string];
    shortNames: [string, string];
}[] = [
    { subjects: ['জীব বিজ্ঞান', 'পৌরনীতি ও নাগরিকতা'], shortNames: ['জীব', 'পৌরনীতি'] },
    { subjects: ['রসায়ন', 'ভূগোল ও পরিবেশ'], shortNames: ['রসায়ন', 'ভূগোল'] },
    { subjects: ['পদার্থ', 'বাংলাদেশের ইতিহাস ও বিশ্বসভ্যতা'], shortNames: ['পদার্থ', 'ইতিহাস'] },
    { subjects: ['বাংলাদেশ ও বিশ্ব পরিচয়', 'সাধারণ বিজ্ঞান'], shortNames: ['বা ও বি', 'বিজ্ঞান'] },
    { subjects: ['কৃষি শিক্ষা', 'উচ্চতর গণিত'], shortNames: ['কৃষি', 'উচ্চতর'] },
];

const teacherAllocations: Record<string, Record<string, string[]>> = {
    'ওবায়দা': {
        'বাংলা প্রথম': ['6', '7', '8', '9', '10']
    },
    'যুধিষ্ঠির': {
        'বাংলা দ্বিতীয়': ['6', '7', '8', '9', '10'],
        'ইংরেজি দ্বিতীয়': ['6', '7']
    },
    'আরিফুর': {
        'ইংরেজি প্রথম': ['6', '7', '8', '9', '10'],
        'ইংরেজি দ্বিতীয়': ['8', '9', '10']
    },
    'ধনঞ্জয়': {
        'গণিত': ['6', '7', '8', '9', '10'],
        'পদার্থ': ['9', '10'],
        'রসায়ন': ['9', '10'],
        'উচ্চতর গণিত': ['9']
    },
    'মাহাবুর': {
        'ধর্ম ও নৈতিক শিক্ষা': ['6', '7', '8', '9', '10'],
        'ইসলাম ধর্ম': ['6', '7', '8', '9', '10'],
        'কৃষি শিক্ষা': ['9', '10'],
        'শারীরিক শিক্ষা': ['6', '7', '8', '9', '10']
    },
    'শান্তি': {
        'সাধারণ বিজ্ঞান': ['6', '7', '8', '9', '10'],
        'জীব বিজ্ঞান': ['9', '10']
    },
    'আনিছুর': {
        'বাংলাদেশ ও বিশ্ব পরিচয়': ['6', '7', '8', '9', '10'],
        'কৃষি শিক্ষা': ['6'],
        'ধর্ম ও নৈতিক শিক্ষা': ['6', '7', '8', '9', '10']
    },
    'জান্নাতুন': {
        'কৃষি শিক্ষা': ['7', '8'],
        'বাংলাদেশের ইতিহাস ও বিশ্বসভ্যতা': ['9', '10'],
        'পৌরনীতি ও নাগরিকতা': ['9', '10']
    },
    'সারমিন': {
        'তথ্য ও যোগাযোগ প্রযুক্তি': ['6', '7', '8', '9', '10'],
        'ভূগোল ও পরিবেশ': ['9', '10']
    },
    'নীলা': {
        'ধর্ম ও নৈতিক শিক্ষা': ['6', '7', '8', '9', '10'],
        'হিন্দু ধর্ম': ['6', '7', '8', '9', '10'],
        'শারীরিক শিক্ষা': ['6', '7', '8', '9', '10']
    }
};

const toBengaliNumber = (str: string | number | undefined | null) => {
    if (!str && str !== 0) return '';
    const bengaliDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
    return String(str).replace(/[0-9]/g, (w) => bengaliDigits[parseInt(w, 10)]);
};

const parseSubjectTeacher = (cell: string): { subject: string, teacher: string | null } => {
    if (!cell) return { subject: '', teacher: null };
    const trimmedCell = cell.trim();
    if (!trimmedCell.includes(' - ')) {
        return { subject: trimmedCell, teacher: null };
    }
    const parts = trimmedCell.split(' - ');
    const teacher = parts.pop()?.trim() || null;
    const subject = parts.join(' - ').trim();
    return { subject, teacher };
};

// Canonical token expansion for exact subject matching (handles NFC/NFD & Class 9-10 slash pairs)
const expandSubjectTokens = (subStr: string, cls?: string): Set<string> => {
    const tokens = new Set<string>();
    if (!subStr) return tokens;
    const nfcWhole = normalizeSubjectName(subStr);
    if (nfcWhole) tokens.add(nfcWhole);
    const parts = subStr.split('/').map(p => normalizeSubjectName(p)).filter(Boolean);
    parts.forEach(p => tokens.add(p));

    if (cls === '9' || cls === '10') {
        CLASS_9_10_COMBINED_PAIRS.forEach(pair => {
            const p0 = normalizeSubjectName(pair.subjects[0]);
            const p1 = normalizeSubjectName(pair.subjects[1]);
            const s0 = normalizeSubjectName(pair.shortNames[0]);
            const s1 = normalizeSubjectName(pair.shortNames[1]);
            const pairAll = [
                p0, p1, s0, s1,
                normalizeSubjectName(`${pair.shortNames[0]}/${pair.shortNames[1]}`),
                normalizeSubjectName(`${pair.shortNames[1]}/${pair.shortNames[0]}`),
                normalizeSubjectName(`${pair.subjects[0]} / ${pair.subjects[1]}`),
            ];
            if (pairAll.some(t => tokens.has(t))) {
                pairAll.forEach(t => tokens.add(t));
            }
        });
    }
    return tokens;
};

const subjectsMatchForClass = (subA: string, subB: string, cls?: string): boolean => {
    if (!subA || !subB) return false;
    const normA = normalizeSubjectName(subA);
    const normB = normalizeSubjectName(subB);
    if (normA === normB) return true;
    const tokensA = expandSubjectTokens(subA, cls);
    const tokensB = expandSubjectTokens(subB, cls);
    for (const t of tokensA) {
        if (tokensB.has(t)) return true;
    }
    return false;
};

const findSubjectLimitForClass = (
    classLimits: Record<string, SubjectClassLimit> | undefined,
    subject: string,
    cls?: string
): SubjectClassLimit | undefined => {
    if (!classLimits || !subject) return undefined;
    const norm = normalizeSubjectName(subject);
    const direct = classLimits[norm] || classLimits[subject] || classLimits[subject.normalize('NFC')];
    if (direct) return direct;

    const targetTokens = expandSubjectTokens(subject, cls);
    for (const [key, val] of Object.entries(classLimits)) {
        const keyTokens = expandSubjectTokens(key, cls);
        for (const t of targetTokens) {
            if (keyTokens.has(t)) return val;
        }
    }
    return undefined;
};

const countWeeklySubjectInRoutine = (
    routineData: Record<string, Record<string, string[]>> | undefined,
    cls: string | undefined,
    subject: string
): number => {
    if (!routineData || !cls || !subject) return 0;
    let count = 0;
    const classRoutine = routineData[cls] || {};
    Object.values(classRoutine).forEach((pList) => {
        (pList || []).forEach((c) => {
            if (c) {
                const { subject: s } = parseSubjectTeacher(c);
                if (subjectsMatchForClass(s, subject, cls)) {
                    count++;
                }
            }
        });
    });
    return count;
};

const checkSubjectLimitViolation = (
    subjectLimitsMap: Record<string, Record<string, SubjectClassLimit>> | undefined,
    routineData: Record<string, Record<string, string[]>> | undefined,
    cls: string | undefined,
    candidateSubject: string,
    currentCellValue: string
): number | null => {
    if (!candidateSubject || !cls || !subjectLimitsMap) return null;
    const lim = findSubjectLimitForClass(subjectLimitsMap[cls], candidateSubject, cls);
    if (!lim || !lim.daysCount || lim.daysCount <= 0) return null;
    const currentSub = parseSubjectTeacher(currentCellValue).subject;
    if (currentSub && subjectsMatchForClass(currentSub, candidateSubject, cls)) return null;
    const count = countWeeklySubjectInRoutine(routineData, cls, candidateSubject);
    return count >= lim.daysCount ? lim.daysCount : null;
};

const useRoutineAnalysis = (
    routine: Record<string, Record<string, string[]>>,
    columns: RoutineColumnConfig[] = DEFAULT_ROUTINE_COLUMNS,
    activeDays?: string[],
    activeAllocationsList?: { className: string; subjectName: string; teacherName: string }[],
    allowDefaultTeacherFallback = true
) => {
    const analysis = useMemo(() => {
        const colorPalette = [
            '#FDEDEC', '#F5EEF8', '#EAF2F8', '#D6EAF8',
            '#D1F2EB', '#D0ECE7', '#D4EFDF', '#FCF3CF',
            '#FDEBD0', '#FAE5D3', '#F6DDCC', '#FADBD8',
            '#E5E7E9', '#E8DAEF', '#D2B4DE', '#A9CCE3',
            '#A3E4D7', '#A2D9CE', '#ABEBC6', '#F9E79F',
            '#FAD7A0', '#F5CBA7', '#EDBB99', '#D98880'
        ];

        const teacherClashes = new Set<string>();
        const consecutiveClassClashes = new Set<string>();
        const breakClashes = new Set<string>();
        const subjectRepetitionClashes = new Set<string>();
        const teacherSubjectMismatchClashes = new Set<string>();
        
        const teacherStats: { [teacher: string]: { 
            total: number, 
            daily: { [day: string]: { classes: string[], before: number, after: number }},
            fullSchedule: { [day: string]: string[] } 
        } } = {};
        const classStats: { [cls: string]: { [subject: string]: number } } = {};
        
        const allIndividualTeachers = new Set<string>();
        if (activeAllocationsList && activeAllocationsList.length > 0) {
            activeAllocationsList.forEach(a => {
                if (a.teacherName) allIndividualTeachers.add(a.teacherName.trim());
            });
        } else if (allowDefaultTeacherFallback) {
            Object.keys(teacherAllocations).forEach(t => allIndividualTeachers.add(t));
        }

        const days = activeDays && activeDays.length > 0 ? activeDays : ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার"];
        const classes = Object.keys(routine);
        const periodColumns = columns.filter(c => c.type === 'period');
        const periodsCount = Math.max(periodColumns.length, 1);

        classes.forEach(cls => {
            days.forEach(day => {
                const dayRoutine = routine[cls]?.[day];
                if (dayRoutine) {
                    dayRoutine.forEach(cell => {
                        if (cell) {
                            const { teacher } = parseSubjectTeacher(cell);
                            if (teacher) {
                                teacher.split('/').forEach(t => {
                                    const trimmedTeacher = t.trim();
                                    if (trimmedTeacher && !allIndividualTeachers.has(trimmedTeacher)) {
                                        allIndividualTeachers.add(trimmedTeacher);
                                    }
                                });
                            }
                        }
                    });
                }
            });
        });

        allIndividualTeachers.forEach(t => {
            const dailyObj: { [day: string]: { classes: string[], before: number, after: number } } = {};
            const schedObj: { [day: string]: string[] } = {};
            days.forEach(d => {
                dailyObj[d] = { classes: [], before: 0, after: 0 };
                schedObj[d] = Array(periodsCount).fill('');
            });
            teacherStats[t] = {
                total: 0,
                daily: dailyObj,
                fullSchedule: schedObj
            };
        });
        
        const sortedTeachers = Array.from(allIndividualTeachers).sort();
        const teacherColorMap = new Map<string, string>();
        sortedTeachers.forEach((teacher, index) => {
            teacherColorMap.set(teacher, colorPalette[index % colorPalette.length]);
        });

        // Calculate break position and consecutive period pairs dynamically from columns
        const breakIndexInColumns = columns.findIndex(c => c.type === 'break');
        let periodBeforeBreak = -1;
        let periodAfterBreak = -1;
        if (breakIndexInColumns !== -1) {
            periodBeforeBreak = columns.slice(0, breakIndexInColumns).filter(c => c.type === 'period').length - 1;
            periodAfterBreak = periodBeforeBreak + 1;
        }

        const consecutivePairs: [number, number][] = [];
        for (let p = 0; p < periodsCount - 1; p++) {
            if (p === periodBeforeBreak && p + 1 === periodAfterBreak) continue;
            consecutivePairs.push([p, p + 1]);
        }
        
        days.forEach(day => {
            const teachersBeforeBreak = new Map<string, string[]>();
            const teachersAfterBreak = new Map<string, string[]>();

            for (let periodIdx = 0; periodIdx < periodsCount; periodIdx++) {
                const periodTeachers = new Map<string, string>();
                classes.forEach(cls => {
                    const cell = routine[cls]?.[day]?.[periodIdx];
                    if (cell) {
                        const { subject, teacher } = parseSubjectTeacher(cell);
                        if (teacher) {
                            teacher.split('/').forEach(t => {
                                const trimmedTeacher = t.trim();
                                if (!trimmedTeacher) return;

                                if (teacherStats[trimmedTeacher]?.fullSchedule?.[day]) {
                                    teacherStats[trimmedTeacher].fullSchedule[day][periodIdx] = `${subject}|${cls}`;
                                }

                                if (periodTeachers.has(trimmedTeacher)) {
                                    teacherClashes.add(`${cls}-${day}-${periodIdx}`);
                                    const existingCls = periodTeachers.get(trimmedTeacher)!;
                                    teacherClashes.add(`${existingCls}-${day}-${periodIdx}`);
                                } else {
                                    periodTeachers.set(trimmedTeacher, cls);
                                }

                                if (periodBeforeBreak >= 0 && periodIdx === periodBeforeBreak) { 
                                    if (!teachersBeforeBreak.has(trimmedTeacher)) teachersBeforeBreak.set(trimmedTeacher, []);
                                    teachersBeforeBreak.get(trimmedTeacher)!.push(cls);
                                } else if (periodAfterBreak >= 0 && periodIdx === periodAfterBreak) { 
                                    if (!teachersAfterBreak.has(trimmedTeacher)) teachersAfterBreak.set(trimmedTeacher, []);
                                    teachersAfterBreak.get(trimmedTeacher)!.push(cls);
                                }
                            })
                        }
                    }
                });
            }

            if (periodBeforeBreak >= 0 && periodAfterBreak >= 0) {
                teachersBeforeBreak.forEach((classesBefore, teacher) => {
                    if (teachersAfterBreak.has(teacher)) {
                        const classesAfter = teachersAfterBreak.get(teacher)!;
                        classesBefore.forEach(cls => breakClashes.add(`${cls}-${day}-${periodBeforeBreak}`));
                        classesAfter.forEach(cls => breakClashes.add(`${cls}-${day}-${periodAfterBreak}`));
                    }
                });
            }
        });

        classes.forEach(cls => {
            classStats[cls] = {};
            const subjectsInClass = getSubjects(cls);
            days.forEach(day => {
                const dayRoutine = routine[cls]?.[day];
                if (dayRoutine) {
                    const subjectCountInDay = new Map<string, number[]>();

                    dayRoutine.forEach((cell, periodIdx) => {
                        const { subject, teacher } = parseSubjectTeacher(cell);
                        if (!subject && !teacher) return;

                        const subjectsInCell = subject.split('/').map(s => s.trim()).filter(Boolean);
                        const subjectsForStatsCount = (cls === '9' || cls === '10') && subjectsInCell.length > 1
                            ? [subjectsInCell[0]]
                            : subjectsInCell;

                        subjectsForStatsCount.forEach(s => {
                            const normalizedSubject = normalizeSubjectName(s);
                            const subjectInfo = subjectsInClass.find(sub => normalizeSubjectName(sub.name) === normalizedSubject);
                            
                            const statKey = subjectInfo ? subjectInfo.name : normalizedSubject;
                            if (!classStats[cls][statKey]) classStats[cls][statKey] = 0;
                            classStats[cls][statKey] += 1;
                        });

                        subjectsInCell.forEach(s => {
                            const normKey = normalizeSubjectName(s);
                            if (!subjectCountInDay.has(normKey)) {
                                subjectCountInDay.set(normKey, []);
                            }
                            subjectCountInDay.get(normKey)!.push(periodIdx);
                        });

                        if (teacher) {
                            teacher.split('/').forEach(t => {
                                const trimmedTeacher = t.trim();
                                if (!trimmedTeacher || !teacherStats[trimmedTeacher]?.daily?.[day]) return;
                                
                                teacherStats[trimmedTeacher].total++;
                                teacherStats[trimmedTeacher].daily[day].classes.push(`${subject} (${cls} শ্রেণি)`);
                                if (periodBeforeBreak >= 0 ? periodIdx <= periodBeforeBreak : periodIdx < 3) {
                                    teacherStats[trimmedTeacher].daily[day].before++;
                                } else {
                                    teacherStats[trimmedTeacher].daily[day].after++;
                                }
                            });
                        }
                        
                        if (subject && teacher) {
                            const teachersInCell = teacher.split('/').map(t => t.trim()).filter(Boolean);
                            const classNumber = cls.split('-')[0];

                            if (activeAllocationsList && activeAllocationsList.length > 0) {
                                const classAllocs = activeAllocationsList.filter(a => a.className === classNumber);
                                if (classAllocs.length > 0) {
                                    teachersInCell.forEach(t => {
                                        const isAllocated = classAllocs.some(a =>
                                            (a.teacherName === t || a.teacherName.includes(t) || t.includes(a.teacherName)) &&
                                            subjectsMatchForClass(a.subjectName, subject, classNumber)
                                        );
                                        if (!isAllocated) {
                                            teacherSubjectMismatchClashes.add(`${cls}-${day}-${periodIdx}`);
                                        }
                                    });
                                }
                            } else if (allowDefaultTeacherFallback) {
                                const subjectsInCellNormalized = subjectsInCell.map(s => normalizeSubjectName(s));
                                teachersInCell.forEach(t => {
                                    if (!teacherAllocations[t]) return;
                                    let isAllocated = false;
                                    for (const subj of subjectsInCellNormalized) {
                                        if (teacherAllocations[t][subj]?.includes(classNumber)) {
                                            isAllocated = true;
                                            break;
                                        }
                                    }
                                    if (!isAllocated) {
                                        teacherSubjectMismatchClashes.add(`${cls}-${day}-${periodIdx}`);
                                    }
                                });
                            }
                        }
                    });

                    // Populate same-day subject repetition clashes
                    subjectCountInDay.forEach((indices) => {
                        if (indices.length > 1) {
                            indices.forEach(idx => subjectRepetitionClashes.add(`${cls}-${day}-${idx}`));
                        }
                    });

                    // Check consecutive class clashes using column-derived adjacent period pairs
                    consecutivePairs.forEach(([p1, p2]) => {
                        const cell1 = dayRoutine[p1];
                        const cell2 = dayRoutine[p2];
                        if (!cell1 || !cell2) return;

                        const teacher1 = parseSubjectTeacher(cell1).teacher;
                        const teacher2 = parseSubjectTeacher(cell2).teacher;
                        if (teacher1 && teacher2) {
                            const teachers1 = teacher1.split('/').map(t => t.trim()).filter(Boolean);
                            const teachers2 = teacher2.split('/').map(t => t.trim()).filter(Boolean);
                            const hasOverlap = teachers1.some(t => teachers2.includes(t));
                            if (hasOverlap) {
                                consecutiveClassClashes.add(`${cls}-${day}-${p1}`);
                                consecutiveClassClashes.add(`${cls}-${day}-${p2}`);
                            }
                        }
                    });
                }
            });
        });

        return { conflicts: { teacherClashes, consecutiveClassClashes, breakClashes, subjectRepetitionClashes, teacherSubjectMismatchClashes }, stats: { teacherStats, classStats }, teacherColorMap };
    }, [routine, columns, activeDays, activeAllocationsList, allowDefaultTeacherFallback]);

    return analysis;
};

const ProxyManagementTab = ({ routineData, academicYear }: { routineData: Record<string, Record<string, string[]>>, academicYear: string }) => {
    const db = useFirestore();
    const { toast } = useToast();
    const { hasPermission } = useAuth();
    const [selectedDate, setSelectedDate] = useState<Date | undefined>(new Date());
    const [absentTeacher, setAbsentTeacher] = useState<string>('');
    const [allStaff, setAllStaff] = useState<Staff[]>([]);
    const [leaveTeachers, setLeaveTeachers] = useState<{id: string, name: string}[]>([]);
    const [proxies, setProxies] = useState<ProxyClass[]>([]);
    const [selections, setSelections] = useState<Map<string, string>>(new Map());
    const [isSaving, setIsSaving] = useState<string | null>(null);
    const [isFetchingLeave, setIsFetchingLeave] = useState(false);

    const canManageProxy = hasPermission('manage:proxy-classes');
    const dayName = selectedDate ? dayMap[selectedDate.getDay()] : '';
    const isWeekend = dayName === 'শুক্রবার' || dayName === 'শনিবার';
    
    const availableTeachersInRoutine = useMemo(() => {
        const teachers = new Set<string>();
        Object.keys(routineData).forEach(cls => {
            if (dayName && routineData[cls][dayName]) {
                routineData[cls][dayName].forEach(cell => {
                    const { teacher } = parseSubjectTeacher(cell);
                    if (teacher) teacher.split('/').forEach(t => teachers.add(t.trim()));
                });
            }
        });
        return Array.from(teachers).sort();
    }, [routineData, dayName]);

    const getBusyTeachersForPeriod = useCallback((periodIdx: number) => {
        if (!dayName || !routineData || !routineData['6']) return new Set<string>();
        const busy = new Set<string>();
        Object.keys(routineData).forEach(cls => {
            const cell = routineData[cls][dayName]?.[periodIdx];
            if (cell) {
                const { teacher } = parseSubjectTeacher(cell);
                if (teacher) {
                    teacher.split('/').forEach(t => {
                        const trimmed = t.trim();
                        if (trimmed) busy.add(trimmed);
                    });
                }
            }
        });
        return busy;
    }, [dayName, routineData]);

    useEffect(() => {
        if (!db || !selectedDate) return;
        const dateStr = format(selectedDate, 'yyyy-MM-dd');
        setIsFetchingLeave(true);

        const fetchLeaveAndStaff = async () => {
            try {
                const [attRecord, allStaffData] = await Promise.all([
                    getStaffAttendanceByDate(db, dateStr),
                    getStaff(db)
                ]);
                setAllStaff(allStaffData);

                if (attRecord) {
                    const leaveList = attRecord.attendance
                        .filter(a => a.status === 'leave')
                        .map(l => {
                            const s = allStaffData.find(st => st.id === l.staffId);
                            return { id: l.staffId, name: s?.nameBn || 'অজানা' };
                        });
                    setLeaveTeachers(leaveList);
                } else {
                    setLeaveTeachers([]);
                }
            } catch (e) {
                console.error(e);
            }
            setIsFetchingLeave(false);
        };

        fetchLeaveAndStaff();

        const q = query(
            collection(db, 'proxyClasses'),
            where("date", "==", dateStr),
            where("academicYear", "==", academicYear)
        );

        const unsubscribe = onSnapshot(q, (snapshot) => {
            setProxies(snapshot.docs.map(doc => {
                const data = doc.data();
                return { id: doc.id, ...data } as ProxyClass;
            }));
        });

        return () => unsubscribe();
    }, [db, selectedDate, academicYear]);

    const classesToProxy = useMemo(() => {
        if (!absentTeacher || !dayName) return [];
        const items: any[] = [];
        Object.keys(routineData).forEach(cls => {
            if (routineData[cls][dayName]) {
                routineData[cls][dayName].forEach((cell, idx) => {
                    const { teacher, subject } = parseSubjectTeacher(cell);
                    if (teacher?.includes(absentTeacher)) {
                        items.push({ className: cls, periodIndex: idx, subject, originalTeacher: absentTeacher });
                    }
                });
            }
        });
        return items;
    }, [absentTeacher, dayName, routineData]);

    const handleAssignProxy = (item: any) => {
        if (!db || !selectedDate) return;
        
        if (!canManageProxy) {
            toast({ variant: 'destructive', title: 'দুঃখিত, আপনার এটি করার অনুমতি নেই।' });
            return;
        }

        const selectionKey = `${item.className}-${item.periodIndex}`;
        const proxyTeacher = selections.get(selectionKey);

        if (!proxyTeacher) {
            toast({ variant: 'destructive', title: 'বদলি শিক্ষক নির্বাচন করুন' });
            return;
        }

        setIsSaving(selectionKey);
        const dateStr = format(selectedDate, 'yyyy-MM-dd');
        const newProxy: NewProxyData = {
            date: dateStr,
            academicYear,
            className: item.className,
            periodIndex: item.periodIndex,
            originalTeacher: item.originalTeacher,
            proxyTeacher,
            subject: item.subject
        };

        saveProxyClass(db, newProxy);
        toast({ title: 'বদলি শিক্ষক নিয়োগ সম্পন্ন' });
        setTimeout(() => setIsSaving(null), 500);
    };

    const handleDeleteProxy = (id: string) => {
        if (!db) return;
        if (!canManageProxy) {
            toast({ variant: 'destructive', title: 'দুঃখিত, আপনার এটি করার অনুমতি নেই।' });
            return;
        }
        deleteProxyClass(db, id);
        toast({ title: 'বদলি নিয়োগ বাতিল করা হয়েছে' });
    };

    const boardData = useMemo(() => {
        const columns = periodLabels.map((label, idx) => ({
            label,
            idx,
            items: proxies.filter(p => p.periodIndex === idx)
        }));
        return columns;
    }, [proxies]);

    return (
        <div className="space-y-8 animate-in fade-in duration-500">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 p-6 border rounded-xl bg-white shadow-sm">
                <div className="space-y-2">
                    <Label className="font-bold text-primary flex items-center gap-2"><CalendarClock className="h-4 w-4" /> তারিখ নির্বাচন</Label>
                    <DatePicker value={selectedDate} onChange={setSelectedDate} />
                    {isWeekend && <p className="text-[10px] text-red-600 font-bold">আজ সাপ্তাহিক ছুটি!</p>}
                </div>
                
                <div className="space-y-4 md:col-span-2">
                    <div className="space-y-2">
                        <Label className="font-bold text-red-600 flex items-center gap-2">
                            <UserX className="h-4 w-4" /> অনুপস্থিত শিক্ষক নির্বাচন করুন
                        </Label>
                        
                        {/* Auto-suggest from attendance */}
                        {leaveTeachers.length > 0 && (
                            <div className="p-3 bg-rose-50 border border-rose-100 rounded-lg space-y-2">
                                <p className="text-[10px] font-black text-rose-700 uppercase tracking-wider flex items-center gap-1">
                                    <Info className="h-3 w-3" /> হাজিরা অনুযায়ী ছুটিতে আছেন:
                                </p>
                                <div className="flex flex-wrap gap-2">
                                    {leaveTeachers.map(t => (
                                        <Button 
                                            key={t.id} 
                                            variant={absentTeacher === t.name ? "default" : "outline"}
                                            size="sm" 
                                            className={cn(
                                                "h-8 text-xs font-black shadow-sm transition-all",
                                                absentTeacher === t.name ? "bg-rose-600 hover:bg-rose-700" : "bg-white border-rose-200 text-rose-700 hover:bg-rose-100"
                                            )}
                                            onClick={() => setAbsentTeacher(t.name)}
                                        >
                                            {t.name}
                                        </Button>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="flex gap-2">
                            <Select value={absentTeacher} onValueChange={setAbsentTeacher} disabled={isWeekend}>
                                <SelectTrigger className="flex-1 bg-white">
                                    <SelectValue placeholder={isFetchingLeave ? "লোড হচ্ছে..." : "শিক্ষক নির্বাচন করুন (ম্যানুয়ালি)"} />
                                </SelectTrigger>
                                <SelectContent>
                                    {availableTeachersInRoutine.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                                </SelectContent>
                            </Select>
                            {absentTeacher && (
                                <Button variant="ghost" onClick={() => setAbsentTeacher('')} className="text-[10px] h-10 font-bold">ক্লিয়ার</Button>
                            )}
                        </div>
                        <p className="text-[10px] text-muted-foreground italic font-medium">
                            {dayName ? `${dayName} দিনের রুটিন অনুযায়ী ক্লাসগুলো নিচে দেখা যাবে।` : 'তারিখ সিলেক্ট করুন।'}
                        </p>
                    </div>
                </div>
            </div>

            {absentTeacher && classesToProxy.length > 0 && (
                <Card className="border-2 border-dashed border-primary/20 bg-primary/5">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-lg flex items-center gap-2">
                            <Plus className="h-5 w-5" /> বদলি ক্লাস এসাইন করুন: <span className="text-rose-700 font-black">{absentTeacher}</span>
                        </CardTitle>
                        <CardDescription>নিচে {absentTeacher} এর সকল ক্লাস পিরিয়ড অনুযায়ী দেখা যাচ্ছে।</CardDescription>
                    </CardHeader>
                    <CardContent className="pt-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            {classesToProxy.map((item, idx) => {
                                const selectionKey = `${item.className}-${item.periodIndex}`;
                                const isAssigned = proxies.some(p => p.className === item.className && p.periodIndex === item.periodIndex);
                                const busyTeachersShortNames = getBusyTeachersForPeriod(item.periodIndex);
                                
                                const freeTeachers = allStaff.filter(s => {
                                    if (s.staffType !== 'teacher') return false;
                                    const isTheAbsentTeacher = s.nameBn.includes(absentTeacher) || absentTeacher.includes(s.nameBn);
                                    if (isTheAbsentTeacher) return false;
                                    
                                    const isBusy = Array.from(busyTeachersShortNames).some(busyName => 
                                        s.nameBn.includes(busyName) || busyName.includes(s.nameBn)
                                    );
                                    return !isBusy;
                                });

                                return (
                                    <div key={idx} className="p-4 border rounded-lg bg-white space-y-3 shadow-sm transition-all hover:ring-2 hover:ring-primary/20">
                                        <div className="flex justify-between items-start">
                                            <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 font-black">{periodLabels[item.periodIndex]} পিরিয়ড</Badge>
                                            <span className="text-xs font-black text-slate-700 uppercase tracking-tighter">{classNamesMap[item.className]} শ্রেণি</span>
                                        </div>
                                        <p className="font-bold text-sm bg-muted/20 p-2 rounded">{item.subject}</p>
                                        <div className="space-y-1">
                                            <Label className="text-[10px] uppercase font-black text-muted-foreground">বদলি শিক্ষক (যারা ফ্রি আছেন)</Label>
                                            <Select 
                                                disabled={isAssigned || isSaving === selectionKey || !canManageProxy}
                                                value={selections.get(selectionKey) || ""}
                                                onValueChange={(val) => setSelections(prev => new Map(prev).set(selectionKey, val))}
                                            >
                                                <SelectTrigger className="h-9 text-xs border-2">
                                                    <SelectValue placeholder={isAssigned ? "ইতিমধ্যে নিয়োগকৃত" : "ফ্রি শিক্ষক নির্বাচন"} />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {freeTeachers.length === 0 ? (
                                                        <SelectItem value="none" disabled>এই পিরিয়ডে কেউ ফ্রি নেই</SelectItem>
                                                    ) : (
                                                        freeTeachers.map(s => (
                                                            <SelectItem key={s.id} value={s.nameBn}>{s.nameBn}</SelectItem>
                                                        ))
                                                    )}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        
                                        {!isAssigned ? (
                                            <Button 
                                                size="sm" 
                                                className="w-full h-9 text-xs gap-2 font-black shadow-md"
                                                onClick={() => handleAssignProxy(item)}
                                                disabled={isSaving === selectionKey || !selections.get(selectionKey) || !canManageProxy}
                                            >
                                                {isSaving === selectionKey ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                                                নিয়োগ নিশ্চিত করুন
                                            </Button>
                                        ) : (
                                            <div className="p-2 bg-emerald-50 rounded border border-emerald-100 flex items-center justify-center gap-2">
                                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                                <span className="text-[10px] text-emerald-700 font-black">নিয়োগ সম্পন্ন হয়েছে</span>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </CardContent>
                </Card>
            )}

            <div className="space-y-4">
                <div className="flex items-center justify-between px-2">
                    <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
                        <LayoutGrid className="h-5 w-5 text-primary" /> বদলি ক্লাস বোর্ড (পিরিয়ড ভিত্তিক)
                    </h3>
                    <Badge variant="outline" className="font-black border-primary text-primary bg-primary/5">
                        মোট {toBengaliNumber(proxies.length)} টি ক্লাস
                    </Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 overflow-x-auto pb-6 scrollbar-none">
                    {boardData.map((col) => (
                        <div key={col.idx} className="flex flex-col gap-3 min-w-[200px]">
                            <div className="p-3 bg-slate-800 text-white rounded-lg font-black text-sm text-center shadow-md">
                                {col.label} পিরিয়ড
                            </div>
                            <div className="flex flex-col gap-3">
                                {col.items.length === 0 ? (
                                    <div className="h-24 border-2 border-dashed rounded-xl flex items-center justify-center text-[10px] text-muted-foreground bg-white/50 italic text-center px-6">
                                        কোনো বদলি ক্লাস নির্ধারিত নেই
                                    </div>
                                ) : (
                                    col.items.map(proxy => (
                                        <div key={proxy.id} className="p-4 border-2 border-emerald-200 rounded-xl bg-white shadow-lg relative group animate-in slide-in-from-bottom-2 duration-300">
                                            {canManageProxy && (
                                                <Button 
                                                    variant="ghost" 
                                                    size="icon" 
                                                    className="absolute -top-2 -right-2 h-7 w-7 rounded-full bg-red-100 text-red-600 shadow-md opacity-0 group-hover:opacity-100 transition-opacity z-10 hover:bg-red-200"
                                                    onClick={() => handleDeleteProxy(proxy.id)}
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            )}
                                            <div className="text-[10px] font-black text-primary mb-2 uppercase border-b pb-1">{classNamesMap[proxy.className]} শ্রেণি</div>
                                            <p className="text-xs font-black leading-tight text-slate-900 mb-3">{proxy.subject}</p>
                                            <div className="space-y-1.5 pt-2 border-t border-dashed">
                                                <div className="flex items-center justify-between text-[9px] font-bold">
                                                    <span className="text-muted-foreground">মূল শিক্ষক:</span>
                                                    <span className="text-rose-600">{proxy.originalTeacher}</span>
                                                </div>
                                                <div className="flex items-center justify-between text-[9px] font-black">
                                                    <span className="text-muted-foreground">বদলি শিক্ষক:</span>
                                                    <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">{proxy.proxyTeacher}</span>
                                                </div>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};

const TeacherAllocationTab = ({
    staffList,
    routineData,
    academicYear,
    initialScope = 'main',
    initialFormat = 'day',
    initialClass = '6',
    onAllocationUpdated
}: {
    staffList: Staff[];
    routineData: Record<string, Record<string, string[]>>;
    academicYear: string;
    initialScope?: RoutineScope;
    initialFormat?: RoutineFormat;
    initialClass?: string;
    onAllocationUpdated?: () => void;
}) => {
    const db = useFirestore();
    const { toast } = useToast();
    const { hasPermission } = useAuth();
    const isEn = typeof document !== 'undefined' && document.cookie.includes('googtrans=/bn/en');

    const getTeacherDisplayName = (teacherNameBn: string) => {
        if (!isEn) return teacherNameBn;
        const staff = staffList.find(s => 
            s.nameBn?.trim() === teacherNameBn?.trim() || 
            (s.nameBn && teacherNameBn && (teacherNameBn.includes(s.nameBn) || s.nameBn.includes(teacherNameBn)))
        );
        if (staff && staff.nameEn && staff.nameEn.trim()) {
            return staff.nameEn.trim();
        }
        return teacherNameBn;
    };
    
    const [selectedTeacher, setSelectedTeacher] = useState<string>('');
    const [selectedClass, setSelectedClass] = useState<string>(initialClass && initialClass !== 'all' ? initialClass : '6');
    const [showAllClassesInTable, setShowAllClassesInTable] = useState<boolean>(false);
    const [allocationScope, setAllocationScope] = useState<RoutineScope>(initialScope);
    const [allocationFormat, setAllocationFormat] = useState<RoutineFormat>(initialFormat);
    const allocationRoutineType: RoutineTypeKey = getRoutineTypeKey(allocationScope, allocationFormat);
    const [subjectPopupOpen, setSubjectPopupOpen] = useState(false);
    const [checkedSubjects, setCheckedSubjects] = useState<string[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    
    const [allocations, setAllocations] = useState<TeacherAllocationRecord[]>([]);

    const fetchAllocations = useCallback(async () => {
        if (!db) return;
        setIsLoading(true);
        const data = await getTeacherAllocations(db, academicYear);
        
        // Scan current main day routine to find implicit allocations ONLY if DB has zero records for a teacher
        const scanned: Record<string, Set<string>> = {};
        Object.keys(routineData).forEach(cls => {
            Object.values(routineData[cls]).forEach(dayPeriods => {
                dayPeriods.forEach(cell => {
                    const { subject, teacher } = parseSubjectTeacher(cell);
                    if (teacher && subject) {
                        teacher.split('/').forEach(t => {
                            const name = t.trim();
                            if (!name) return;
                            if (!scanned[name]) scanned[name] = new Set();
                            scanned[name].add(`${cls}|${subject}`);
                        });
                    }
                });
            });
        });

        const merged: TeacherAllocationRecord[] = [];
        const seenTeachers = new Set<string>();
        
        staffList
            .filter(s => s.staffType === 'teacher' && s.nameBn && s.nameBn.trim() !== '' && s.nameBn.toLowerCase() !== 'no data')
            .forEach(staff => {
                if (seenTeachers.has(staff.nameBn)) return;
                seenTeachers.add(staff.nameBn);

                const dbRecord = data.find(r => r.teacherName === staff.nameBn);
                const allocationMap = new Map<string, SubjectAllocation>();
                
                if (dbRecord) {
                    dbRecord.allocations.forEach(a => {
                        const rt = getAllocationRoutineType(a);
                        const sc: RoutineScope = rt.startsWith('standalone') ? 'standalone' : 'main';
                        allocationMap.set(`${rt}|${a.className}|${normalizeSubjectName(a.subjectName)}`, {
                            className: a.className,
                            subjectName: a.subjectName,
                            scope: sc,
                            routineType: rt,
                        });
                    });
                } else if (data.length === 0) {
                    // Initial seed ONLY for main_day when no DB allocation records exist at all yet
                    Object.keys(scanned).forEach(shortName => {
                        if (staff.nameBn.includes(shortName) || shortName.includes(staff.nameBn)) {
                            scanned[shortName].forEach(item => {
                                const [cls, sub] = item.split('|');
                                allocationMap.set(`main_day|${cls}|${normalizeSubjectName(sub)}`, {
                                    className: cls,
                                    subjectName: sub,
                                    scope: 'main',
                                    routineType: 'main_day'
                                });
                            });
                        }
                    });
                }

                merged.push({
                    teacherName: staff.nameBn,
                    academicYear,
                    allocations: Array.from(allocationMap.values())
                });
            });

        setAllocations(merged);
        setIsLoading(false);
    }, [db, academicYear, routineData, staffList]);

    useEffect(() => { fetchAllocations(); }, [fetchAllocations]);

    // Subjects already allocated to OTHER teachers in the selected class & routineType
    const allocatedToOtherTeachersInClass = useMemo(() => {
        const set = new Set<string>();
        allocations.forEach(rec => {
            if (rec.teacherName === selectedTeacher) return;
            rec.allocations.forEach(a => {
                if (a.className === selectedClass && getAllocationRoutineType(a) === allocationRoutineType) {
                    set.add(normalizeSubjectName(a.subjectName));
                }
            });
        });
        return set;
    }, [allocations, selectedClass, allocationRoutineType, selectedTeacher]);

    const getTeacherSubjectsForClassAndType = useCallback((teacherName: string, cls: string, rt: RoutineTypeKey) => {
        const record = allocations.find(r => r.teacherName === teacherName);
        if (!record) return [];
        return record.allocations
            .filter(a => a.className === cls && getAllocationRoutineType(a) === rt)
            .map(a => a.subjectName);
    }, [allocations]);

    const currentTeacherSubjectsInClass = useMemo(() => {
        return getTeacherSubjectsForClassAndType(selectedTeacher, selectedClass, allocationRoutineType);
    }, [getTeacherSubjectsForClassAndType, selectedTeacher, selectedClass, allocationRoutineType]);

    const availableSubjectsForClass = useMemo(() => {
        return getSubjects(selectedClass).filter(s => !allocatedToOtherTeachersInClass.has(normalizeSubjectName(s.name)));
    }, [selectedClass, allocatedToOtherTeachersInClass]);

    const openSubjectPopup = (teacherOverride?: string) => {
        const targetTeacher = teacherOverride || selectedTeacher;
        if (!targetTeacher) {
            toast({ variant: 'destructive', title: 'প্রথমে শিক্ষক নির্বাচন করুন' });
            return;
        }
        if (teacherOverride) setSelectedTeacher(teacherOverride);
        const existingSubs = getTeacherSubjectsForClassAndType(targetTeacher, selectedClass, allocationRoutineType);
        setCheckedSubjects(existingSubs);
        setSubjectPopupOpen(true);
    };

    const handleSaveSubjectsPopup = async () => {
        if (!db || !selectedTeacher || !selectedClass) return;
        const record = allocations.find(r => r.teacherName === selectedTeacher);
        const preservedAllocations = (record?.allocations || []).filter(
            a => !(a.className === selectedClass && getAllocationRoutineType(a) === allocationRoutineType)
        );
        const newForClassAndType: SubjectAllocation[] = checkedSubjects.map(sub => ({
            className: selectedClass,
            subjectName: sub,
            scope: allocationScope,
            routineType: allocationRoutineType
        }));
        const nextAllocations = [...preservedAllocations, ...newForClassAndType];

        setIsSaving(true);
        try {
            await saveTeacherAllocation(db, {
                teacherName: selectedTeacher,
                academicYear,
                allocations: nextAllocations
            });
            toast({
                title: `${getTeacherDisplayName(selectedTeacher)}-এর ${toBengaliNumber(checkedSubjects.length)}টি বিষয় সেট করা হয়েছে`,
                description: ROUTINE_TYPE_LABELS[allocationRoutineType]
            });
            setSubjectPopupOpen(false);
            fetchAllocations();
            onAllocationUpdated?.();
        } catch (e) {}
        setIsSaving(false);
    };

    const handleRemoveAllocation = async (teacherName: string, className: string, subjectName: string, rt: RoutineTypeKey) => {
        if (!db || !hasPermission('manage:routines')) return;
        
        const record = allocations.find(r => r.teacherName === teacherName);
        if (!record) return;

        const nextAllocations = record.allocations.filter(
            a => !(a.className === className && normalizeSubjectName(a.subjectName) === normalizeSubjectName(subjectName) && getAllocationRoutineType(a) === rt)
        );
        
        setIsSaving(true);
        try {
            await saveTeacherAllocation(db, {
                teacherName,
                academicYear,
                allocations: nextAllocations
            });
            toast({ title: 'বণ্টন মুছে ফেলা হয়েছে' });
            fetchAllocations();
            onAllocationUpdated?.();
        } catch (e) {}
        setIsSaving(false);
    };

    return (
        <div className="space-y-8 animate-in fade-in duration-500">
            <Card className="border-2 shadow-lg rounded-3xl overflow-hidden">
                <CardHeader className="bg-primary/5 border-b-2 border-primary/10">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                <CardTitle className="text-xl font-black flex items-center gap-2"><Briefcase className="h-5 w-5 text-primary" /> নতুন বিষয় বণ্টন</CardTitle>
                                <Badge className="bg-indigo-600 text-white font-black text-[11px] px-2.5 py-0.5">
                                    {ROUTINE_TYPE_LABELS[allocationRoutineType]}
                                </Badge>
                            </div>
                            <CardDescription className="font-bold mt-0.5">প্রতিটি রুটিনের ধরন ও পদ্ধতির জন্য আলাদা আলাদাভাবে শিক্ষক ও বিষয় বণ্টন সেট করুন</CardDescription>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-xs">
                                <button
                                    type="button"
                                    onClick={() => setAllocationScope('main')}
                                    className={cn(
                                        "px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer",
                                        allocationScope === 'main' ? "bg-indigo-600 text-white shadow-xs" : "text-slate-600 hover:bg-slate-100"
                                    )}
                                >
                                    🔗 মেইন রুটিন
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setAllocationScope('standalone')}
                                    className={cn(
                                        "px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer",
                                        allocationScope === 'standalone' ? "bg-purple-600 text-white shadow-xs" : "text-slate-600 hover:bg-slate-100"
                                    )}
                                >
                                    📌 স্বতন্ত্র রুটিন
                                </button>
                            </div>
                            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-xs">
                                <button
                                    type="button"
                                    onClick={() => setAllocationFormat('day')}
                                    className={cn(
                                        "px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer",
                                        allocationFormat === 'day' ? "bg-slate-800 text-white shadow-xs" : "text-slate-600 hover:bg-slate-100"
                                    )}
                                >
                                    📅 বার হিসেবে
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setAllocationFormat('date')}
                                    className={cn(
                                        "px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer",
                                        allocationFormat === 'date' ? "bg-emerald-600 text-white shadow-xs" : "text-slate-600 hover:bg-slate-100"
                                    )}
                                >
                                    📆 তারিখ হিসেবে
                                </button>
                            </div>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-6">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                        <div className="space-y-2">
                            <Label className="font-bold">শিক্ষক নির্বাচন</Label>
                            <Select value={selectedTeacher} onValueChange={setSelectedTeacher}>
                                <SelectTrigger className="bg-white"><SelectValue placeholder="শিক্ষক" /></SelectTrigger>
                                <SelectContent>
                                    {staffList.filter(s => s.staffType === 'teacher' && s.nameBn && s.nameBn.toLowerCase() !== 'no data').map((s, idx) => (
                                        <SelectItem key={`${s.id || s.nameBn}-${idx}`} value={s.nameBn} className="notranslate" translate="no">{getTeacherDisplayName(s.nameBn)}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label className="font-bold">শ্রেণি</Label>
                            <Select value={selectedClass} onValueChange={setSelectedClass}>
                                <SelectTrigger className="bg-white"><SelectValue /></SelectTrigger>
                                <SelectContent>{Object.entries(classNamesMap).map(([v, l]) => <SelectItem key={v} value={v}>{isEn ? `Class ${v}` : `${l} শ্রেণি`}</SelectItem>)}</SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label className="font-bold">বিষয়সমূহ (একবারে একাধিক)</Label>
                            <Button
                                type="button"
                                onClick={() => openSubjectPopup()}
                                disabled={isSaving || !selectedTeacher}
                                className="w-full font-black h-10 shadow-md bg-indigo-600 hover:bg-indigo-700 text-white"
                            >
                                <CheckCircle2 className="h-4 w-4 mr-1.5" />
                                {selectedTeacher && currentTeacherSubjectsInClass.length > 0
                                    ? `বিষয় নির্বাচন (${toBengaliNumber(currentTeacherSubjectsInClass.length)}টি সেট)`
                                    : 'বিষয় নির্বাচন করুন (পপআপ)'}
                            </Button>
                        </div>
                    </div>
                </CardContent>
            </Card>

            <Dialog open={subjectPopupOpen} onOpenChange={setSubjectPopupOpen}>
                <DialogContent className="max-w-lg font-kalpurush border-2 border-indigo-200">
                    <DialogHeader>
                        <DialogTitle className="text-lg font-black flex items-center gap-2 text-indigo-900">
                            <Briefcase className="h-5 w-5 text-indigo-600" />
                            বিষয় নির্বাচন করুন ({ROUTINE_TYPE_LABELS[allocationRoutineType]})
                        </DialogTitle>
                        <DialogDescription className="font-bold text-xs text-slate-600">
                            শিক্ষক: <span className="text-indigo-800 font-black">{getTeacherDisplayName(selectedTeacher)}</span> • শ্রেণি: <span className="text-indigo-800 font-black">{classNamesMap[selectedClass]} শ্রেণি</span>
                            <br />
                            অন্য শিক্ষকদের বরাদ্দকৃত বিষয়গুলো এখানে দেখানো হয়নি। টিক দিয়ে একসাথে সেট করুন।
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3 my-2">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-black text-slate-600">
                                মোট {toBengaliNumber(availableSubjectsForClass.length)}টি বিষয় উপলব্ধ • নির্বাচিত: {toBengaliNumber(checkedSubjects.length)}টি
                            </span>
                            {availableSubjectsForClass.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (checkedSubjects.length === availableSubjectsForClass.length) {
                                            setCheckedSubjects([]);
                                        } else {
                                            setCheckedSubjects(availableSubjectsForClass.map(s => s.name));
                                        }
                                    }}
                                    className="text-xs font-black text-indigo-600 hover:underline cursor-pointer"
                                >
                                    {checkedSubjects.length === availableSubjectsForClass.length ? 'সব বাতিল করুন' : 'সবগুলো টিক দিন'}
                                </button>
                            )}
                        </div>

                        {availableSubjectsForClass.length === 0 ? (
                            <div className="py-8 text-center text-sm font-bold text-muted-foreground border-2 border-dashed rounded-xl">
                                এই শ্রেণির সকল বিষয় ইতোমধ্যে অন্য শিক্ষকদের বরাদ্দ করা হয়েছে।
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
                                {availableSubjectsForClass.map((s, idx) => {
                                    const isChecked = checkedSubjects.some(c => normalizeSubjectName(c) === normalizeSubjectName(s.name));
                                    return (
                                        <label
                                            key={`${s.name}-${idx}`}
                                            className={cn(
                                                "flex items-center gap-2.5 p-2.5 rounded-xl border-2 cursor-pointer transition-all select-none",
                                                isChecked
                                                    ? "bg-indigo-50 border-indigo-500 text-indigo-950 shadow-xs"
                                                    : "bg-white border-slate-200 hover:border-indigo-300 text-slate-700"
                                            )}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={isChecked}
                                                onChange={() => {
                                                    const normName = normalizeSubjectName(s.name);
                                                    setCheckedSubjects(prev =>
                                                        prev.some(item => normalizeSubjectName(item) === normName)
                                                            ? prev.filter(item => normalizeSubjectName(item) !== normName)
                                                            : [...prev, s.name]
                                                    );
                                                }}
                                                className="h-4 w-4 accent-indigo-600 rounded cursor-pointer shrink-0"
                                            />
                                            <span className="text-xs font-black leading-tight">{s.name}</span>
                                        </label>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => setSubjectPopupOpen(false)} className="font-bold">
                            বাতিল
                        </Button>
                        <Button
                            type="button"
                            onClick={handleSaveSubjectsPopup}
                            disabled={isSaving}
                            className="font-black bg-indigo-600 hover:bg-indigo-700 text-white"
                        >
                            {isSaving ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Save className="h-4 w-4 mr-1.5" />}
                            নিশ্চিত ও সেভ করুন ({toBengaliNumber(checkedSubjects.length)}টি)
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <div className="w-full space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <span className="text-xs font-black text-slate-700">
                        দেখানো হচ্ছে: <span className="text-indigo-700">{showAllClassesInTable ? 'সকল শ্রেণি' : `${classNamesMap[selectedClass]} শ্রেণি`}</span> • {ROUTINE_TYPE_LABELS[allocationRoutineType]}
                    </span>
                    <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
                        <button
                            type="button"
                            onClick={() => setShowAllClassesInTable(false)}
                            className={cn(
                                "px-2.5 py-1 rounded-lg text-xs font-black transition-all cursor-pointer",
                                !showAllClassesInTable ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"
                            )}
                        >
                            শুধু {classNamesMap[selectedClass]} শ্রেণি
                        </button>
                        <button
                            type="button"
                            onClick={() => setShowAllClassesInTable(true)}
                            className={cn(
                                "px-2.5 py-1 rounded-lg text-xs font-black transition-all cursor-pointer",
                                showAllClassesInTable ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-100"
                            )}
                        >
                            সকল শ্রেণি
                        </button>
                    </div>
                </div>
                {isLoading ? (
                    <div className="text-center py-20 italic">তথ্য লোড হচ্ছে...</div>
                ) : (
                    <div className="overflow-x-auto border-2 border-black rounded-2xl bg-white shadow-xl">
                        <table className="w-full border-collapse">
                            <thead>
                                <tr className="bg-indigo-600 text-white border-b-2 border-black text-sm">
                                    <th className="p-3.5 border-r-2 border-black text-center font-black w-16">ক্রমিক</th>
                                    <th className="p-3.5 border-r-2 border-black text-left font-black w-60">শিক্ষকের নাম</th>
                                    <th className="p-3.5 border-r-2 border-black text-left font-black">
                                        বণ্টনকৃত বিষয়সমূহ ({showAllClassesInTable ? 'সকল শ্রেণি' : `${classNamesMap[selectedClass]} শ্রেণি`} • {ROUTINE_TYPE_LABELS[allocationRoutineType]})
                                    </th>
                                    <th className="p-3.5 border-r-2 border-black text-center font-black w-24">মোট বিষয়</th>
                                    <th className="p-3.5 text-center font-black w-28">অ্যাকশন</th>
                                </tr>
                            </thead>
                            <TableBody>
                                {allocations.map((record, rIdx) => {
                                    const scopedAllocs = record.allocations.filter(a =>
                                        getAllocationRoutineType(a) === allocationRoutineType &&
                                        (showAllClassesInTable || a.className === selectedClass)
                                    );
                                    return (
                                        <TableRow
                                            key={`${record.teacherName || 'teacher'}-${rIdx}`}
                                            className={cn(
                                                "border-b border-slate-300 hover:bg-indigo-50/40 transition-colors",
                                                rIdx % 2 === 0 ? "bg-white" : "bg-slate-50/60"
                                            )}
                                        >
                                            <TableCell className="p-3 border-r-2 border-slate-300 text-center font-black text-xs">
                                                {toBengaliNumber(rIdx + 1)}
                                            </TableCell>
                                            <TableCell className="p-3 border-r-2 border-slate-300 align-middle">
                                                <div className="flex items-center gap-2.5">
                                                    <Avatar className="h-8 w-8 border border-indigo-200 shrink-0">
                                                        <AvatarFallback className="bg-indigo-100 text-indigo-900 font-black text-xs">
                                                            {getTeacherDisplayName(record.teacherName).charAt(0)}
                                                        </AvatarFallback>
                                                    </Avatar>
                                                    <div>
                                                        <span className="font-black text-sm text-slate-900 notranslate block" translate="no">
                                                            {getTeacherDisplayName(record.teacherName)}
                                                        </span>
                                                        <Badge variant="outline" className={cn("text-[9px] py-0 px-1.5 font-bold", allocationScope === 'standalone' ? "bg-purple-50 text-purple-700 border-purple-300" : "bg-indigo-50 text-indigo-700 border-indigo-200")}>
                                                            {ROUTINE_TYPE_LABELS[allocationRoutineType]}
                                                        </Badge>
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell className="p-3 border-r-2 border-slate-300 align-middle">
                                                {scopedAllocs.length === 0 ? (
                                                    <span className="text-xs text-muted-foreground italic font-medium">
                                                        {showAllClassesInTable
                                                            ? 'এই রুটিনের জন্য এখনো কোনো বিষয় বণ্টন করা হয়নি'
                                                            : `${classNamesMap[selectedClass]} শ্রেণির এই রুটিনে এখনো কোনো বিষয় বণ্টন করা হয়নি`}
                                                    </span>
                                                ) : (
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {scopedAllocs.map((a, idx) => (
                                                            <span
                                                                key={idx}
                                                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-xs font-bold text-indigo-950 group"
                                                            >
                                                                <span className="font-black text-blue-900">{a.subjectName}</span>
                                                                <span className="text-[10px] text-slate-500 font-medium">
                                                                    ({classNamesMap[a.className]} শ্রেণি)
                                                                </span>
                                                                <button
                                                                    type="button"
                                                                    title="মুছে ফেলুন"
                                                                    onClick={() => handleRemoveAllocation(record.teacherName, a.className, a.subjectName, allocationRoutineType)}
                                                                    className="text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                                                                >
                                                                    <Trash2 className="h-3 w-3" />
                                                                </button>
                                                            </span>
                                                        ))}
                                                    </div>
                                                )}
                                            </TableCell>
                                            <TableCell className="p-3 border-r-2 border-slate-300 text-center align-middle font-black text-sm">
                                                <Badge
                                                    variant="secondary"
                                                    className={cn(
                                                        "font-black text-xs px-2.5 py-0.5",
                                                        scopedAllocs.length > 0 ? "bg-indigo-100 text-indigo-900" : "bg-slate-100 text-slate-500"
                                                    )}
                                                >
                                                    {toBengaliNumber(scopedAllocs.length)}টি
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="p-3 text-center align-middle">
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => openSubjectPopup(record.teacherName)}
                                                    className="h-8 px-2.5 text-xs font-bold border-indigo-300 hover:bg-indigo-50 text-indigo-800"
                                                >
                                                    <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-indigo-600" /> বিষয় বণ্টন
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
};

const RoutineStatistics = ({ stats }: { stats: any }) => {
    const { teacherStats, classStats } = stats;
    const teachers = Object.keys(teacherStats).sort();
    const days = ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার"];
    const periodLabels = ["১ম", "২য়", "৩য়", "৪র্থ", "৫ম", "৬ষ্ঠ"];
    const classes = ['6', '7', '8', '9', '10'];

    const [selectedTeacher, setSelectedTeacher] = useState<string>('');

    const teacherSummary = useMemo(() => {
        if (!selectedTeacher || !teacherStats[selectedTeacher]) return null;
        const stats = teacherStats[selectedTeacher];
        let totalBefore = 0;
        let totalAfter = 0;
        Object.values(stats.daily).forEach((d: any) => {
            totalBefore += d.before;
            totalAfter += d.after;
        });
        return {
            name: selectedTeacher,
            total: stats.total,
            before: totalBefore,
            after: totalAfter
        };
    }, [selectedTeacher, teacherStats]);

    const subjectRows = [
        { key: 'বাংলা প্রথম', display: 'বাংলা ১ম' },
        { key: 'বাংলা দ্বিতীয়', display: 'বাংলা ২য়' },
        { key: 'ইংরেজি প্রথম', english: 'English 1st', display: 'ইংরেজি ১ম' },
        { key: 'ইংরেজি দ্বিতীয়', english: 'English 2nd', display: 'ইংরেজি ২য়' },
        { key: 'গণিত', display: 'গণিত' },
        { key: 'ধর্ম ও নৈতিক শিক্ষা', display: 'ধর্ম ও নৈতিক শিক্ষা' },
        { key: 'সাধারণ বিজ্ঞান', display: 'সাধারণ বিজ্ঞান' },
        { key: 'বাংলাদেশ ও বিশ্ব পরিচয়', display: 'বাংলাদেশ ও বিশ্ব পরিচয়' },
        { key: 'কৃষি শিক্ষা', display: 'কৃষি শিক্ষা' },
        { key: 'তথ্য ও যোগাযোগ প্রযুক্তি', display: 'তথ্য ও যোগাযোগ প্রযুক্তি' },
        { key: 'পদার্থ', display: 'পদার্থ' },
        { key: 'রসায়ন', display: 'রসায়ন' },
        { key: 'জীব বিজ্ঞান', display: 'জীব বিজ্ঞান' },
        { key: 'বাংলাদেশের ইতিহাস ও বিশ্বসভ্যতা', display: 'বাংলাদেশের ইতিহাস ও বিশ্বসভ্যতা' },
        { key: 'ভূগোল ও পরিবেশ', display: 'ভূগোল ও পরিবেশ' },
        { key: 'পৌরনীতি ও নাগরিকতা', display: 'পৌরনীতি ও নাগরিকতা' },
        { key: 'উচ্চতর গণিত', display: 'উচ্চতর গণিত' },
    ];

    const columnTotals = useMemo(() => {
        const totals: Record<string, number> = {};
        classes.forEach(cls => {
            totals[cls] = 0;
            subjectRows.forEach(row => {
                totals[cls] += (classStats[cls]?.[row.key] || 0);
            });
        });
        return totals;
    }, [classStats, subjectRows, classes]);

    return (
        <Accordion type="multiple" className="w-full space-y-4">
            <AccordionItem value="teacher-schedule-view" className="border-2 rounded-xl bg-white overflow-hidden shadow-sm">
                <AccordionTrigger className="text-lg font-black bg-muted/20 px-6 py-4 hover:no-underline">শিক্ষকের ব্যক্তিগত রুটিন (পিরিয়ড অনুযায়ী)</AccordionTrigger>
                <AccordionContent className="p-6 space-y-6">
                    <div className="max-w-md space-y-2">
                        <Label className="font-bold text-primary">শিক্ষক নির্বাচন করুন</Label>
                        <Select value={selectedTeacher} onValueChange={setSelectedTeacher}>
                            <SelectTrigger className="bg-white">
                                <SelectValue placeholder="শিক্ষকের নাম" />
                            </SelectTrigger>
                            <SelectContent>
                                {teachers.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>

                    {selectedTeacher ? (
                        <div className="border-2 border-green-600 rounded-lg overflow-x-auto bg-white shadow-sm">
                            <Table className="min-w-[800px]">
                                <TableHeader>
                                    <TableRow className="bg-primary text-primary-foreground">
                                        <TableCell colSpan={8} className="font-black py-4 text-center text-base">
                                            শিক্ষকের নাম: {teacherSummary?.name} | 
                                            সাপ্তাহিক মোট ক্লাস: {teacherSummary?.total.toLocaleString('bn-BD')} টি
                                        </TableCell>
                                    </TableRow>
                                    <TableRow className="bg-muted/50">
                                        <TableHead className="font-bold border-r text-center w-24">বার</TableHead>
                                        {periodLabels.map((p, i) => (
                                            <React.Fragment key={p}>
                                                <TableHead className="text-center font-bold border-r">{p} পিরিয়ড</TableHead>
                                                {i === 2 && <TableHead className="text-center font-bold bg-amber-50 text-amber-900 w-16">টিফিন</TableHead>}
                                            </React.Fragment>
                                        ))}
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {days.map(day => (
                                        <TableRow key={day} className="hover:bg-muted/30">
                                            <TableCell className="font-bold border-r text-center bg-gray-50">{day}</TableCell>
                                            {teacherStats[selectedTeacher].fullSchedule[day].map((entry: string, idx: number) => {
                                                const [subj, clsId] = entry ? entry.split('|') : ['', ''];
                                                return (
                                                    <React.Fragment key={`${day}-${idx}`}>
                                                        <TableCell className={cn(
                                                            "text-center border-r font-medium py-3 px-1",
                                                            entry ? "text-primary bg-primary/5" : "text-muted-foreground/30 font-normal"
                                                        )}>
                                                            {entry ? (
                                                                <div className="flex flex-col items-center">
                                                                    <span className="font-black text-[11px] text-blue-900 leading-tight">{subj}</span>
                                                                    <span className="text-[9px] font-bold text-muted-foreground">{classNamesMap[clsId] || clsId} শ্রেণি</span>
                                                                </div>
                                                            ) : '-'}
                                                        </TableCell>
                                                        {idx === 2 && <TableCell className="bg-amber-50/20 border-r" />}
                                                    </React.Fragment>
                                                );
                                            })}
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    ) : (
                        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground bg-muted/10 rounded-lg border-2 border-dashed">
                            <User className="h-12 w-12 mb-2 opacity-20" />
                            <p className="font-bold">শিক্ষক নির্বাচন করুন।</p>
                        </div>
                    )}
                </AccordionContent>
            </AccordionItem>

            <AccordionItem value="class-stats" className="border-2 rounded-xl bg-white overflow-hidden shadow-sm">
                <AccordionTrigger className="text-lg font-black bg-muted/20 px-6 py-4 hover:no-underline">শ্রেণি ভিত্তিক বিষয় পরিসংখ্যান</AccordionTrigger>
                <AccordionContent className="p-0">
                     <div className="overflow-x-auto">
                        <Table className="border-collapse border-slate-200 border">
                            <TableHeader>
                                <TableRow className="bg-muted/50">
                                    <TableHead className="text-center font-black border-r w-20">ক্রমিক নং</TableHead>
                                    <TableHead className="font-black border-r text-center">বিষয়ের নাম</TableHead>
                                    {classes.map(cls => (
                                        <TableHead key={cls} className="text-center font-black border-r w-24">
                                            {classNamesMap[cls]}
                                        </TableHead>
                                    ))}
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {subjectRows.map((row, index) => (
                                    <TableRow key={row.key} className="hover:bg-muted/20 h-10">
                                        <TableCell className="text-center border-r">
                                            {toBengaliNumber(index + 1).padStart(2, '০')}
                                        </TableCell>
                                        <TableCell className="border-r pl-4 font-bold">{row.display}</TableCell>
                                        {classes.map(cls => {
                                            const count = classStats[cls]?.[row.key] || 0;
                                            return (
                                                <TableCell key={cls} className="text-center border-r font-black">
                                                    {count > 0 ? toBengaliNumber(count) : ''}
                                                </TableCell>
                                            );
                                        })}
                                    </TableRow>
                                ))}
                                <TableRow className="bg-muted/30 font-black h-12">
                                    <TableCell colSpan={2} className="text-left pl-4 border-r">সাপ্তাহিক মোট ক্লাস</TableCell>
                                    {classes.map(cls => (
                                        <TableCell key={cls} className="text-center border-r text-primary">
                                            {toBengaliNumber(columnTotals[cls])}
                                        </TableCell>
                                    ))}
                                </TableRow>
                            </TableBody>
                        </Table>
                    </div>
                </AccordionContent>
            </AccordionItem>
        </Accordion>
    );
};

const CombinedRoutineTable = ({ 
    routineData, 
    conflicts, 
    isEditMode, 
    onCellChange, 
    teacherColorMap, 
    isMounted,
    columns = DEFAULT_ROUTINE_COLUMNS,
    onAddColumn,
    onDeleteColumn,
    onEditColumn,
    selectedClass = 'all',
    allocationsList = [],
    routineDays,
    onAddDay,
    onDeleteDay,
    subjectLimitsMap,
    allowDefaultTeacherFallback = true
}: { 
    routineData: Record<string, Record<string, string[]>>, 
    conflicts: any, 
    isEditMode: boolean, 
    onCellChange: (cls: string, day: string, periodIdx: number, value: string) => void, 
    teacherColorMap: Map<string, string>, 
    isMounted: boolean,
    columns?: RoutineColumnConfig[],
    onAddColumn?: (insertAfterIndex: number) => void,
    onDeleteColumn?: (col: RoutineColumnConfig, index: number) => void,
    onEditColumn?: (col: RoutineColumnConfig, index: number) => void,
    selectedClass?: string,
    allocationsList?: { className: string; subjectName: string; teacherName: string }[],
    routineDays?: string[],
    onAddDay?: () => void,
    onDeleteDay?: (day: string) => void,
    subjectLimitsMap?: Record<string, Record<string, SubjectClassLimit>>,
    allowDefaultTeacherFallback?: boolean
}) => {
    const isEn = typeof document !== 'undefined' && document.cookie.includes('googtrans=/bn/en');
    const days = routineDays && routineDays.length > 0 ? routineDays : ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার"];
    const allClasses = ['6', '7', '8', '9', '10'];
    const classes = (selectedClass && selectedClass !== 'all') ? [selectedClass] : allClasses;

    let periodCounter = 0;
    const columnsWithPeriodIdx = (columns || DEFAULT_ROUTINE_COLUMNS).map(col => {
        if (col.type === 'period') {
            const pIdx = periodCounter++;
            return { ...col, periodIdx: pIdx };
        }
        return { ...col, periodIdx: -1 };
    });

    const topScrollRef = useRef<HTMLDivElement>(null);
    const tableScrollRef = useRef<HTMLDivElement>(null);
    const topScrollInnerRef = useRef<HTMLDivElement>(null);
    const scrollSource = useRef<'top' | 'table' | null>(null);

    // Sync top scrollbar inner width with actual table scrollWidth
    useEffect(() => {
        const tableEl = tableScrollRef.current;
        if (!tableEl || !topScrollInnerRef.current) return;
        const syncWidth = () => {
            if (topScrollInnerRef.current && tableEl) {
                const nextW = tableEl.scrollWidth + 'px';
                if (topScrollInnerRef.current.style.width !== nextW) {
                    topScrollInnerRef.current.style.width = nextW;
                }
            }
        };
        syncWidth();
        const observer = new ResizeObserver(syncWidth);
        observer.observe(tableEl);
        if (tableEl.firstElementChild) {
            observer.observe(tableEl.firstElementChild);
        }
        return () => observer.disconnect();
    }, [columns, routineData, selectedClass]);

    const handleTopScroll = useCallback(() => {
        if (scrollSource.current === 'table') return;
        scrollSource.current = 'top';
        if (tableScrollRef.current && topScrollRef.current) {
            tableScrollRef.current.scrollLeft = topScrollRef.current.scrollLeft;
        }
        requestAnimationFrame(() => { scrollSource.current = null; });
    }, []);

    const handleTableScroll = useCallback(() => {
        if (scrollSource.current === 'top') return;
        scrollSource.current = 'table';
        if (topScrollRef.current && tableScrollRef.current) {
            topScrollRef.current.scrollLeft = tableScrollRef.current.scrollLeft;
        }
        requestAnimationFrame(() => { scrollSource.current = null; });
    }, []);

    return (
        <div className="w-full">
            {/* Top scrollbar - synced with table, always visible */}
            <div
                ref={topScrollRef}
                onScroll={handleTopScroll}
                className="overflow-x-scroll w-full border-x-2 border-t-2 border-green-600 rounded-t-lg bg-slate-100/50 print:hidden"
                style={{ height: '20px', overflowX: 'scroll' }}
            >
                <div ref={topScrollInnerRef} style={{ height: '1px', minWidth: '901px' }} />
            </div>
        <div ref={tableScrollRef} onScroll={handleTableScroll} className="overflow-x-scroll w-full border-2 border-green-600 rounded-b-lg shadow-inner bg-white print:rounded-lg print:border-t-2 print:overflow-visible">
           <table className="w-full caption-bottom text-sm border-collapse min-w-[900px] print:min-w-full print:text-[8px] border-green-600">
                <TableHeader>
                   <TableRow className="bg-muted/50 h-16 print:h-8">
                       <TableHead className="border-r font-bold align-middle text-center w-[90px] print:w-[60px] border-green-600 text-black">
                           বার
                       </TableHead>
                       <TableHead className="border-r font-bold align-middle text-center w-[85px] print:w-[40px] border-green-600 text-black p-1">
                           <div className="flex flex-col items-center justify-between min-h-[58px] print:min-h-0">
                               <span className="text-sm font-black text-slate-800 mt-1">শ্রেণি</span>
                               {onAddColumn && (
                                   <div className="mt-1 no-print pt-1 border-t border-slate-200/60 w-full flex justify-center">
                                       <button
                                           type="button"
                                           onClick={() => onAddColumn(-1)}
                                           className="h-5 px-1.5 text-[9px] bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded flex items-center gap-0.5 border border-emerald-200 shadow-xs cursor-pointer"
                                           title="১ম পিরিয়ডের আগে নতুন কলাম যোগ করুন"
                                       >
                                           <Plus className="w-2.5 h-2.5 text-emerald-600 stroke-[3]" />
                                           <span>+ কলাম</span>
                                       </button>
                                   </div>
                                )}
                           </div>
                       </TableHead>
                       {columnsWithPeriodIdx.map((col, index) => {
                           const isBreak = col.type === 'break';
                           return (
                               <TableHead 
                                   key={col.id} 
                                   className={cn(
                                       "border-r text-center font-bold p-1 border-green-600",
                                       isBreak ? "bg-amber-50 text-amber-900 min-w-[80px] print:w-[30px] print:text-[7px]" : "min-w-[115px] print:min-w-[70px] text-black"
                                   )}
                               >
                                   <div className="flex flex-col items-center justify-between min-h-[58px] print:min-h-0">
                                       <div className="w-full">
                                           <span className={cn("text-sm font-black leading-tight block", isBreak ? "text-amber-900" : "text-slate-800")}>
                                               {col.name}
                                           </span>
                                           {col.time && (
                                               <span className={cn("font-medium text-[10px] print:hidden block mt-0.5", isBreak ? "text-amber-700/80" : "text-muted-foreground")}>
                                                   {col.time}
                                               </span>
                                           )}
                                       </div>
                                       {(onAddColumn || onDeleteColumn || onEditColumn) && (
                                           <div className="flex items-center justify-center gap-1 mt-1 no-print pt-1 border-t border-slate-200/60 w-full">
                                               {onAddColumn && (
                                                   <button
                                                       type="button"
                                                       onClick={() => onAddColumn(index)}
                                                       className="h-5 px-1.5 text-[9px] bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded flex items-center gap-0.5 border border-emerald-200 shadow-xs cursor-pointer"
                                                       title="ডানে নতুন কলাম যোগ করুন"
                                                   >
                                                       <Plus className="w-2.5 h-2.5 text-emerald-600 stroke-[3]" />
                                                       <span>যোগ</span>
                                                   </button>
                                               )}
                                               {onEditColumn && (
                                                   <button
                                                       type="button"
                                                       onClick={() => onEditColumn(col, index)}
                                                       className="h-5 w-5 flex items-center justify-center bg-slate-50 hover:bg-slate-200 text-slate-600 rounded border border-slate-200 shadow-xs cursor-pointer"
                                                       title="নাম ও সময় পরিবর্তন"
                                                   >
                                                       <FilePen className="w-2.5 h-2.5" />
                                                   </button>
                                               )}
                                               {onDeleteColumn && (
                                                   <button
                                                       type="button"
                                                       onClick={() => onDeleteColumn(col, index)}
                                                       className="h-5 w-5 flex items-center justify-center bg-rose-50 hover:bg-rose-100 text-rose-600 rounded border border-rose-200 shadow-xs cursor-pointer"
                                                       title="এই কলামটি মুছে ফেলুন"
                                                   >
                                                       <Trash2 className="w-2.5 h-2.5 stroke-[2.5]" />
                                                   </button>
                                               )}
                                           </div>
                                       )}
                                   </div>
                               </TableHead>
                           );
                       })}
                       {onAddColumn && (
                           <TableHead className="w-20 border-r text-center font-bold border-green-600 align-middle no-print p-1 bg-emerald-50/40">
                               <button
                                   type="button"
                                   onClick={() => onAddColumn(columns.length - 1)}
                                   className="h-6 px-2 text-[10px] bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded flex items-center gap-1 transition-colors shadow-xs mx-auto whitespace-nowrap cursor-pointer"
                                   title="শেষে নতুন কলাম যোগ করুন"
                               >
                                   <Plus className="w-3 h-3 stroke-[3]" />
                                   <span>+ কলাম</span>
                               </button>
                           </TableHead>
                       )}
                   </TableRow>
               </TableHeader>
               <TableBody>
                   {days.map((day) => (
                       classes.map((cls, classIndex) => (
                           <TableRow 
                             key={`${day}-${cls}`} 
                             className={cn(
                                "h-12 print:h-7 hover:bg-muted/20 transition-colors",
                                classIndex === 0 && "border-t-[3px] border-t-green-600",
                                classIndex === classes.length - 1 && "border-b-[3px] border-b-green-600"
                             )}
                           >
                               {classIndex === 0 && (
                                    <TableCell className="font-black border-r align-middle text-center bg-gray-50 print:bg-white text-sm print:text-[10px] border-l-[4px] border-l-green-600/20 border-green-600 p-2" rowSpan={classes.length}>
                                        <div className="flex flex-col items-center justify-center gap-1">
                                            <span>{day}</span>
                                            {isEditMode && onDeleteDay && days.length > 1 && (
                                                <button
                                                    type="button"
                                                    onClick={() => onDeleteDay(day)}
                                                    className="text-[10px] text-rose-600 hover:text-rose-700 font-bold flex items-center gap-0.5 no-print cursor-pointer hover:bg-rose-50 px-1 py-0.5 rounded"
                                                    title={`‘${day}’ রো মুছুন`}
                                                >
                                                    <Trash2 className="w-3 h-3" />
                                                </button>
                                            )}
                                        </div>
                                    </TableCell>
                               )}
                               <TableCell className="font-bold border-r text-center bg-gray-50/50 print:bg-white text-xs print:text-[8px] border-green-600 notranslate" translate="no">{isEn ? `Class ${cls}` : classNamesMap[cls]}</TableCell>
                               {columnsWithPeriodIdx.map((col) => {
                                   if (col.type === 'break') {
                                       if (classIndex === 0) {
                                           return (
                                               <TableCell 
                                                   key={col.id}
                                                   className="border-r text-center bg-amber-50/30 font-black text-[11px] print:text-[8px] align-middle text-amber-800 border-green-600" 
                                                   rowSpan={classes.length}
                                               >
                                                   <div className="[writing-mode:vertical-lr] rotate-180 py-4 print:py-1 tracking-widest uppercase">
                                                       {col.time || col.name || 'টিফিন'}
                                                   </div>
                                               </TableCell>
                                           );
                                       }
                                       return null;
                                   }
                                   const periodIdx = col.periodIdx;
                                   const cellContent = (routineData[cls]?.[day] || [])[periodIdx] || '';
                                   return (
                                       <EditableCell 
                                           key={`${day}-${cls}-${col.id}-${periodIdx}`} 
                                           content={cellContent} 
                                           isEditMode={isEditMode} 
                                           onCellChange={(value) => onCellChange(cls, day, periodIdx, value)} 
                                           conflictKey={`${cls}-${day}-${periodIdx}`} 
                                           conflicts={conflicts} 
                                           teacherColorMap={teacherColorMap} 
                                           isMounted={isMounted}
                                           cls={cls}
                                           day={day}
                                           periodIdx={periodIdx}
                                           routineData={routineData}
                                           columns={columns}
                                           allocationsList={allocationsList}
                                           subjectLimitsMap={subjectLimitsMap}
                                           allowDefaultTeacherFallback={allowDefaultTeacherFallback}
                                       />
                                   );
                               })}
                               {onAddColumn && (
                                   <TableCell className="border-r text-center align-middle no-print bg-slate-50/30 p-0 border-green-600" />
                               )}
                           </TableRow>
                       ))
                   ))}
               </TableBody>
           </table>
        </div>
            {isEditMode && onAddDay && (
                <div className="flex justify-center mt-3 no-print">
                    <Button 
                        type="button" 
                        onClick={onAddDay} 
                        variant="outline" 
                        className="border-2 border-dashed border-emerald-500 text-emerald-700 hover:bg-emerald-50 font-black gap-2 h-11 px-6 rounded-xl cursor-pointer"
                    >
                        <Plus className="w-4 h-4 stroke-[3]" /> নতুন বার / রো যোগ করুন
                    </Button>
                </div>
            )}
        </div>
    );
};

const DateRoutineTable = ({
    rows,
    selectedClass = 'all',
    isEditMode,
    columns = DEFAULT_ROUTINE_COLUMNS,
    teacherColorMap,
    isMounted,
    allocationsList = [],
    mainRoutineData,
    onDateChange,
    onCellChange,
    onAddRow,
    onDeleteRow,
    onAddColumn,
    onDeleteColumn,
    onEditColumn,
    subjectLimitsMap,
    allowDefaultTeacherFallback = true
}: {
    rows: DateRoutineRow[];
    selectedClass?: string;
    isEditMode: boolean;
    columns?: RoutineColumnConfig[];
    teacherColorMap: Map<string, string>;
    isMounted: boolean;
    allocationsList?: { className: string; subjectName: string; teacherName: string }[];
    mainRoutineData?: Record<string, Record<string, string[]>>;
    onDateChange: (rowId: string, newDate: string) => void;
    onCellChange: (rowId: string, cls: string, periodIdx: number, value: string) => void;
    onAddRow?: (insertAfterIndex?: number) => void;
    onDeleteRow?: (rowId: string) => void;
    onAddColumn?: (insertAfterIndex: number) => void;
    onDeleteColumn?: (col: RoutineColumnConfig, index: number) => void;
    onEditColumn?: (col: RoutineColumnConfig, index: number) => void;
    subjectLimitsMap?: Record<string, Record<string, SubjectClassLimit>>;
    allowDefaultTeacherFallback?: boolean;
}) => {
    const isEn = typeof document !== 'undefined' && document.cookie.includes('googtrans=/bn/en');
    const allClasses = ['6', '7', '8', '9', '10'];
    const classes = (selectedClass && selectedClass !== 'all') ? [selectedClass] : allClasses;

    let periodCounter = 0;
    const columnsWithPeriodIdx = (columns || DEFAULT_ROUTINE_COLUMNS).map(col => {
        if (col.type === 'period') {
            const pIdx = periodCounter++;
            return { ...col, periodIdx: pIdx };
        }
        return { ...col, periodIdx: -1 };
    });

    const getDayNameFromDate = (dateStr: string) => {
        if (!dateStr) return '';
        const d = new Date(dateStr.replace(/-/g, '/'));
        if (isNaN(d.getTime())) return '';
        return dayMap[d.getDay()] || '';
    };

    const formatDisplayDate = (dateStr: string) => {
        if (!dateStr) return 'তারিখ নেই';
        const d = new Date(dateStr.replace(/-/g, '/'));
        if (isNaN(d.getTime())) return dateStr;
        return toBengaliNumber(format(d, 'dd-MM-yyyy'));
    };

    // Compute real-time conflicts for all date rows
    const dateConflicts = useMemo(() => {
        const teacherClashes = new Set<string>();
        const consecutiveClassClashes = new Set<string>();
        const breakClashes = new Set<string>();
        const subjectRepetitionClashes = new Set<string>();
        const teacherSubjectMismatchClashes = new Set<string>();

        const cols = columns || DEFAULT_ROUTINE_COLUMNS;
        const numPeriods = cols.filter(c => c.type === 'period').length || 6;
        const breakIndexInCols = cols.findIndex(c => c.type === 'break');
        let periodBeforeBreak = -1;
        let periodAfterBreak = -1;
        if (breakIndexInCols !== -1) {
            periodBeforeBreak = cols.slice(0, breakIndexInCols).filter(c => c.type === 'period').length - 1;
            periodAfterBreak = periodBeforeBreak + 1;
        }

        rows.forEach((row) => {
            const dayName = getDayNameFromDate(row.date);
            // 1. Teacher clashes per period across classes (and mainRoutineData on same weekday)
            for (let p = 0; p < numPeriods; p++) {
                const teacherMap = new Map<string, string[]>();
                allClasses.forEach(c => {
                    const cell = (row.classes?.[c]?.[p]) || (dayName && mainRoutineData?.[c]?.[dayName]?.[p]) || '';
                    if (cell) {
                        const { teacher } = parseSubjectTeacher(cell);
                        if (teacher) {
                            teacher.split('/').forEach(t => {
                                const tn = t.trim();
                                if (!tn) return;
                                const list = teacherMap.get(tn) || [];
                                list.push(`${c}-${row.id}-${p}`);
                                teacherMap.set(tn, list);
                            });
                        }
                    }
                });
                teacherMap.forEach(keys => {
                    if (keys.length > 1) keys.forEach(k => teacherClashes.add(k));
                });
            }

            // 2. Per-class consecutive, break clash, subject repetition, and teacher-subject mismatch
            classes.forEach(c => {
                const periods = row.classes?.[c] || [];
                const subjCount = new Map<string, string[]>();
                const classAllocs = allocationsList.filter(a => a.className === c);
                for (let p = 0; p < periods.length; p++) {
                    const cell = periods[p];
                    if (!cell) continue;
                    const key = `${c}-${row.id}-${p}`;
                    const { subject, teacher } = parseSubjectTeacher(cell);
                    if (subject) {
                        subject.split('/').map(s => s.trim()).filter(Boolean).forEach(part => {
                            const norm = normalizeSubjectName(part);
                            const list = subjCount.get(norm) || [];
                            list.push(key);
                            subjCount.set(norm, list);
                        });
                    }
                    if (subject && teacher) {
                        const teachersInCell = teacher.split('/').map(t => t.trim()).filter(Boolean);
                        if (classAllocs.length > 0) {
                            teachersInCell.forEach(t => {
                                const isAllocated = classAllocs.some(a =>
                                    (a.teacherName === t || a.teacherName.includes(t) || t.includes(a.teacherName)) &&
                                    subjectsMatchForClass(a.subjectName, subject, c)
                                );
                                if (!isAllocated) teacherSubjectMismatchClashes.add(key);
                            });
                        } else if (allowDefaultTeacherFallback) {
                            const subjNorms = subject.split('/').map(s => normalizeSubjectName(s)).filter(Boolean);
                            teachersInCell.forEach(t => {
                                if (!teacherAllocations[t]) return;
                                const isAllocated = subjNorms.some(sn => teacherAllocations[t][sn]?.includes(c));
                                if (!isAllocated) teacherSubjectMismatchClashes.add(key);
                            });
                        }
                    }
                    if (teacher && p > 0 && periods[p - 1]) {
                        const prevT = parseSubjectTeacher(periods[p - 1]).teacher;
                        if (prevT) {
                            const curList = teacher.split('/').map(x => x.trim());
                            const prevList = prevT.split('/').map(x => x.trim());
                            if (curList.some(x => prevList.includes(x))) {
                                if (periodBeforeBreak >= 0 && p === periodAfterBreak) {
                                    breakClashes.add(key);
                                    breakClashes.add(`${c}-${row.id}-${p - 1}`);
                                } else {
                                    consecutiveClassClashes.add(key);
                                    consecutiveClassClashes.add(`${c}-${row.id}-${p - 1}`);
                                }
                            }
                        }
                    }
                }
                subjCount.forEach(keys => {
                    if (keys.length > 1) keys.forEach(k => subjectRepetitionClashes.add(k));
                });
            });
        });

        return { teacherClashes, consecutiveClassClashes, breakClashes, subjectRepetitionClashes, teacherSubjectMismatchClashes };
    }, [rows, columns, mainRoutineData, classes, allocationsList, allowDefaultTeacherFallback]);

    return (
        <div className="w-full space-y-3">
            <div className="overflow-x-auto w-full border-2 border-green-600 rounded-lg shadow-inner bg-white print:overflow-visible">
                <table className="w-full caption-bottom text-sm border-collapse min-w-[900px] print:min-w-full print:text-[8px] border-green-600">
                    <TableHeader>
                        <TableRow className="bg-muted/50 h-16 print:h-8">
                            <TableHead className="border-r font-bold align-middle text-center w-[150px] print:w-[90px] border-green-600 text-black">
                                তারিখ ও বার
                            </TableHead>
                            <TableHead className="border-r font-bold align-middle text-center w-[75px] print:w-[40px] border-green-600 text-black p-1">
                                শ্রেণি
                            </TableHead>
                            {columnsWithPeriodIdx.map((col, index) => {
                                const isBreak = col.type === 'break';
                                return (
                                    <TableHead
                                        key={col.id}
                                        className={cn(
                                            "border-r text-center font-bold border-green-600 align-middle relative group/col p-1.5",
                                            isBreak ? "w-14 print:w-6 bg-amber-50/30" : "min-w-[125px]"
                                        )}
                                    >
                                        <div className="flex flex-col items-center justify-between min-h-[58px] print:min-h-0">
                                            <div className="flex flex-col items-center">
                                                <span className={cn("font-black", isBreak ? "text-[11px] text-amber-800" : "text-sm print:text-[10px] text-slate-900")}>
                                                    {col.name}
                                                </span>
                                                <span className={cn("text-[10px] print:text-[7px] font-bold block mt-0.5", isBreak ? "text-amber-700" : "text-slate-600")}>
                                                    {col.time}
                                                </span>
                                            </div>
                                            {(onAddColumn || onEditColumn || onDeleteColumn) && (
                                                <div className="flex items-center justify-center gap-1 mt-1 no-print pt-1 border-t border-slate-200/60 w-full">
                                                    {onAddColumn && (
                                                        <button type="button" onClick={() => onAddColumn(index)} className="h-5 px-1.5 text-[9px] bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded flex items-center gap-0.5 border border-emerald-200 shadow-xs cursor-pointer">
                                                            <Plus className="w-2.5 h-2.5 text-emerald-600 stroke-[3]" /><span>+ যোগ</span>
                                                        </button>
                                                    )}
                                                    {onEditColumn && (
                                                        <button type="button" onClick={() => onEditColumn(col, index)} className="h-5 w-5 flex items-center justify-center bg-blue-50 hover:bg-blue-100 text-blue-600 rounded border border-blue-200 shadow-xs cursor-pointer">
                                                            <FilePen className="w-2.5 h-2.5 stroke-[2.5]" />
                                                        </button>
                                                    )}
                                                    {onDeleteColumn && (
                                                        <button type="button" onClick={() => onDeleteColumn(col, index)} className="h-5 w-5 flex items-center justify-center bg-rose-50 hover:bg-rose-100 text-rose-600 rounded border border-rose-200 shadow-xs cursor-pointer">
                                                            <Trash2 className="w-2.5 h-2.5 stroke-[2.5]" />
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </TableHead>
                                );
                            })}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={2 + columnsWithPeriodIdx.length} className="text-center py-10 font-bold text-muted-foreground">
                                    <p className="mb-3 text-sm">কোনো তারিখের রো যুক্ত করা হয়নি।</p>
                                    {isEditMode && onAddRow && (
                                        <Button
                                            type="button"
                                            onClick={() => onAddRow()}
                                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs h-9 px-4 rounded-xl gap-1.5 shadow-sm"
                                        >
                                            <Plus className="w-4 h-4 stroke-[3]" /> প্রথম তারিখের রো যোগ করুন
                                        </Button>
                                    )}
                                </TableCell>
                            </TableRow>
                        ) : (
                            rows.map((row, rowIndex) => {
                                const dayName = getDayNameFromDate(row.date);
                                const isHolidayDay = dayName === 'শুক্রবার' || dayName === 'শনিবার';
                                // Build routineData view for EditableCell rule evaluation:
                                // - For current classes: include ALL date rows under r.id so weekly count & same-date checks work
                                // - For other classes: include this row's other classes + mainRoutineData on that weekday
                                const rowAsRoutineData: Record<string, Record<string, string[]>> = {};
                                allClasses.forEach(c => {
                                    rowAsRoutineData[c] = {};
                                    rows.forEach(r => {
                                        if (r.classes?.[c]) {
                                            rowAsRoutineData[c][r.id] = r.classes[c];
                                        }
                                    });
                                    // Merge mainRoutineData for other classes on this weekday if not already set in this date row
                                    if (dayName && mainRoutineData?.[c]?.[dayName]) {
                                        const existing = rowAsRoutineData[c][row.id] || [];
                                        const mainPeriods = mainRoutineData[c][dayName];
                                        const maxLen = Math.max(existing.length, mainPeriods.length);
                                        const mergedPeriods: string[] = [];
                                        for (let idx = 0; idx < maxLen; idx++) {
                                            mergedPeriods.push(existing[idx] || (classes.includes(c) ? '' : mainPeriods[idx] || ''));
                                        }
                                        rowAsRoutineData[c][row.id] = mergedPeriods;
                                    }
                                });

                                return classes.map((cls, classIndex) => (
                                    <TableRow
                                        key={`${row.id}-${cls}`}
                                        className={cn(
                                            "h-12 print:h-auto transition-colors",
                                            isHolidayDay ? "bg-rose-50/70 hover:bg-rose-100/60 print:bg-rose-50" : "hover:bg-muted/20",
                                            classIndex === 0 && "border-t-[3px] border-t-green-600",
                                            classIndex === classes.length - 1 && "border-b-[3px] border-b-green-600"
                                        )}
                                    >
                                        {classIndex === 0 && (
                                            <TableCell className={cn("font-black border-r align-middle text-center text-xs print:text-[9px] border-l-[4px] border-l-green-600/20 border-green-600 p-2 print:p-1", isHolidayDay ? "bg-rose-100/70 text-rose-800 print:bg-rose-50" : "bg-gray-50 print:bg-white")} rowSpan={classes.length}>
                                                {isEditMode ? (
                                                    <div className="flex flex-col items-center gap-1.5">
                                                        <Input
                                                            type="date"
                                                            value={row.date || ''}
                                                            onChange={(e) => onDateChange(row.id, e.target.value)}
                                                            className={cn("h-8 text-xs font-bold bg-white px-1.5", isHolidayDay ? "border-rose-400 text-rose-700" : "border-slate-300")}
                                                        />
                                                        {dayName && (
                                                            <Badge variant="outline" className={cn("text-[10px] font-black", isHolidayDay ? "bg-rose-100 text-rose-800 border-rose-400" : "bg-indigo-50 text-indigo-700 border-indigo-200")}>
                                                                {dayName}{isHolidayDay ? ' • ছুটি' : ''}
                                                            </Badge>
                                                        )}
                                                        <div className="flex items-center gap-1.5 mt-0.5">
                                                            {onAddRow && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => onAddRow(rowIndex)}
                                                                    title="এর পরের তারিখ দিয়ে নতুন রো যোগ করুন"
                                                                    className="text-[10px] text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-1.5 py-0.5 rounded border border-emerald-300 font-bold flex items-center gap-0.5 cursor-pointer shadow-2xs"
                                                                >
                                                                    <Plus className="w-2.5 h-2.5 stroke-[3]" /> +রো
                                                                </button>
                                                            )}
                                                            {onDeleteRow && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => onDeleteRow(row.id)}
                                                                    className="text-[10px] text-rose-600 hover:text-rose-700 font-bold flex items-center gap-0.5 cursor-pointer"
                                                                >
                                                                    <Trash2 className="w-3 h-3" /> রো মুছুন
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="flex flex-col items-center gap-0.5">
                                                        <span className={cn("font-black", isHolidayDay ? "text-rose-700" : "text-slate-900")}>{formatDisplayDate(row.date)}</span>
                                                        {dayName && <span className={cn("text-[10px] font-bold", isHolidayDay ? "text-rose-700" : "text-primary")}>({dayName}{isHolidayDay ? ' - ছুটি' : ''})</span>}
                                                    </div>
                                                )}
                                            </TableCell>
                                        )}
                                        <TableCell className="font-bold border-r text-center bg-gray-50/50 print:bg-white text-xs print:text-[8px] border-green-600 notranslate" translate="no">
                                            {isEn ? `Class ${cls}` : classNamesMap[cls]}
                                        </TableCell>
                                        {columnsWithPeriodIdx.map((col) => {
                                            if (col.type === 'break') {
                                                if (classIndex === 0) {
                                                    return (
                                                        <TableCell key={col.id} className="border-r text-center bg-amber-50/30 font-black text-[11px] print:text-[8px] align-middle text-amber-800 border-green-600" rowSpan={classes.length}>
                                                            <div className="[writing-mode:vertical-lr] rotate-180 py-4 print:py-1 tracking-widest uppercase">
                                                                {col.time || col.name || 'টিফিন'}
                                                            </div>
                                                        </TableCell>
                                                    );
                                                }
                                                return null;
                                            }
                                            const periodIdx = col.periodIdx;
                                            const cellContent = (row.classes?.[cls] || [])[periodIdx] || '';
                                            return (
                                                <EditableCell
                                                    key={`${row.id}-${cls}-${col.id}-${periodIdx}`}
                                                    content={cellContent}
                                                    isEditMode={isEditMode}
                                                    onCellChange={(value) => onCellChange(row.id, cls, periodIdx, value)}
                                                    conflictKey={`${cls}-${row.id}-${periodIdx}`}
                                                    conflicts={dateConflicts}
                                                    teacherColorMap={teacherColorMap}
                                                    isMounted={isMounted}
                                                    cls={cls}
                                                    day={row.id}
                                                    periodIdx={periodIdx}
                                                    routineData={rowAsRoutineData}
                                                    columns={columns}
                                                    allocationsList={allocationsList}
                                                    subjectLimitsMap={subjectLimitsMap}
                                                    allowDefaultTeacherFallback={allowDefaultTeacherFallback}
                                                />
                                            );
                                        })}
                                    </TableRow>
                                ));
                            })
                        )}
                    </TableBody>
                </table>
            </div>
            {isEditMode && onAddRow && (
                <div className="flex justify-center no-print">
                    <Button type="button" onClick={() => onAddRow(rows.length - 1)} variant="outline" className="border-2 border-dashed border-emerald-500 text-emerald-700 hover:bg-emerald-50 font-black gap-2 h-11 px-6 rounded-xl">
                        <Plus className="w-4 h-4 stroke-[3]" /> নতুন তারিখ / রো যোগ করুন
                    </Button>
                </div>
            )}
        </div>
    );
};

const EditableCell = React.memo(({ 
    content, 
    isEditMode, 
    onCellChange, 
    conflictKey, 
    conflicts, 
    teacherColorMap, 
    isMounted,
    cls,
    day,
    periodIdx,
    routineData,
    columns,
    allocationsList = [],
    subjectLimitsMap,
    allowDefaultTeacherFallback = true
}: { 
    content: string, 
    isEditMode: boolean, 
    onCellChange: (value: string) => void, 
    conflictKey: string, 
    conflicts: any, 
    teacherColorMap: Map<string, string>, 
    isMounted: boolean,
    cls?: string,
    day?: string,
    periodIdx?: number,
    routineData?: Record<string, Record<string, string[]>>,
    columns?: RoutineColumnConfig[],
    allocationsList?: { className: string; subjectName: string; teacherName: string }[],
    subjectLimitsMap?: Record<string, Record<string, SubjectClassLimit>>,
    allowDefaultTeacherFallback?: boolean
}) => {
    const isEn = typeof document !== 'undefined' && document.cookie.includes('googtrans=/bn/en');
    
    // Check all types of conflicts
    const isTeacherClash = conflicts.teacherClashes.has(conflictKey);
    const isConsecutiveClash = conflicts.consecutiveClassClashes.has(conflictKey);
    const isTeacherSubjectMismatch = conflicts.teacherSubjectMismatchClashes.has(conflictKey);
    const isBreakClash = conflicts.breakClashes.has(conflictKey);
    const isRepetitionClash = conflicts.subjectRepetitionClashes.has(conflictKey);
    
    const isConflict = isTeacherClash || isConsecutiveClash || isTeacherSubjectMismatch || isBreakClash || isRepetitionClash;

    let tooltipContent = '';
    if (isTeacherClash) tooltipContent += 'শিক্ষক সংঘর্ষ: একই সময়ে এই শিক্ষকের অন্য ক্লাসে ক্লাস রয়েছে। ';
    if (isConsecutiveClash) tooltipContent += 'টানা ক্লাস: একই শিক্ষকের এই ক্লাসে পরপর ক্লাস পড়েছে। ';
    if (isTeacherSubjectMismatch) tooltipContent += 'বিষয় অমিল: এই বিষয়ের জন্য নির্ধারিত শিক্ষক নন। ';
    if (isBreakClash) tooltipContent += 'বিরতি সংঘর্ষ: টিফিনের আগে ও পরে একই শিক্ষকের ক্লাস। ';
    if (isRepetitionClash) tooltipContent += 'বিষয় পুনরাবৃত্তি: একই দিনে একই বিষয় একাধিকবার। ';

    const { teacher } = parseSubjectTeacher(content);
    const teachersInCell = teacher ? teacher.split('/').map(t => t.trim()).filter(Boolean) : [];
    const firstTeacher = teachersInCell.length > 0 ? teachersInCell[0] : null;
    const color = firstTeacher ? teacherColorMap.get(firstTeacher) : undefined;

    const displayContent = useMemo(() => {
        if (!content) return '';
        if (isEn) {
            return content
                .replace(/শান্তি আরা/g, 'Shanti Ara')
                .replace(/শান্তি রায়/g, 'Shanti Roy')
                .replace(/শান্তি রায়/g, 'Shanti Roy')
                .replace(/শান্তি/g, 'Shanti Ara')
                .replace(/\bPeace\b/gi, 'Shanti Ara');
        }
        return content;
    }, [content, isEn]);

    const [isPopoverOpen, setIsPopoverOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [customText, setCustomText] = useState('');

    useEffect(() => {
        if (isPopoverOpen) {
            setCustomText(content || '');
            setSearchQuery('');
        }
    }, [isPopoverOpen, content]);

    // 1. Build list of allocated subject-teacher pairs for this class ONLY when popover is opened
    const optionsForClass = useMemo(() => {
        if (!isEditMode || !isPopoverOpen || !cls) return [];
        const list: { subject: string; teacher: string; searchExtra?: string }[] = [];
        const seen = new Set<string>();
        const allocatedByNormSub = new Map<string, string>();
        const rawAllocations: { subject: string; teacher: string }[] = [];

        // From allocationsList (scoped to active routineType)
        if (allocationsList && allocationsList.length > 0) {
            allocationsList
                .filter(a => a.className === cls)
                .forEach(a => {
                    const norm = normalizeSubjectName(a.subjectName);
                    if (!allocatedByNormSub.has(norm)) {
                        allocatedByNormSub.set(norm, a.teacherName);
                        rawAllocations.push({ subject: a.subjectName, teacher: a.teacherName });
                    }
                });
        }

        // Only fall back to default hardcoded teacherAllocations when allowed (main_day with zero DB allocations)
        if ((!allocationsList || allocationsList.length === 0) && allowDefaultTeacherFallback) {
            Object.entries(teacherAllocations).forEach(([tName, subMap]) => {
                Object.entries(subMap).forEach(([subject, classList]) => {
                    if (classList.includes(cls)) {
                        const norm = normalizeSubjectName(subject);
                        if (!allocatedByNormSub.has(norm)) {
                            allocatedByNormSub.set(norm, tName);
                            rawAllocations.push({ subject, teacher: tName });
                        }
                    }
                });
            });
        }

        const isNineOrTen = cls === '9' || cls === '10';
        const findCombinedPair = (subName: string) => {
            if (!isNineOrTen) return null;
            const norm = normalizeSubjectName(subName);
            return CLASS_9_10_COMBINED_PAIRS.find(p =>
                normalizeSubjectName(p.subjects[0]) === norm ||
                normalizeSubjectName(p.subjects[1]) === norm
            ) || null;
        };

        rawAllocations.forEach(({ subject, teacher }) => {
            const pair = findCombinedPair(subject);
            if (pair) {
                const norm1 = normalizeSubjectName(pair.subjects[0]);
                const norm2 = normalizeSubjectName(pair.subjects[1]);
                const t1 = allocatedByNormSub.get(norm1) || '';
                const t2 = allocatedByNormSub.get(norm2) || '';
                const combinedSub = `${pair.shortNames[0]}/${pair.shortNames[1]}`;
                const combinedTeacher = t1 && t2 ? (t1 === t2 ? t1 : `${t1}/${t2}`) : (t1 || t2);
                const key = `${normalizeSubjectName(combinedSub)}|${combinedTeacher}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    list.push({
                        subject: combinedSub,
                        teacher: combinedTeacher,
                        searchExtra: `${pair.subjects[0]} ${pair.subjects[1]}`
                    });
                }
            } else {
                const key = `${normalizeSubjectName(subject)}|${teacher}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    list.push({ subject, teacher });
                }
            }
        });

        // From routineData (only for unallocated/custom entries)
        if (routineData && routineData[cls]) {
            Object.values(routineData[cls]).forEach(pList => {
                pList.forEach(cell => {
                    const { subject: s, teacher: t } = parseSubjectTeacher(cell);
                    if (s && t) {
                        const norm = normalizeSubjectName(s);
                        if (allocatedByNormSub.has(norm)) return;
                        const key = `${norm}|${t}`;
                        if (!seen.has(key)) {
                            seen.add(key);
                            list.push({ subject: s, teacher: t });
                        }
                    }
                });
            });
        }

        // Add class subjects from getSubjects(cls) if not present
        const classSubjects = getSubjects(cls);
        classSubjects.forEach(s => {
            const norm = normalizeSubjectName(s.name);
            if (allocatedByNormSub.has(norm)) return;
            const pair = findCombinedPair(s.name);
            if (pair) {
                const combinedSub = `${pair.shortNames[0]}/${pair.shortNames[1]}`;
                const hasPair = list.some(item => subjectsMatchForClass(item.subject, combinedSub, cls));
                if (!hasPair) {
                    list.push({
                        subject: combinedSub,
                        teacher: '',
                        searchExtra: `${pair.subjects[0]} ${pair.subjects[1]}`
                    });
                }
                return;
            }
            const hasSub = list.some(item => normalizeSubjectName(item.subject) === norm);
            if (!hasSub) {
                list.push({ subject: s.name, teacher: '' });
            }
        });

        return list;
    }, [isEditMode, isPopoverOpen, cls, allocationsList, routineData, allowDefaultTeacherFallback]);

    // 2. Evaluate rules for each option ONLY when popover is opened
    const evaluatedOptions = useMemo(() => {
        if (!isEditMode || !isPopoverOpen || !routineData || !cls || !day || periodIdx === undefined) {
            return optionsForClass.map(o => ({
                ...o,
                busyInClass: '',
                isConsecutive: false,
                isBreakClash: false,
                subjectRepetitionCount: 0,
                weeklySubjectCount: 0,
                subjectLimit: undefined as number | undefined,
                isLimitReached: false
            }));
        }

        const cols = columns || DEFAULT_ROUTINE_COLUMNS;
        const breakIndexInCols = cols.findIndex(c => c.type === 'break');
        let periodBeforeBreak = -1;
        let periodAfterBreak = -1;
        if (breakIndexInCols !== -1) {
            periodBeforeBreak = cols.slice(0, breakIndexInCols).filter(c => c.type === 'period').length - 1;
            periodAfterBreak = periodBeforeBreak + 1;
        }

        return optionsForClass.map(opt => {
            const teachersToCheck = opt.teacher.split('/').map(t => t.trim()).filter(Boolean);
            let busyInClass = '';
            let isConsecutive = false;
            let isBreakClash = false;
            let subjectRepetitionCount = 0;

            const matchesAnyTeacher = (cellTeacherStr: string | null, fuzzy = false) => {
                if (!cellTeacherStr || teachersToCheck.length === 0) return false;
                const cellTeachers = cellTeacherStr.split('/').map(t => t.trim()).filter(Boolean);
                return teachersToCheck.some(tName =>
                    cellTeachers.some(tr =>
                        fuzzy ? (tr === tName || tr.includes(tName) || tName.includes(tr)) : (tr === tName)
                    )
                );
            };

            if (teachersToCheck.length > 0) {
                // Check if any teacher is busy in any other class at this day and periodIdx
                Object.keys(routineData).forEach(otherCls => {
                    if (otherCls !== cls) {
                        const otherCell = routineData[otherCls]?.[day]?.[periodIdx] || '';
                        if (otherCell) {
                            const { teacher: otherTeacher } = parseSubjectTeacher(otherCell);
                            if (matchesAnyTeacher(otherTeacher, true)) {
                                busyInClass = classNamesMap[otherCls] || otherCls;
                            }
                        }
                    }
                });

                // Consecutive class in this class
                if (periodIdx > 0) {
                    const prevCell = routineData[cls]?.[day]?.[periodIdx - 1] || '';
                    const { teacher: prevTeacher } = parseSubjectTeacher(prevCell);
                    if (matchesAnyTeacher(prevTeacher)) {
                        isConsecutive = true;
                    }
                }
                if (periodIdx < (routineData[cls]?.[day]?.length || 0) - 1) {
                    const nextCell = routineData[cls]?.[day]?.[periodIdx + 1] || '';
                    const { teacher: nextTeacher } = parseSubjectTeacher(nextCell);
                    if (matchesAnyTeacher(nextTeacher)) {
                        isConsecutive = true;
                    }
                }

                // Break clash
                if (periodBeforeBreak >= 0 && periodIdx === periodBeforeBreak) {
                    const afterBreakCell = routineData[cls]?.[day]?.[periodAfterBreak] || '';
                    const { teacher: afterTeacher } = parseSubjectTeacher(afterBreakCell);
                    if (matchesAnyTeacher(afterTeacher)) {
                        isBreakClash = true;
                    }
                } else if (periodAfterBreak >= 0 && periodIdx === periodAfterBreak) {
                    const beforeBreakCell = routineData[cls]?.[day]?.[periodBeforeBreak] || '';
                    const { teacher: beforeTeacher } = parseSubjectTeacher(beforeBreakCell);
                    if (matchesAnyTeacher(beforeTeacher)) {
                        isBreakClash = true;
                    }
                }
            }

            // Subject repetition today (canonical NFC + alias + Class 9-10 pair aware)
            const dayRoutine = routineData[cls]?.[day] || [];
            dayRoutine.forEach((cell, idx) => {
                if (idx !== periodIdx && cell) {
                    const { subject: s } = parseSubjectTeacher(cell);
                    if (subjectsMatchForClass(s, opt.subject, cls)) {
                        subjectRepetitionCount++;
                    }
                }
            });

            // Weekly subject count for this class
            const weeklySubjectCount = countWeeklySubjectInRoutine(routineData, cls, opt.subject);

            // Subject limit check for this class & subject (canonical NFC + alias + Class 9-10 pair aware)
            const classLimits = subjectLimitsMap?.[cls || ''] || {};
            const limitObj = findSubjectLimitForClass(classLimits, opt.subject, cls);
            const subjectLimit = limitObj && limitObj.daysCount !== undefined ? limitObj.daysCount : undefined;
            const isLimitReached = subjectLimit !== undefined && subjectLimit > 0 && weeklySubjectCount >= subjectLimit;

            return {
                ...opt,
                busyInClass,
                isConsecutive,
                isBreakClash,
                subjectRepetitionCount,
                weeklySubjectCount,
                subjectLimit,
                isLimitReached
            };
        });
    }, [isEditMode, isPopoverOpen, optionsForClass, routineData, cls, day, periodIdx, columns, subjectLimitsMap]);

    const filteredOptions = useMemo(() => {
        if (!isEditMode || !isPopoverOpen) return [];
        if (!searchQuery.trim()) return evaluatedOptions;
        const q = searchQuery.toLowerCase();
        return evaluatedOptions.filter(o => 
            o.subject.toLowerCase().includes(q) || 
            o.teacher.toLowerCase().includes(q) ||
            (o.searchExtra && o.searchExtra.toLowerCase().includes(q))
        );
    }, [isEditMode, isPopoverOpen, evaluatedOptions, searchQuery]);

    const triggerButton = (
        <button
            type="button"
            onClick={!isPopoverOpen ? () => setIsPopoverOpen(true) : undefined}
            className={cn(
                "w-full h-full min-h-[46px] p-1.5 flex flex-col items-center justify-center text-center cursor-pointer transition-all rounded hover:bg-amber-100/70 group/cell border-0 bg-transparent",
                !content && "border border-dashed border-slate-300 bg-slate-50/70 hover:bg-slate-100",
                isConflict && "bg-red-100/90 text-red-800 font-black ring-2 ring-red-400"
            )}
            title={content ? `${content} (ক্লিক করে ড্রপডাউন থেকে পরিবর্তন করুন)` : "ক্লিক করে ড্রপডাউন থেকে বিষয় ও শিক্ষক নির্বাচন করুন"}
        >
            {content ? (
                <div className="flex flex-col items-center leading-tight">
                    <span className="text-[11px] font-black text-slate-900">{content.split(' - ')[0]}</span>
                    <span className="text-[10px] font-bold text-primary mt-0.5">{content.split(' - ')[1] || ''}</span>
                </div>
            ) : (
                <span className="text-[10px] font-bold text-slate-400 group-hover/cell:text-primary flex items-center gap-0.5">
                    <Plus className="w-3 h-3 text-emerald-600 stroke-[3]" /> নির্বাচন
                </span>
            )}
        </button>
    );

    const cellInner = isEditMode ? (
        isPopoverOpen ? (
        <Popover open={isPopoverOpen} onOpenChange={setIsPopoverOpen}>
            <PopoverTrigger asChild>
                {triggerButton}
            </PopoverTrigger>
            <PopoverContent 
                className="w-80 p-0 font-kalpurush shadow-2xl rounded-2xl border-2 border-primary/20 z-[200] bg-white" 
                align="center" 
                side="bottom"
            >
                <div className="p-3 bg-muted/40 border-b flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                        <LayoutGrid className="w-4 h-4 text-primary" />
                        <span className="text-xs font-black text-slate-800">
                            {classNamesMap[cls || ''] || cls} শ্রেণি • {day} • {periodLabels[periodIdx || 0] || `${toBengaliNumber((periodIdx || 0) + 1)}ম`}
                        </span>
                    </div>
                    {content && (
                        <Button 
                            type="button"
                            variant="ghost" 
                            size="sm" 
                            onClick={() => { onCellChange(''); setIsPopoverOpen(false); }}
                            className="h-6 px-2 text-[10px] text-rose-600 hover:bg-rose-50 hover:text-rose-700 font-bold"
                        >
                            <Trash2 className="w-3 h-3 mr-1" /> খালি করুন
                        </Button>
                    )}
                </div>

                <div className="p-2 border-b bg-white">
                    <Input 
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="🔍 বিষয় বা শিক্ষকের নাম খুঁজুন..."
                        className="h-8 text-xs font-bold bg-slate-50 border-slate-200"
                    />
                </div>

                <div className="max-h-60 overflow-y-auto p-1.5 space-y-1 divide-y divide-slate-100">
                    {filteredOptions.length === 0 ? (
                        <div className="py-6 text-center text-xs text-muted-foreground font-bold">
                            কোনো বিষয়/শিক্ষক পাওয়া যায়নি
                        </div>
                    ) : (
                        filteredOptions.map((opt, idx) => {
                            const isBusy = !!opt.busyInClass;
                            const currentSub = parseSubjectTeacher(content).subject;
                            const isSameSubjectInCell = Boolean(currentSub && subjectsMatchForClass(currentSub, opt.subject, cls));
                            const isSelected = content === `${opt.subject} - ${opt.teacher}` || content === opt.subject;
                            return (
                                <button
                                    key={idx}
                                    type="button"
                                    disabled={opt.isLimitReached && !isSameSubjectInCell}
                                    onClick={() => {
                                        if (opt.isLimitReached && !isSameSubjectInCell) {
                                            alert(`‘${opt.subject}’ বিষয়ের সাপ্তাহিক নির্ধারিত সীমা (${toBengaliNumber(opt.subjectLimit)}টি) ইতিমধ্যে পূর্ণ হয়ে গেছে। আর নতুন ক্লাস দেওয়া যাবে না।`);
                                            return;
                                        }
                                        const val = opt.teacher ? `${opt.subject} - ${opt.teacher}` : opt.subject;
                                        onCellChange(val);
                                        setIsPopoverOpen(false);
                                    }}
                                    className={cn(
                                        "w-full text-left p-2 rounded-xl transition-all flex flex-col gap-1 cursor-pointer",
                                        isSelected ? "bg-primary/10 border border-primary/30" : "hover:bg-slate-100/80",
                                        isBusy && "bg-rose-50/50 border border-rose-200/50",
                                        opt.isLimitReached && !isSelected && "opacity-60 bg-slate-100/90 cursor-not-allowed border-dashed border-rose-300"
                                    )}
                                    title={opt.isLimitReached && !isSelected ? `এই বিষয়ের সাপ্তাহিক সীমা (${toBengaliNumber(opt.subjectLimit)}টি) পূর্ণ হয়েছে, আর দেওয়া যাবে না` : undefined}
                                >
                                    <div className="flex items-center justify-between w-full">
                                        <span className="text-xs font-black text-slate-800">
                                            {opt.subject}
                                        </span>
                                        {opt.teacher && (
                                            <span className="text-[11px] font-bold text-primary">
                                                {opt.teacher}
                                            </span>
                                        )}
                                    </div>

                                    <div className="flex flex-wrap gap-1 items-center mt-0.5">
                                        {isBusy ? (
                                            <span className="text-[9px] font-black text-rose-700 bg-rose-100/90 px-1.5 py-0.5 rounded border border-rose-300">
                                                ⚠️ ব্যস্ত ({opt.busyInClass} শ্রেণিতে ক্লাস আছে)
                                            </span>
                                        ) : opt.teacher ? (
                                            <span className="text-[9px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                                                ✓ ফ্রি (উপলব্ধ)
                                            </span>
                                        ) : null}

                                        {opt.isConsecutive && (
                                            <span className="text-[9px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                                টানা ক্লাস
                                            </span>
                                        )}

                                        {opt.isBreakClash && (
                                            <span className="text-[9px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                                টিফিন বিরতি সংঘর্ষ
                                            </span>
                                        )}

                                        {opt.subjectRepetitionCount > 0 && (
                                            <span className="text-[9px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                                                আজ {toBengaliNumber(opt.subjectRepetitionCount)}টি ক্লাস আছে
                                            </span>
                                        )}

                                        {opt.subjectLimit !== undefined ? (
                                            <span className={cn(
                                                "text-[9px] font-bold px-1.5 py-0.5 rounded border",
                                                opt.isLimitReached
                                                    ? "text-rose-700 bg-rose-50 border-rose-300 font-black"
                                                    : "text-purple-700 bg-purple-50 border-purple-200"
                                            )}>
                                                সপ্তাহে {toBengaliNumber(opt.weeklySubjectCount)}/{toBengaliNumber(opt.subjectLimit)}টি
                                            </span>
                                        ) : (
                                            <span className="text-[9px] font-bold text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">
                                                সপ্তাহে {toBengaliNumber(opt.weeklySubjectCount)}টি
                                            </span>
                                        )}

                                        {opt.isLimitReached && (
                                            <span className="text-[9px] font-black text-rose-700 bg-rose-100/90 px-1.5 py-0.5 rounded border border-rose-300">
                                                ⚠️ সীমা পূর্ণ
                                            </span>
                                        )}
                                    </div>
                                </button>
                            );
                        })
                    )}
                </div>

                <div className="p-2.5 bg-slate-50 border-t flex items-center gap-1.5">
                    {(() => {
                        const submitCustomCell = () => {
                            const trimmed = customText.trim();
                            if (!trimmed) return;
                            const { subject: customSub } = parseSubjectTeacher(trimmed);
                            const exceededLimit = checkSubjectLimitViolation(subjectLimitsMap, routineData, cls, customSub, content);
                            if (exceededLimit !== null && content !== trimmed) {
                                alert(`‘${customSub}’ বিষয়ের সাপ্তাহিক নির্ধারিত সীমা (${toBengaliNumber(exceededLimit)}টি) ইতিমধ্যে পূর্ণ হয়ে গেছে। আর নতুন ক্লাস দেওয়া যাবে না।`);
                                return;
                            }
                            onCellChange(trimmed);
                            setIsPopoverOpen(false);
                        };
                        return (
                            <>
                                <Input 
                                    value={customText}
                                    onChange={(e) => setCustomText(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && customText.trim()) {
                                            e.preventDefault();
                                            submitCustomCell();
                                        }
                                    }}
                                    placeholder="কাস্টম: বিষয় - শিক্ষক"
                                    className="h-8 text-xs font-bold bg-white"
                                />
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={submitCustomCell}
                                    disabled={!customText.trim()}
                                    className="h-8 px-2.5 text-xs font-bold shrink-0"
                                >
                                    সেট
                                </Button>
                            </>
                        );
                    })()}
                </div>
            </PopoverContent>
        </Popover>
        ) : triggerButton
    ) : (
        <div className="p-2 print:p-0.5 text-[11px] print:text-[8px] text-center leading-tight break-words font-medium">
            {displayContent || <>&nbsp;</>}
        </div>
    );

    if (!isMounted || !isConflict) {
        return (
            <TableCell 
                className={cn("border-r p-0 h-auto align-middle border-green-600 transition-colors", { "bg-red-50": isConflict && !isEditMode })}
                style={!isEditMode && !isConflict && color ? { backgroundColor: color } : {}}
            >
                {cellInner}
            </TableCell>
        );
    }
    
    return (
        <TableCell className="border-r p-0 h-auto align-middle border-green-600">
            <Tooltip>
                <TooltipTrigger asChild>
                     <div
                        className={cn("w-full h-full transition-all", isConflict ? "bg-red-200/80" : "bg-transparent")}
                        style={!isEditMode && !isConflict && color ? { backgroundColor: color } : {}}
                    >
                        {cellInner}
                    </div>
                </TooltipTrigger>
                <TooltipContent className="bg-red-600 text-white border-none shadow-xl">
                    <p className="font-black text-xs">{tooltipContent}</p>
                </TooltipContent>
            </Tooltip>
        </TableCell>
    );
});

export default function RoutinesPage() {
    const { selectedYear, setSelectedYear, availableYears } = useAcademicYear();
    const [isClient, setIsClient] = useState(false);
    const [isMounted, setIsMounted] = useState(false);
    
    const db = useFirestore();
    const { toast } = useToast();
    const [originalRoutineData, setOriginalRoutineData] = useState<Record<string, Record<string, string[]>>>({});
    const [routineData, setRoutineData] = useState<Record<string, Record<string, string[]>>>({});
    const [columns, setColumns] = useState<RoutineColumnConfig[]>(DEFAULT_ROUTINE_COLUMNS);
    const [selectedClassFilter, setSelectedClassFilter] = useState<string>(() => {
        if (typeof window !== 'undefined') {
            try {
                const raw = localStorage.getItem('routine_settings_active');
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed.lastSelectedClass) return parsed.lastSelectedClass;
                }
            } catch {}
        }
        return 'all';
    });
    const [routineFormat, setRoutineFormat] = useState<'day' | 'date'>(() => {
        if (typeof window !== 'undefined') {
            try {
                const raw = localStorage.getItem('routine_settings_active');
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed.preferredFormat === 'date' || parsed.preferredFormat === 'day') return parsed.preferredFormat;
                }
            } catch {}
        }
        return 'day';
    });
    const [routineScope, setRoutineScope] = useState<'main' | 'standalone'>(() => {
        if (typeof window !== 'undefined') {
            try {
                const raw = localStorage.getItem('routine_settings_active');
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed.preferredScope === 'main' || parsed.preferredScope === 'standalone') return parsed.preferredScope;
                }
            } catch {}
        }
        return 'main';
    });
    const [dateRoutineRows, setDateRoutineRows] = useState<DateRoutineRow[]>([]);
    const [standaloneRoutine, setStandaloneRoutine] = useState<StandaloneClassRoutine | null>(null);
    const [selectedDateMonth, setSelectedDateMonth] = useState<string>('all');

    const routineMonthOptions = [
        { value: '01', label: 'জানুয়ারি' },
        { value: '02', label: 'ফেব্রুয়ারি' },
        { value: '03', label: 'মার্চ' },
        { value: '04', label: 'এপ্রিল' },
        { value: '05', label: 'মে' },
        { value: '06', label: 'জুন' },
        { value: '07', label: 'জুলাই' },
        { value: '08', label: 'আগস্ট' },
        { value: '09', label: 'সেপ্টেম্বর' },
        { value: '10', label: 'অক্টোবর' },
        { value: '11', label: 'নভেম্বর' },
        { value: '12', label: 'ডিসেম্বর' },
    ];

    const extractMonthFromDateStr = (dateStr?: string): string => {
        if (!dateStr) return '';
        const clean = dateStr.trim();
        const isoMatch = clean.match(/^d{4}-(d{2})-d{2}/);
        if (isoMatch) return isoMatch[1];
        const parsed = new Date(clean.replace(/-/g, '/'));
        if (!isNaN(parsed.getTime())) {
            return String(parsed.getMonth() + 1).padStart(2, '0');
        }
        return '';
    };

    const activeColumns = useMemo(() => {
        if (routineScope === 'standalone' && standaloneRoutine) {
            return standaloneRoutine.columns && standaloneRoutine.columns.length > 0
                ? standaloneRoutine.columns
                : DEFAULT_ROUTINE_COLUMNS;
        }
        return columns;
    }, [routineScope, standaloneRoutine, columns]);
    const [isLoading, setIsLoading] = useState(true);
    const [isEditMode, setIsEditMode] = useState(false);
    const [activeSection, setActiveSection] = useState('class-routine');

    // Dialog state for adding column
    const [addColumnDialogOpen, setAddColumnDialogOpen] = useState(false);
    const [targetInsertIndex, setTargetInsertIndex] = useState<number>(-1);
    const [newColType, setNewColType] = useState<'period' | 'break'>('period');
    const [newColName, setNewColName] = useState('');
    const [newColTime, setNewColTime] = useState('');

    // Dialog state for editing column
    const [editColumnDialogOpen, setEditColumnDialogOpen] = useState(false);
    const [editingCol, setEditingCol] = useState<RoutineColumnConfig | null>(null);
    const [editingColIndex, setEditingColIndex] = useState<number>(-1);
    const [editColName, setEditColName] = useState('');
    const [editColTime, setEditColTime] = useState('');

    // Dialog state for deleting column
    const [deleteColumnDialogOpen, setDeleteColumnDialogOpen] = useState(false);
    const [deletingCol, setDeletingCol] = useState<RoutineColumnConfig | null>(null);
    const [deletingColIndex, setDeletingColIndex] = useState<number>(-1);

    // Subject limits state (isolated per routine type)
    const emptyClassLimitsMap = (): Record<string, Record<string, SubjectClassLimit>> => ({ '6': {}, '7': {}, '8': {}, '9': {}, '10': {} });
    const [subjectLimitsByType, setSubjectLimitsByType] = useState<Record<RoutineTypeKey, Record<string, Record<string, SubjectClassLimit>>>>({
        main_day: emptyClassLimitsMap(),
        main_date: emptyClassLimitsMap(),
        standalone_day: emptyClassLimitsMap(),
        standalone_date: emptyClassLimitsMap(),
    });
    const activeRoutineType: RoutineTypeKey = getRoutineTypeKey(routineScope, routineFormat);
    const subjectLimitsMap = subjectLimitsByType[activeRoutineType] || {};

    // Routine days & dialog state for adding day
    const [routineDays, setRoutineDays] = useState<string[]>(() => {
        if (typeof window !== 'undefined') {
            try {
                const raw = localStorage.getItem('routine_days_active');
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
                }
            } catch {}
        }
        return ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার"];
    });

    const activeRoutineDays = useMemo(() => {
        if (routineScope === 'standalone' && standaloneRoutine) {
            if (Array.isArray(standaloneRoutine.days) && standaloneRoutine.days.length > 0) {
                return standaloneRoutine.days;
            }
            const dayKeys = Object.keys(standaloneRoutine.dayData || {});
            if (dayKeys.length > 0) {
                return dayKeys;
            }
        }
        return routineDays;
    }, [routineScope, standaloneRoutine, routineDays]);

    const [addDayDialogOpen, setAddDayDialogOpen] = useState(false);
    const [newDayName, setNewDayName] = useState('');

    const handleAddDay = (dayToAdd: string) => {
        const trimmed = dayToAdd.trim();
        if (!trimmed) return;
        const currentDays = activeRoutineDays;
        if (currentDays.includes(trimmed)) {
            toast({ title: `‘${trimmed}’ ইতিমধ্যে তালিকায় আছে`, variant: "destructive" });
            return;
        }
        const nextDays = [...currentDays, trimmed];
        setRoutineDays(nextDays);
        if (typeof window !== 'undefined') {
            try {
                localStorage.setItem('routine_days_active', JSON.stringify(nextDays));
                localStorage.setItem(`routine_days_${selectedYear}`, JSON.stringify(nextDays));
            } catch {}
        }
        if (routineScope === 'standalone') {
            const numPeriods = activeColumns.filter(c => c.type === 'period').length || 6;
            setStandaloneRoutine(prev => {
                if (!prev) return prev;
                const nextDayData = { ...(prev.dayData || {}) };
                if (!nextDayData[trimmed]) {
                    nextDayData[trimmed] = Array(numPeriods).fill('');
                }
                const updated = {
                    ...prev,
                    days: nextDays,
                    dayData: nextDayData
                };
                if (db) {
                    saveStandaloneRoutine(db, updated);
                }
                return updated;
            });
        } else {
            const numPeriods = activeColumns.filter(c => c.type === 'period').length || 6;
            setRoutineData(prev => {
                const next = { ...prev };
                Object.keys(next).forEach(cls => {
                    next[cls] = { ...next[cls], [trimmed]: Array(numPeriods).fill('') };
                });
                return next;
            });
            if (db) {
                saveRoutineDays(db, selectedYear, nextDays);
            }
        }
        setIsEditMode(true);
        setAddDayDialogOpen(false);
        setNewDayName('');
        toast({ title: `‘${trimmed}’ বার সফলভাবে যোগ করা হয়েছে` });
    };

    const handleDeleteDay = (dayToDelete: string) => {
        const nextDays = activeRoutineDays.filter(d => d !== dayToDelete);
        setRoutineDays(nextDays);
        if (typeof window !== 'undefined') {
            try {
                localStorage.setItem('routine_days_active', JSON.stringify(nextDays));
                localStorage.setItem(`routine_days_${selectedYear}`, JSON.stringify(nextDays));
            } catch {}
        }
        if (routineScope === 'standalone') {
            setStandaloneRoutine(prev => {
                if (!prev) return prev;
                const nextDayData = { ...(prev.dayData || {}) };
                delete nextDayData[dayToDelete];
                const updated = {
                    ...prev,
                    days: nextDays,
                    dayData: nextDayData
                };
                if (db) {
                    saveStandaloneRoutine(db, updated);
                }
                return updated;
            });
        } else {
            setRoutineData(prev => {
                const next = { ...prev };
                Object.keys(next).forEach(cls => {
                    const classDays = { ...next[cls] };
                    delete classDays[dayToDelete];
                    next[cls] = classDays;
                });
                return next;
            });
            if (db) {
                saveRoutineDays(db, selectedYear, nextDays);
                const allClasses = ['6', '7', '8', '9', '10'];
                allClasses.forEach(cls => {
                    const docId = `${selectedYear}_${cls}_${dayToDelete}`;
                    deleteDoc(doc(db, ROUTINE_COLLECTION, docId)).catch(() => {});
                });
            }
        }
        setIsEditMode(true);
        toast({ title: `‘${dayToDelete}’ তালিকা থেকে বাদ দেওয়া হয়েছে` });
    };

    const [targetYear, setTargetYear] = useState('');
    const { schoolInfo } = useSchoolInfo();
    const { user, loading: authLoading, hasPermission } = useAuth();
    
    const [allStaff, setAllStaff] = useState<Staff[]>([]);
    const [allocationsList, setAllocationsList] = useState<{ className: string; subjectName: string; teacherName: string; scope?: 'main' | 'standalone'; routineType?: RoutineTypeKey }[]>([]);
    const [hasDbAllocations, setHasDbAllocations] = useState(false);

    const mainDayAllocationsList = useMemo(() => {
        return allocationsList.filter(a => (a.routineType || 'main_day') === 'main_day');
    }, [allocationsList]);

    const standaloneDayAllocationsList = useMemo(() => {
        return allocationsList.filter(a => a.routineType === 'standalone_day');
    }, [allocationsList]);

    const scopedAllocationsList = useMemo(() => {
        return allocationsList.filter(a => (a.routineType || (a.scope === 'standalone' ? 'standalone_day' : 'main_day')) === activeRoutineType);
    }, [allocationsList, activeRoutineType]);

    // Legacy default fallback applies ONLY to main_day when DB has no teacher allocations
    const allowDefaultTeacherFallback = activeRoutineType === 'main_day' && !hasDbAllocations;

    const canManageRoutines = hasPermission('manage:routines');
    const canViewRoutines = canManageRoutines || hasPermission('view:routines');
    const canViewProxy = hasPermission('view:proxy-classes');
    const canManageProxy = hasPermission('manage:proxy-classes');
    const isAdmin = user?.role === 'admin';

    const fetchData = useCallback(async () => {
        if (!db) return;
        if (!user) {
            if (!authLoading) setIsLoading(false);
            return;
        }
        setIsLoading(true);
        try {
            const [routinesFromDb, staffData, colsFromDb, allocationsFromDb, dateRowsFromDb, limitsFromDb, settingsFromDb, daysFromDb] = await Promise.all([
                getFullRoutine(db, selectedYear),
                getStaff(db),
                getRoutineColumns(db, selectedYear),
                getTeacherAllocations(db, selectedYear),
                getDateRoutine(db, selectedYear),
                getAllSubjectClassLimitsByType(db, selectedYear),
                getRoutineSettings(db, selectedYear),
                getRoutineDays(db, selectedYear)
            ]);
            setAllStaff(staffData);
            setColumns(colsFromDb);
            setDateRoutineRows(dateRowsFromDb);
            setSubjectLimitsByType(limitsFromDb);
            if (Array.isArray(daysFromDb) && daysFromDb.length > 0) {
                setRoutineDays(daysFromDb);
            }

            if (settingsFromDb?.preferredFormat) {
                setRoutineFormat(settingsFromDb.preferredFormat);
            } else if (dateRowsFromDb && dateRowsFromDb.length > 0 && routinesFromDb.length === 0) {
                setRoutineFormat('date');
            }
            if (settingsFromDb?.preferredScope) {
                setRoutineScope(settingsFromDb.preferredScope);
            }
            if (settingsFromDb?.lastSelectedClass) {
                setSelectedClassFilter(settingsFromDb.lastSelectedClass);
            }

            setHasDbAllocations(allocationsFromDb.length > 0);
            const flatAllocations: { className: string; subjectName: string; teacherName: string; scope?: 'main' | 'standalone'; routineType?: RoutineTypeKey }[] = [];
            allocationsFromDb.forEach(rec => {
                rec.allocations?.forEach(a => {
                    const rType = getAllocationRoutineType(a);
                    flatAllocations.push({
                        className: a.className,
                        subjectName: a.subjectName,
                        teacherName: rec.teacherName,
                        scope: a.scope || (rType.startsWith('standalone') ? 'standalone' : 'main'),
                        routineType: rType
                    });
                });
            });
            setAllocationsList(flatAllocations);
            
            const numPeriods = colsFromDb.filter(c => c.type === 'period').length || 6;
            const transformedData: Record<string, Record<string, string[]>> = {};
            routinesFromDb.forEach(r => {
                if (!transformedData[r.className]) {
                    transformedData[r.className] = {};
                }
                const periods = [...(r.periods || [])];
                while (periods.length < numPeriods) {
                    periods.push('');
                }
                transformedData[r.className][r.day] = periods.slice(0, numPeriods);
            });
            setRoutineData(transformedData);
            setOriginalRoutineData(transformedData);
        } catch (err) {
            console.error('Failed to fetch routine data:', err);
            toast({ variant: 'destructive', title: 'রুটিন লোড করতে সমস্যা হয়েছে' });
        } finally {
            setIsLoading(false);
        }
    }, [db, user, authLoading, selectedYear, toast]);

    useEffect(() => {
        setIsClient(true);
        fetchData();
    }, [fetchData]);
    
    useEffect(() => {
        if (isClient) {
            setIsMounted(true);
        }
    }, [isClient]);

    useEffect(() => {
        if (!db || routineScope !== 'standalone' || selectedClassFilter === 'all') {
            setStandaloneRoutine(null);
            return;
        }
        getStandaloneRoutine(db, selectedYear, selectedClassFilter).then(res => {
            setStandaloneRoutine(res);
            if (res?.preferredFormat) {
                setRoutineFormat(res.preferredFormat);
            }
            if (Array.isArray(res?.days) && res.days.length > 0) {
                setRoutineDays(res.days);
            } else if (res?.dayData && Object.keys(res.dayData).length > 0) {
                setRoutineDays(Object.keys(res.dayData));
            }
        });
    }, [db, selectedYear, routineScope, selectedClassFilter]);

    const { conflicts, stats, teacherColorMap } = useRoutineAnalysis(
        routineData,
        columns,
        routineDays,
        mainDayAllocationsList,
        !hasDbAllocations
    );

    const standaloneRoutineDataForAnalysis = useMemo(() => {
        if (!standaloneRoutine || selectedClassFilter === 'all') return {};
        return { [selectedClassFilter]: standaloneRoutine.dayData || {} };
    }, [standaloneRoutine, selectedClassFilter]);

    const { conflicts: standaloneDayConflicts } = useRoutineAnalysis(
        standaloneRoutineDataForAnalysis,
        activeColumns,
        activeRoutineDays,
        standaloneDayAllocationsList,
        false
    );

    const emptyConflictsSet = useMemo(() => ({
        teacherClashes: new Set<string>(),
        consecutiveClassClashes: new Set<string>(),
        breakClashes: new Set<string>(),
        subjectRepetitionClashes: new Set<string>(),
        teacherSubjectMismatchClashes: new Set<string>()
    }), []);
    
    // Allow managers and admins to see conflicts
    const displayConflicts = (isAdmin || canManageRoutines) ? conflicts : emptyConflictsSet;
    const standaloneDisplayConflicts = (isAdmin || canManageRoutines) ? standaloneDayConflicts : emptyConflictsSet;

    const handleCellChange = (className: string, day: string, periodIndex: number, value: string) => {
        setRoutineData(prevData => {
            const newData = JSON.parse(JSON.stringify(prevData));
            const numPeriods = columns.filter(c => c.type === 'period').length || 6;
            if (!newData[className]) newData[className] = {};
            if (!newData[className][day]) newData[className][day] = Array(numPeriods).fill('');
            newData[className][day][periodIndex] = value;
            return newData;
        });
    };

    const openAddColumn = (insertAfterIndex: number) => {
        setTargetInsertIndex(insertAfterIndex);
        setNewColType('period');
        
        const currentPeriodCount = activeColumns.filter(c => c.type === 'period').length;
        const ordinals = ['১ম', '২য়', '৩য়', '৪র্থ', '৫ম', '৬ষ্ঠ', '৭ম', '৮ম', '৯ম', '১০ম', '১১তম', '১২তম'];
        const suggestedName = ordinals[currentPeriodCount] || `${toBengaliNumber(currentPeriodCount + 1)}ম`;
        
        const times = [
            '১০:০০ - ১১:২০',
            '১১:২০ - ১২:১০',
            '১২:১০ - ০১:০০',
            '০২:০০ - ০২:৪০',
            '০২:৪০ - ৩:২০',
            '০৩:২০ - ০৪:০০',
            '০৪:০০ - ০৪:৪০',
            '০৪:৪০ - ০৫:২০'
        ];
        const suggestedTime = times[currentPeriodCount] || '';
        
        setNewColName(suggestedName);
        setNewColTime(suggestedTime);
        setAddColumnDialogOpen(true);
    };

    const submitAddColumn = () => {
        if (!newColName.trim()) {
            toast({ variant: 'destructive', title: 'অনুগ্রহ করে কলামের নাম লিখুন।' });
            return;
        }
        const targetIndex = targetInsertIndex + 1; // if -1, insert at 0
        const newCol: RoutineColumnConfig = {
            id: `col_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            name: newColName.trim(),
            time: newColTime.trim(),
            type: newColType
        };

        if (newColType === 'period') {
            const newPeriodIdx = activeColumns.slice(0, targetIndex).filter(c => c.type === 'period').length;
            if (routineScope === 'standalone') {
                setStandaloneRoutine(prev => {
                    const base = prev || {
                        className: selectedClassFilter,
                        academicYear: selectedYear,
                        title: '',
                        columns: activeColumns,
                        preferredFormat: routineFormat,
                        dayData: {},
                        dateRows: []
                    };
                    const prevCols = base.columns && base.columns.length > 0 ? base.columns : activeColumns;
                    const nextDayData: Record<string, string[]> = {};
                    Object.entries(base.dayData || {}).forEach(([day, arr]) => {
                        const copy = Array.isArray(arr) ? [...arr] : [];
                        copy.splice(newPeriodIdx, 0, '');
                        nextDayData[day] = copy;
                    });
                    const nextDateRows = (base.dateRows || []).map(r => {
                        const copy = Array.isArray(r.periods) ? [...r.periods] : [];
                        copy.splice(newPeriodIdx, 0, '');
                        return { ...r, periods: copy };
                    });
                    const nextCols = [...prevCols];
                    nextCols.splice(targetIndex, 0, newCol);
                    return { ...base, columns: nextCols, dayData: nextDayData, dateRows: nextDateRows };
                });
                setIsEditMode(true);
                setAddColumnDialogOpen(false);
                toast({ title: `"${newCol.name}" কলাম স্বতন্ত্র রুটিনে যোগ করা হয়েছে। পরিবর্তন সেভ করতে 'সেভ করুন' বাটনে ক্লিক করুন।` });
                return;
            }
            if (false) {
                setStandaloneRoutine(prev => {
                    if (!prev) return prev;
                    const nextDayData: Record<string, string[]> = {};
                    Object.entries(prev.dayData || {}).forEach(([day, arr]) => {
                        const copy = Array.isArray(arr) ? [...arr] : [];
                        copy.splice(newPeriodIdx, 0, '');
                        nextDayData[day] = copy;
                    });
                    const nextDateRows = (prev.dateRows || []).map(r => {
                        const copy = Array.isArray(r.periods) ? [...r.periods] : [];
                        copy.splice(newPeriodIdx, 0, '');
                        return { ...r, periods: copy };
                    });
                    const nextCols = [...(prev.columns && prev.columns.length > 0 ? prev.columns : DEFAULT_ROUTINE_COLUMNS)];
                    nextCols.splice(targetIndex, 0, newCol);
                    return { ...prev, columns: nextCols, dayData: nextDayData, dateRows: nextDateRows };
                });
                setIsEditMode(true);
                setAddColumnDialogOpen(false);
                toast({ title: `"${newCol.name}" কলাম স্বতন্ত্র রুটিনে যোগ করা হয়েছে। পরিবর্তন সেভ করতে 'সেভ করুন' বাটনে ক্লিক করুন।` });
                return;
            }
            setRoutineData(prevData => {
                const nextData = JSON.parse(JSON.stringify(prevData));
                Object.keys(nextData).forEach(cls => {
                    Object.keys(nextData[cls]).forEach(day => {
                        if (Array.isArray(nextData[cls][day])) {
                            nextData[cls][day].splice(newPeriodIdx, 0, '');
                        }
                    });
                });
                return nextData;
            });
            setDateRoutineRows(prevRows =>
                prevRows.map(r => {
                    const nextClasses: Record<string, string[]> = {};
                    Object.entries(r.classes || {}).forEach(([cls, arr]) => {
                        const copy = Array.isArray(arr) ? [...arr] : [];
                        copy.splice(newPeriodIdx, 0, '');
                        nextClasses[cls] = copy;
                    });
                    return { ...r, classes: nextClasses };
                })
            );
        } else if (routineScope === 'standalone') {
            setStandaloneRoutine(prev => {
                const base = prev || {
                    className: selectedClassFilter,
                    academicYear: selectedYear,
                    title: '',
                    columns: activeColumns,
                    preferredFormat: routineFormat,
                    dayData: {},
                    dateRows: []
                };
                const nextCols = [...(base.columns && base.columns.length > 0 ? base.columns : activeColumns)];
                nextCols.splice(targetIndex, 0, newCol);
                return { ...base, columns: nextCols };
            });
            setIsEditMode(true);
            setAddColumnDialogOpen(false);
            toast({ title: `"${newCol.name}" কলাম স্বতন্ত্র রুটিনে যোগ করা হয়েছে।` });
            return;
        } else if (false) {
            setStandaloneRoutine(prev => {
                if (!prev) return prev;
                const nextCols = [...(prev.columns && prev.columns.length > 0 ? prev.columns : DEFAULT_ROUTINE_COLUMNS)];
                nextCols.splice(targetIndex, 0, newCol);
                return { ...prev, columns: nextCols };
            });
            setIsEditMode(true);
            setAddColumnDialogOpen(false);
            toast({ title: `"${newCol.name}" কলাম স্বতন্ত্র রুটিনে যোগ করা হয়েছে।` });
            return;
        }

        const nextCols = [...columns];
        nextCols.splice(targetIndex, 0, newCol);
        setColumns(nextCols);
        setIsEditMode(true);
        setAddColumnDialogOpen(false);
        toast({ title: `"${newCol.name}" কলাম যোগ করা হয়েছে। পরিবর্তন সেভ করতে 'সেভ করুন' বাটনে ক্লিক করুন।` });
    };

    const openEditColumn = (col: RoutineColumnConfig, index: number) => {
        setEditingCol(col);
        setEditingColIndex(index);
        setEditColName(col.name);
        setEditColTime(col.time || '');
        setEditColumnDialogOpen(true);
    };

    const submitEditColumn = () => {
        if (!editColName.trim() || editingColIndex < 0) return;
        if (routineScope === 'standalone' && standaloneRoutine) {
            setStandaloneRoutine(prev => {
                if (!prev) return prev;
                const nextCols = [...(prev.columns && prev.columns.length > 0 ? prev.columns : DEFAULT_ROUTINE_COLUMNS)];
                nextCols[editingColIndex] = {
                    ...nextCols[editingColIndex],
                    name: editColName.trim(),
                    time: editColTime.trim()
                };
                return { ...prev, columns: nextCols };
            });
            setIsEditMode(true);
            setEditColumnDialogOpen(false);
            toast({ title: 'স্বতন্ত্র রুটিনের কলামের নাম ও সময় আপডেট করা হয়েছে।' });
            return;
        }
        const nextCols = [...columns];
        nextCols[editingColIndex] = {
            ...nextCols[editingColIndex],
            name: editColName.trim(),
            time: editColTime.trim()
        };
        setColumns(nextCols);
        setIsEditMode(true);
        setEditColumnDialogOpen(false);
        toast({ title: 'কলামের নাম ও সময় আপডেট করা হয়েছে।' });
    };

    const openDeleteColumn = (col: RoutineColumnConfig, index: number) => {
        setDeletingCol(col);
        setDeletingColIndex(index);
        setDeleteColumnDialogOpen(true);
    };

    const confirmDeleteColumn = () => {
        if (!deletingCol || deletingColIndex < 0) return;

        if (routineScope === 'standalone' && standaloneRoutine) {
            const baseCols = standaloneRoutine.columns && standaloneRoutine.columns.length > 0 ? standaloneRoutine.columns : DEFAULT_ROUTINE_COLUMNS;
            const periodIdx = deletingCol.type === 'period' ? baseCols.slice(0, deletingColIndex).filter(c => c.type === 'period').length : -1;
            setStandaloneRoutine(prev => {
                if (!prev) return prev;
                const nextCols = (prev.columns && prev.columns.length > 0 ? prev.columns : DEFAULT_ROUTINE_COLUMNS).filter((_, idx) => idx !== deletingColIndex);
                let nextDayData = prev.dayData || {};
                let nextDateRows = prev.dateRows || [];
                if (periodIdx >= 0) {
                    nextDayData = {};
                    Object.entries(prev.dayData || {}).forEach(([day, arr]) => {
                        const copy = Array.isArray(arr) ? [...arr] : [];
                        copy.splice(periodIdx, 1);
                        nextDayData[day] = copy;
                    });
                    nextDateRows = (prev.dateRows || []).map(r => {
                        const copy = Array.isArray(r.periods) ? [...r.periods] : [];
                        copy.splice(periodIdx, 1);
                        return { ...r, periods: copy };
                    });
                }
                return { ...prev, columns: nextCols, dayData: nextDayData, dateRows: nextDateRows };
            });
            setIsEditMode(true);
            setDeleteColumnDialogOpen(false);
            toast({ title: `"${deletingCol.name}" কলামটি স্বতন্ত্র রুটিন থেকে মুছে ফেলা হয়েছে।` });
            return;
        }
        
        if (deletingCol.type === 'period') {
            const periodIdx = columns.slice(0, deletingColIndex).filter(c => c.type === 'period').length;
            setRoutineData(prevData => {
                const nextData = JSON.parse(JSON.stringify(prevData));
                Object.keys(nextData).forEach(cls => {
                    Object.keys(nextData[cls]).forEach(day => {
                        if (Array.isArray(nextData[cls][day])) {
                            nextData[cls][day].splice(periodIdx, 1);
                        }
                    });
                });
                return nextData;
            });
            setDateRoutineRows(prevRows =>
                prevRows.map(r => {
                    const nextClasses: Record<string, string[]> = {};
                    Object.entries(r.classes || {}).forEach(([cls, arr]) => {
                        const copy = Array.isArray(arr) ? [...arr] : [];
                        copy.splice(periodIdx, 1);
                        nextClasses[cls] = copy;
                    });
                    return { ...r, classes: nextClasses };
                })
            );
        }

        const nextCols = columns.filter((_, idx) => idx !== deletingColIndex);
        setColumns(nextCols);
        setIsEditMode(true);
        setDeleteColumnDialogOpen(false);
        toast({ title: `"${deletingCol.name}" কলামটি মুছে ফেলা হয়েছে।` });
    };

    const handleSaveChanges = async () => {
        if (!db) return;
        if (!canManageRoutines) {
            toast({ variant: 'destructive', title: 'দুঃখিত, আপনার এটি করার অনুমতি নেই।' });
            return;
        }
        
        try {
            // Save format and scope preference to both Firestore and localStorage
            await saveRoutineSettings(db, selectedYear, {
                preferredFormat: routineFormat,
                preferredScope: routineScope,
                lastSelectedClass: selectedClassFilter
            });
            if (typeof window !== 'undefined') {
                try {
                    localStorage.setItem('routine_settings_active', JSON.stringify({
                        preferredFormat: routineFormat,
                        preferredScope: routineScope,
                        lastSelectedClass: selectedClassFilter
                    }));
                } catch {}
            }

            if (routineScope === 'standalone' && selectedClassFilter !== 'all' && standaloneRoutine) {
                const cleanDayData: Record<string, string[]> = {};
                activeRoutineDays.forEach(day => {
                    if (standaloneRoutine.dayData && standaloneRoutine.dayData[day]) {
                        cleanDayData[day] = standaloneRoutine.dayData[day];
                    } else {
                        const numPeriods = activeColumns.filter(c => c.type === 'period').length || 6;
                        cleanDayData[day] = Array(numPeriods).fill('');
                    }
                });

                const updated = {
                    ...standaloneRoutine,
                    columns: activeColumns,
                    preferredFormat: routineFormat,
                    days: activeRoutineDays,
                    dayData: cleanDayData
                };
                await saveStandaloneRoutine(db, updated);
                setStandaloneRoutine(updated);
                toast({ title: `${classNamesMap[selectedClassFilter]} শ্রেণির স্বতন্ত্র রুটিন (${routineFormat === 'date' ? 'তারিখ ভিত্তিক' : 'বার ভিত্তিক'}) সফলভাবে সেভ হয়েছে` });
                setIsEditMode(false);
                return;
            }

            await saveRoutineColumns(db, selectedYear, columns);
            await saveRoutineDays(db, selectedYear, routineDays);

            if (routineFormat === 'date') {
                await saveDateRoutine(db, selectedYear, dateRoutineRows);
                toast({ title: 'তারিখ-ভিত্তিক রুটিন ও কলাম সফলভাবে সেভ হয়েছে' });
                setIsEditMode(false);
                return;
            }

            const routinesToSave: ClassRoutine[] = [];
            Object.keys(routineData).forEach(className => {
                routineDays.forEach(day => {
                    if (routineData[className]?.[day]) {
                        routinesToSave.push({
                            academicYear: selectedYear,
                            className,
                            day,
                            periods: routineData[className][day]
                        });
                    }
                });
            });

            await saveRoutinesBatch(db, routinesToSave);
            toast({ title: 'বার-ভিত্তিক রুটিন ও কলাম সফলভাবে সেভ হয়েছে' });
            setIsEditMode(false);
            setOriginalRoutineData(routineData);
        } catch (e) {
            console.error(e);
            toast({ variant: 'destructive', title: 'সেভ করা যায়নি' });
        }
    };

    const handleCopyRoutine = async () => {
        if (!db || !targetYear || targetYear === selectedYear) {
            toast({ variant: 'destructive', title: 'সঠিক বছর নির্বাচন করুন' });
            return;
        }

        setIsLoading(true);
        try {
            await copyFullRoutineYear(db, selectedYear, targetYear);
            toast({ title: `রুটিন সফলভাবে ${toBengaliNumber(targetYear)} সালে কপি হয়েছে।` });
            setSelectedYear(targetYear);
            setActiveSection('class-routine');
        } catch (e: any) {
            console.error(e);
            toast({ variant: 'destructive', title: 'কপি করা সম্ভব হয়নি।', description: e?.message || 'আবার চেষ্টা করুন' });
        } finally {
            setIsLoading(false);
        }
    };

    const handleMakeBlank = async (
        target: RoutineTypeKey | 'all' = 'main_day',
        standaloneClass: string = 'all',
        clearLimits: boolean = false
    ) => {
        if (!db || (!isAdmin && !canManageRoutines)) return;
        
        setIsLoading(true);
        try {
            const numPeriods = columns.filter(c => c.type === 'period').length || 6;
            await clearRoutineDataByType(db, selectedYear, target, {
                standaloneClass,
                clearLimits,
                daysList: routineDays,
                numPeriods
            });

            if (target === 'all' || target === 'main_day') {
                setRoutineData({});
                setOriginalRoutineData({});
            }
            if (target === 'all' || target === 'main_date') {
                setDateRoutineRows([]);
            }
            if (target === 'all' || target === 'standalone_day' || target === 'standalone_date') {
                setStandaloneRoutine(prev => {
                    if (!prev) return prev;
                    if (standaloneClass !== 'all' && prev.className !== standaloneClass) return prev;
                    return {
                        ...prev,
                        dayData: (target === 'all' || target === 'standalone_day') ? {} : prev.dayData,
                        days: (target === 'all' || target === 'standalone_day') ? undefined : prev.days,
                        dateRows: (target === 'all' || target === 'standalone_date') ? [] : prev.dateRows,
                    };
                });
            }

            const label = target === 'all' ? 'সকল ধরনের রুটিন' : ROUTINE_TYPE_LABELS[target];
            toast({
                title: `${toBengaliNumber(selectedYear)} সালের ${label} সম্পূর্ণ খালি করা হয়েছে।${clearLimits ? ' (সাপ্তাহিক সীমাসহ)' : ''}`
            });
            await fetchData();
            if (target !== 'all') {
                const [nextScope, nextFormat] = target.split('_') as [RoutineScope, RoutineFormat];
                setRoutineScope(nextScope);
                setRoutineFormat(nextFormat);
                if (nextScope === 'standalone' && standaloneClass !== 'all') {
                    setSelectedClassFilter(standaloneClass);
                }
            }
            setActiveSection('class-routine');
        } catch (e: any) {
            console.error(e);
            toast({ variant: 'destructive', title: 'রুটিন মুছতে সমস্যা হয়েছে', description: e?.message || 'আবার চেষ্টা করুন' });
        } finally {
            setIsLoading(false);
        }
    };

    const sidebarItems = useMemo(() => {
        const items: any[] = [];
        if (canViewRoutines) {
            items.push({ id: 'class-routine', label: 'ক্লাস রুটিন', icon: CalendarClock, color: 'text-indigo-600 bg-indigo-50' });
        }
        if (canViewProxy || canManageProxy) {
            items.push({ id: 'proxy-management', label: 'বদলি ক্লাস (Proxy)', icon: Users, color: 'text-emerald-600 bg-emerald-50' });
        }
        if (isAdmin || canManageRoutines) {
            items.push({ id: 'allocation', label: 'শিক্ষক-বিষয় বণ্টন', icon: Briefcase, color: 'text-emerald-600 bg-emerald-50' });
            items.push({ id: 'subject-limits', label: 'সাপ্তাহিক বিষয় সীমা', icon: CheckSquare, color: 'text-rose-600 bg-rose-50' });
        }
        if (canViewRoutines) {
            items.push({ id: 'exam-routine', label: 'পরীক্ষার রুটিন', icon: List, color: 'text-blue-600 bg-blue-50' });
        }
        if (isAdmin || canManageRoutines) {
            items.push({ id: 'copy-routine', label: 'রুটিন কপি করুন', icon: Copy, color: 'text-amber-600 bg-amber-50' });
            items.push({ id: 'blank-routine', label: 'ফাঁকা রুটিন', icon: FilePlus, color: 'text-slate-600 bg-slate-50' });
            items.push({ id: 'statistics', label: 'পরিসংখ্যান', icon: BarChart3, color: 'text-violet-600 bg-violet-50' });
            items.push({ id: 'upload', label: 'এক্সেল আপলোড', icon: FileUp, color: 'text-rose-600 bg-rose-50' });
        }
        return items;
    }, [isAdmin, canViewRoutines, canViewProxy, canManageProxy, canManageRoutines]);

    useEffect(() => {
        if (sidebarItems.length > 0 && !sidebarItems.some(i => i.id === activeSection)) {
            setActiveSection(sidebarItems[0].id);
        }
    }, [sidebarItems, activeSection]);

    if (!isClient) return null;

    if (sidebarItems.length === 0) {
        return <PermissionNotice title="রুটিন শাখা দেখার অনুমতি নেই" />;
    }

    return (
        <TooltipProvider delayDuration={150}>
        <div className="flex min-h-screen w-full flex-col bg-[#F6F7F9] font-kalpurush">
            
            <main className="flex-1 p-3 sm:p-4 md:p-10 pb-20 print:hidden">
                <div className="max-w-[1600px] mx-auto flex flex-col md:flex-row gap-6 md:gap-8">
                    <aside className="w-full md:w-64 shrink-0 space-y-1 no-print bg-white md:bg-transparent p-3 sm:p-4 md:p-0 rounded-2xl md:rounded-none border md:border-0 md:sticky md:top-28 self-start">
                        <h2 className="text-2xl font-black mb-6 px-4 hidden md:block text-slate-900 tracking-tight">রুটিন শাখা</h2>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:flex md:flex-col gap-2 md:gap-1">
                            {sidebarItems.map(item => (
                                <button
                                    key={item.id}
                                    onClick={() => setActiveSection(item.id)}
                                    className={cn(
                                        "flex items-center gap-2 md:gap-3 px-2.5 py-2.5 md:px-4 md:py-3 rounded-xl transition-all duration-300 font-bold w-full text-left border md:border-0",
                                        activeSection === item.id ? "bg-white shadow-md text-primary border-primary/30 md:scale-105" : "bg-slate-50/70 md:bg-transparent text-muted-foreground border-slate-200/70 hover:bg-slate-200/50"
                                    )}
                                >
                                    <div className={cn("p-1.5 rounded-lg shrink-0", activeSection === item.id ? item.color : "bg-muted")}>
                                        <item.icon className="h-3.5 w-3.5" />
                                    </div>
                                    <span className="text-xs md:text-sm font-black truncate">{item.label}</span>
                                    {activeSection === item.id && <ChevronRight className="ml-auto h-3.5 w-3.5 hidden md:block shrink-0" />}
                                </button>
                            ))}
                        </div>
                    </aside>

                    <div className="flex-1 min-w-0 bg-white md:rounded-[32px] shadow-2xl md:border-[1px] border-slate-200/50 overflow-hidden min-h-[700px] flex flex-col transition-all duration-500 animate-in fade-in slide-in-from-right-4">
                        <div className="p-4 sm:p-6 lg:p-8 flex-1">
                            <div className="mb-6 border-b pb-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 no-print">
                                <div>
                                    <h2 className="text-2xl font-black text-slate-800">{sidebarItems.find(i => i.id === activeSection)?.label}</h2>
                                    <p className="text-xs font-bold text-muted-foreground mt-1">শিক্ষাবর্ষ: {Number(selectedYear).toLocaleString('bn-BD')}</p>
                                </div>
                                <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto no-print">
                                    {isEditMode ? (
                                        <>
                                            <Button variant="outline" size="sm" onClick={() => setIsEditMode(false)} className="font-bold w-full sm:w-auto h-10">বাতিল</Button>
                                            <Button size="sm" onClick={handleSaveChanges} className="font-black shadow-md w-full sm:w-auto h-10"><Save className="mr-2 h-4 w-4" /> সেভ করুন</Button>
                                        </>
                                    ) : (
                                        <>
                                            <Button variant="outline" size="sm" onClick={() => window.print()} className="font-bold bg-white w-full sm:w-auto h-10"><Printer className="mr-2 h-4 w-4" /> প্রিন্ট</Button>
                                            {canManageRoutines && activeSection === 'class-routine' && (
                                                <Button variant="outline" size="sm" onClick={() => setIsEditMode(true)} className="font-bold bg-white w-full sm:w-auto h-10"><FilePen className="mr-2 h-4 w-4" /> এডিট</Button>
                                            )}
                                        </>
                                    )}
                                </div>
                            </div>

                            {isLoading ? (
                                <div className="space-y-4"><Skeleton className="h-12 w-full" /><Skeleton className="h-64 w-full" /></div>
                            ) : (
                                <div className="animate-in fade-in duration-500">
                                    {activeSection === 'class-routine' && (
                                        <div className="space-y-6">
                                            {/* Dropdowns for View, Scope, and Format */}
                                            <div className="flex flex-col gap-4 bg-gradient-to-r from-slate-50 to-indigo-50/40 p-4 rounded-2xl border border-slate-200 shadow-xs no-print">
                                                <div className={cn("grid grid-cols-1 sm:grid-cols-2 items-end gap-3", routineFormat === 'date' ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
                                                    <div className="w-full min-w-0">
                                                        <Label className="text-[11px] font-black text-slate-500 uppercase tracking-wider block">
                                                            রুটিন ভিউ / শ্রেণি নির্বাচন:
                                                        </Label>
                                                        <Select
                                                            value={selectedClassFilter}
                                                            onValueChange={(val) => {
                                                                setSelectedClassFilter(val);
                                                                if (val === 'all' && routineScope === 'standalone') {
                                                                    setRoutineScope('main');
                                                                }
                                                            }}
                                                        >
                                                            <SelectTrigger className="w-full w-full h-10 mt-1 font-black text-sm bg-white border-2 border-primary/40 rounded-xl shadow-xs">
                                                                <SelectValue placeholder="শ্রেণি নির্বাচন করুন" />
                                                            </SelectTrigger>
                                                            <SelectContent className="font-kalpurush">
                                                                {routineScope === 'main' && (
                                                                    <SelectItem value="all" className="font-black py-2 text-primary">
                                                                        📋 সকল শ্রেণি (সমন্বিত রুটিন)
                                                                    </SelectItem>
                                                                )}
                                                                {Object.entries(classNamesMap).map(([val, label]) => (
                                                                    <SelectItem key={val} value={val} className="font-bold py-2">
                                                                        🏫 {label} শ্রেণি
                                                                    </SelectItem>
                                                                ))}
                                                            </SelectContent>
                                                        </Select>
                                                    </div>

                                                    <div className="w-full min-w-0">
                                                        <Label className="text-[11px] font-black text-slate-500 uppercase tracking-wider block">
                                                            রুটিনের ধরন:
                                                        </Label>
                                                        <Select
                                                            value={routineScope}
                                                            onValueChange={(val: 'main' | 'standalone') => {
                                                                setRoutineScope(val);
                                                                const nextClass = (val === 'standalone' && selectedClassFilter === 'all') ? '6' : selectedClassFilter;
                                                                if (val === 'standalone' && selectedClassFilter === 'all') {
                                                                    setSelectedClassFilter('6');
                                                                }
                                                                if (typeof window !== 'undefined') {
                                                                    try {
                                                                        localStorage.setItem('routine_settings_active', JSON.stringify({
                                                                            preferredFormat: routineFormat,
                                                                            preferredScope: val,
                                                                            lastSelectedClass: nextClass
                                                                        }));
                                                                    } catch {}
                                                                }
                                                                if (db) {
                                                                    saveRoutineSettings(db, selectedYear, {
                                                                        preferredScope: val,
                                                                        preferredFormat: routineFormat,
                                                                        lastSelectedClass: nextClass
                                                                    });
                                                                }
                                                            }}
                                                        >
                                                            <SelectTrigger className="w-full w-full h-10 mt-1 font-black text-sm bg-white border-2 border-indigo-300 rounded-xl shadow-xs">
                                                                <SelectValue />
                                                            </SelectTrigger>
                                                            <SelectContent className="font-kalpurush">
                                                                <SelectItem value="main" className="font-bold py-2">
                                                                    🔗 মেইন রুটিন (সমন্বিত)
                                                                </SelectItem>
                                                                <SelectItem value="standalone" className="font-bold py-2 text-indigo-700">
                                                                    📌 স্বতন্ত্র শ্রেণি রুটিন (মেইনে যুক্ত হবে না)
                                                                </SelectItem>
                                                            </SelectContent>
                                                        </Select>
                                                    </div>

                                                    <div className="w-full min-w-0">
                                                        <Label className="text-[11px] font-black text-slate-500 uppercase tracking-wider block">
                                                            রুটিন তৈরির পদ্ধতি:
                                                        </Label>
                                                        <Select
                                                            value={routineFormat}
                                                            onValueChange={(val: 'day' | 'date') => {
                                                                setRoutineFormat(val);
                                                                if (routineScope === 'standalone' && selectedClassFilter !== 'all') {
                                                                    setStandaloneRoutine(prev => {
                                                                        const updated = prev ? { ...prev, preferredFormat: val } : {
                                                                            className: selectedClassFilter,
                                                                            academicYear: selectedYear,
                                                                            title: '',
                                                                            columns: activeColumns,
                                                                            preferredFormat: val,
                                                                            dayData: {},
                                                                            dateRows: []
                                                                        };
                                                                        if (db) {
                                                                            saveStandaloneRoutine(db, updated);
                                                                        }
                                                                        return updated;
                                                                    });
                                                                }
                                                                if (typeof window !== 'undefined') {
                                                                    try {
                                                                        localStorage.setItem('routine_settings_active', JSON.stringify({
                                                                            preferredFormat: val,
                                                                            preferredScope: routineScope,
                                                                            lastSelectedClass: selectedClassFilter
                                                                        }));
                                                                        localStorage.setItem(`routine_format_${selectedYear}_${selectedClassFilter}`, val);
                                                                    } catch {}
                                                                }
                                                                if (db) {
                                                                    saveRoutineSettings(db, selectedYear, {
                                                                        preferredFormat: val,
                                                                        preferredScope: routineScope,
                                                                        lastSelectedClass: selectedClassFilter
                                                                    });
                                                                }
                                                            }}
                                                        >
                                                            <SelectTrigger className="w-full w-full h-10 mt-1 font-black text-sm bg-white border-2 border-emerald-300 rounded-xl shadow-xs">
                                                                <SelectValue />
                                                            </SelectTrigger>
                                                            <SelectContent className="font-kalpurush">
                                                                <SelectItem value="day" className="font-bold py-2">
                                                                    📅 বার হিসেবে
                                                                </SelectItem>
                                                                <SelectItem value="date" className="font-bold py-2 text-emerald-700">
                                                                    📆 তারিখ হিসেবে
                                                                </SelectItem>
                                                            </SelectContent>
                                                        </Select>
                                                    </div>

                                                    {routineFormat === 'date' && (() => {
                                                        const rawDateRowsForCount = routineScope === 'standalone' && standaloneRoutine
                                                            ? (standaloneRoutine.dateRows || [])
                                                            : dateRoutineRows;
                                                        const monthCounts: Record<string, number> = {};
                                                        rawDateRowsForCount.forEach(r => {
                                                            const m = extractMonthFromDateStr(r.date);
                                                            if (m) monthCounts[m] = (monthCounts[m] || 0) + 1;
                                                        });
                                                        return (
                                                            <div className="w-full min-w-0">
                                                                <Label className="text-[11px] font-black text-emerald-700 uppercase tracking-wider block">
                                                                    মাসের নাম:
                                                                </Label>
                                                                <Select value={selectedDateMonth} onValueChange={setSelectedDateMonth}>
                                                                    <SelectTrigger className="w-full w-full h-10 mt-1 font-black text-sm bg-white border-2 border-emerald-400 rounded-xl shadow-xs">
                                                                        <SelectValue placeholder="মাস নির্বাচন করুন" />
                                                                    </SelectTrigger>
                                                                    <SelectContent className="font-kalpurush max-h-72">
                                                                        <SelectItem value="all" className="font-black py-2">
                                                                            🗓️ সকল মাস ({toBengaliNumber(rawDateRowsForCount.length)})
                                                                        </SelectItem>
                                                                        {routineMonthOptions.map(m => (
                                                                            <SelectItem key={m.value} value={m.value} className="font-bold py-1.5">
                                                                                {m.label}{monthCounts[m.value] ? ` (${toBengaliNumber(monthCounts[m.value])}টি)` : ''}
                                                                            </SelectItem>
                                                                        ))}
                                                                    </SelectContent>
                                                                </Select>
                                                            </div>
                                                        );
                                                    })()}
                                                </div>

                                                {routineScope === 'standalone' && selectedClassFilter !== 'all' && standaloneRoutine && (
                                                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2 border-t border-slate-200/70">
                                                        <Input
                                                            value={standaloneRoutine.title || ''}
                                                            onChange={(e) => setStandaloneRoutine(prev => prev ? { ...prev, title: e.target.value } : prev)}
                                                            disabled={!isEditMode}
                                                            placeholder={`${classNamesMap[selectedClassFilter]} শ্রেণির স্বতন্ত্র রুটিনের শিরোনাম (যেমন: বিশেষ কোচিং / পরীক্ষা প্রস্তুতি)...`}
                                                            className="h-9 text-xs font-bold bg-white border-indigo-200 max-w-md"
                                                        />
                                                        <span className="text-xs font-bold text-indigo-700 flex items-center gap-1.5">
                                                            <Info className="w-4 h-4 shrink-0" />
                                                            এটি শুধুমাত্র {classNamesMap[selectedClassFilter]} শ্রেণির জন্য আলাদাভাবে সেভ হবে — মেইন রুটিনে যুক্ত হবে না।
                                                        </span>
                                                    </div>
                                                )}
                                            </div>

                                            {routineFormat === 'date' ? (() => {
                                                const allMappedDateRows = routineScope === 'standalone'
                                                    ? (standaloneRoutine?.dateRows || []).map(r => ({
                                                        id: r.id,
                                                        date: r.date,
                                                        classes: { [selectedClassFilter]: r.periods }
                                                    }))
                                                    : dateRoutineRows;
                                                const filteredDateRows = selectedDateMonth === 'all'
                                                    ? allMappedDateRows
                                                    : allMappedDateRows.filter(r => extractMonthFromDateStr(r.date) === selectedDateMonth);
                                                return (
                                                <DateRoutineTable
                                                    rows={filteredDateRows}
                                                    selectedClass={selectedClassFilter}
                                                    isEditMode={isEditMode}
                                                    columns={activeColumns}
                                                    teacherColorMap={teacherColorMap}
                                                    isMounted={isMounted}
                                                    allocationsList={scopedAllocationsList}
                                                    mainRoutineData={routineData}
                                                    onAddColumn={openAddColumn}
                                                    onDeleteColumn={openDeleteColumn}
                                                    onEditColumn={openEditColumn}
                                                    onDateChange={(rowId, newDate) => {
                                                        const updateRowsWithAutoIncrement = (rows: any[]) => {
                                                            const targetIdx = rows.findIndex(r => r.id === rowId);
                                                            if (targetIdx === -1) return rows;
                                                            const updated = [...rows];
                                                            updated[targetIdx] = { ...updated[targetIdx], date: newDate };
                                                            
                                                            // Auto-update subsequent rows based on previous date
                                                            if (newDate && newDate.trim()) {
                                                                const clean = newDate.trim().replace(/-/g, '/');
                                                                const parsed = new Date(clean);
                                                                if (!isNaN(parsed.getTime())) {
                                                                    let nextD = new Date(parsed.getTime());
                                                                    for (let i = targetIdx + 1; i < updated.length; i++) {
                                                                        nextD.setDate(nextD.getDate() + 1);
                                                                        try {
                                                                            updated[i] = { ...updated[i], date: format(nextD, 'yyyy-MM-dd') };
                                                                        } catch {}
                                                                    }
                                                                }
                                                            }
                                                            return updated;
                                                        };

                                                        if (routineScope === 'standalone') {
                                                            setStandaloneRoutine(prev => prev ? {
                                                                ...prev,
                                                                dateRows: updateRowsWithAutoIncrement(prev.dateRows)
                                                            } : prev);
                                                        } else {
                                                            setDateRoutineRows(prev => updateRowsWithAutoIncrement(prev));
                                                        }
                                                    }}
                                                    onCellChange={(rowId, cls, periodIdx, value) => {
                                                        const numPeriods = activeColumns.filter(c => c.type === 'period').length || 6;
                                                        if (routineScope === 'standalone') {
                                                            setStandaloneRoutine(prev => {
                                                                if (!prev) return prev;
                                                                return {
                                                                    ...prev,
                                                                    dateRows: prev.dateRows.map(r => {
                                                                        if (r.id !== rowId) return r;
                                                                        const nextPeriods = [...(r.periods || [])];
                                                                        while (nextPeriods.length < numPeriods) nextPeriods.push('');
                                                                        nextPeriods[periodIdx] = value;
                                                                        return { ...r, periods: nextPeriods };
                                                                    })
                                                                };
                                                            });
                                                        } else {
                                                            setDateRoutineRows(prev => prev.map(r => {
                                                                if (r.id !== rowId) return r;
                                                                const nextClasses = { ...(r.classes || {}) };
                                                                const nextPeriods = [...(nextClasses[cls] || [])];
                                                                while (nextPeriods.length < numPeriods) nextPeriods.push('');
                                                                nextPeriods[periodIdx] = value;
                                                                nextClasses[cls] = nextPeriods;
                                                                return { ...r, classes: nextClasses };
                                                            }));
                                                        }
                                                    }}
                                                    onAddRow={(insertAfterIndex?: number) => {
                                                        const numPeriods = activeColumns.filter(c => c.type === 'period').length || 6;
                                                        const newId = `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

                                                        const insertAndAutoIncrement = (currentRows: any[], isStandalone: boolean) => {
                                                            let baseRows = [...currentRows];
                                                            let resolvedAfterIdx = insertAfterIndex;
                                                            if (selectedDateMonth !== 'all' && insertAfterIndex !== undefined && insertAfterIndex >= 0) {
                                                                const targetRowId = filteredDateRows[insertAfterIndex]?.id;
                                                                const realIdx = targetRowId ? baseRows.findIndex(r => r.id === targetRowId) : -1;
                                                                if (realIdx !== -1) resolvedAfterIdx = realIdx;
                                                            }
                                                            const atIndex = (resolvedAfterIdx !== undefined && resolvedAfterIdx >= 0) ? resolvedAfterIdx + 1 : baseRows.length;
                                                            
                                                            // Find reference date from prior row (respecting active month filter)
                                                            let refDateStr = '';
                                                            const matchesMonthFilter = (d?: string) => selectedDateMonth === 'all' || extractMonthFromDateStr(d || '') === selectedDateMonth;
                                                            for (let i = atIndex - 1; i >= 0; i--) {
                                                                const d = baseRows[i]?.date?.trim();
                                                                if (d && matchesMonthFilter(d)) {
                                                                    refDateStr = d;
                                                                    break;
                                                                }
                                                            }
                                                            if (!refDateStr) {
                                                                for (let i = atIndex; i < baseRows.length; i++) {
                                                                    const d = baseRows[i]?.date?.trim();
                                                                    if (d && matchesMonthFilter(d)) {
                                                                        refDateStr = d;
                                                                        break;
                                                                    }
                                                                }
                                                            }

                                                            let newRowDate = selectedDateMonth !== 'all'
                                                                ? `${selectedYear}-${selectedDateMonth}-01`
                                                                : format(new Date(), 'yyyy-MM-dd');
                                                            if (refDateStr) {
                                                                const parsed = new Date(refDateStr.replace(/-/g, '/'));
                                                                if (!isNaN(parsed.getTime())) {
                                                                    parsed.setDate(parsed.getDate() + 1);
                                                                    try {
                                                                        newRowDate = format(parsed, 'yyyy-MM-dd');
                                                                    } catch {}
                                                                }
                                                            }

                                                            const newRowItem = isStandalone
                                                                ? { id: newId, date: newRowDate, periods: Array(numPeriods).fill('') }
                                                                : { id: newId, date: newRowDate, classes: {} };

                                                            baseRows.splice(atIndex, 0, newRowItem);

                                                            // Auto-increment any rows after the inserted row
                                                            if (newRowDate) {
                                                                const parsed = new Date(newRowDate.replace(/-/g, '/'));
                                                                if (!isNaN(parsed.getTime())) {
                                                                    let curD = new Date(parsed.getTime());
                                                                    for (let i = atIndex + 1; i < baseRows.length; i++) {
                                                                        curD.setDate(curD.getDate() + 1);
                                                                        try {
                                                                            baseRows[i] = { ...baseRows[i], date: format(curD, 'yyyy-MM-dd') };
                                                                        } catch {}
                                                                    }
                                                                }
                                                            }
                                                            return baseRows;
                                                        };

                                                        if (routineScope === 'standalone') {
                                                            setStandaloneRoutine(prev => {
                                                                const base = prev || {
                                                                    className: selectedClassFilter,
                                                                    academicYear: selectedYear,
                                                                    title: '',
                                                                    columns: activeColumns,
                                                                    preferredFormat: 'date' as const,
                                                                    dayData: {},
                                                                    dateRows: []
                                                                };
                                                                return {
                                                                    ...base,
                                                                    dateRows: insertAndAutoIncrement(base.dateRows, true)
                                                                };
                                                            });
                                                        } else {
                                                            setDateRoutineRows(prev => insertAndAutoIncrement(prev, false));
                                                        }
                                                    }}
                                                    onDeleteRow={(rowId) => {
                                                        if (routineScope === 'standalone') {
                                                            setStandaloneRoutine(prev => prev ? {
                                                                ...prev,
                                                                dateRows: prev.dateRows.filter(r => r.id !== rowId)
                                                            } : prev);
                                                        } else {
                                                            setDateRoutineRows(prev => prev.filter(r => r.id !== rowId));
                                                        }
                                                    }}
                                                    subjectLimitsMap={subjectLimitsMap}
                                                    allowDefaultTeacherFallback={allowDefaultTeacherFallback}
                                                />
                                                );
                                            })() : (
                                                <CombinedRoutineTable 
                                                    routineData={
                                                        routineScope === 'standalone' && standaloneRoutine
                                                            ? { ...routineData, [selectedClassFilter]: standaloneRoutine.dayData || {} }
                                                            : routineData
                                                    } 
                                                    conflicts={routineScope === 'standalone' ? standaloneDisplayConflicts : displayConflicts} 
                                                    isEditMode={isEditMode} 
                                                    onCellChange={(cls, day, periodIdx, value) => {
                                                        if (routineScope === 'standalone') {
                                                            const numPeriods = activeColumns.filter(c => c.type === 'period').length || 6;
                                                            setStandaloneRoutine(prev => {
                                                                if (!prev) return prev;
                                                                const nextDayData = { ...(prev.dayData || {}) };
                                                                const nextPeriods = [...(nextDayData[day] || [])];
                                                                while (nextPeriods.length < numPeriods) nextPeriods.push('');
                                                                nextPeriods[periodIdx] = value;
                                                                nextDayData[day] = nextPeriods;
                                                                return { ...prev, dayData: nextDayData };
                                                            });
                                                        } else {
                                                            handleCellChange(cls, day, periodIdx, value);
                                                        }
                                                    }} 
                                                    teacherColorMap={teacherColorMap} 
                                                    isMounted={isMounted}
                                                    columns={activeColumns}
                                                    onAddColumn={openAddColumn}
                                                    onDeleteColumn={openDeleteColumn}
                                                    onEditColumn={openEditColumn}
                                                    selectedClass={selectedClassFilter}
                                                    allocationsList={scopedAllocationsList}
                                                    routineDays={activeRoutineDays}
                                                    onAddDay={() => setAddDayDialogOpen(true)}
                                                    onDeleteDay={handleDeleteDay}
                                                    subjectLimitsMap={subjectLimitsMap}
                                                    allowDefaultTeacherFallback={allowDefaultTeacherFallback}
                                                />
                                            )}
                                        </div>
                                    )}
                                    {activeSection === 'proxy-management' && (
                                        <ProxyManagementTab routineData={routineData} academicYear={selectedYear} />
                                    )}
                                    {activeSection === 'allocation' && (
                                        <TeacherAllocationTab
                                            staffList={allStaff}
                                            routineData={routineData}
                                            academicYear={selectedYear}
                                            initialScope={routineScope}
                                            initialFormat={routineFormat}
                                            initialClass={selectedClassFilter !== 'all' ? selectedClassFilter : '6'}
                                            onAllocationUpdated={fetchData}
                                        />
                                    )}
                                    {activeSection === 'subject-limits' && (
                                        <SubjectLimitsTab 
                                            routineData={routineData} 
                                            academicYear={selectedYear} 
                                            columns={activeColumns}
                                            limitsByType={subjectLimitsByType}
                                            onLimitsUpdated={(rType, updated) => {
                                                setSubjectLimitsByType(prev => ({
                                                    ...prev,
                                                    [rType]: updated
                                                }));
                                            }}
                                            routineDays={activeRoutineDays}
                                            dateRoutineRows={dateRoutineRows}
                                            standaloneRoutine={standaloneRoutine}
                                            initialScope={routineScope}
                                            initialFormat={routineFormat}
                                            initialClass={selectedClassFilter !== 'all' ? selectedClassFilter : '6'}
                                            onNavigateToRoutine={(scope, format, cls) => {
                                                setRoutineScope(scope);
                                                setRoutineFormat(format);
                                                if (cls) setSelectedClassFilter(cls);
                                                setActiveSection('class-routine');
                                                if (typeof window !== 'undefined') {
                                                    try {
                                                        localStorage.setItem('routine_settings_active', JSON.stringify({
                                                            preferredFormat: format,
                                                            preferredScope: scope,
                                                            lastSelectedClass: cls || selectedClassFilter
                                                        }));
                                                    } catch {}
                                                }
                                                if (db) {
                                                    saveRoutineSettings(db, selectedYear, {
                                                        preferredFormat: format,
                                                        preferredScope: scope,
                                                        lastSelectedClass: cls || selectedClassFilter
                                                    });
                                                }
                                            }}
                                        />
                                    )}
                                    {activeSection === 'exam-routine' && (
                                        <ExamRoutineTab />
                                    )}
                                    {activeSection === 'copy-routine' && (
                                        <CopyRoutineTab 
                                            onCopy={handleCopyRoutine} 
                                            targetYear={targetYear} 
                                            setTargetYear={setTargetYear} 
                                            availableYears={availableYears} 
                                            selectedYear={selectedYear}
                                            isProcessing={isLoading}
                                        />
                                    )}
                                    {activeSection === 'blank-routine' && (
                                        <BlankRoutineTab
                                            onReset={handleMakeBlank}
                                            selectedYear={selectedYear}
                                            isProcessing={isLoading}
                                            defaultRoutineType={activeRoutineType}
                                            defaultStandaloneClass={selectedClassFilter}
                                        />
                                    )}
                                    {activeSection === 'statistics' && (
                                        <RoutineStatistics stats={stats} />
                                    )}
                                    {activeSection === 'upload' && (
                                        <BulkRoutineUploadTab onRoutineParsed={(d) => { setRoutineData(d); setIsEditMode(true); }} />
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Dialog: নতুন বার / রো যোগ */}
                <Dialog open={addDayDialogOpen} onOpenChange={setAddDayDialogOpen}>
                    <DialogContent className="sm:max-w-md font-kalpurush">
                        <DialogHeader>
                            <DialogTitle className="text-xl font-black text-slate-800 flex items-center gap-2">
                                <Plus className="w-5 h-5 text-emerald-600 stroke-[3]" />
                                নতুন বার / রো যোগ করুন
                            </DialogTitle>
                            <DialogDescription className="text-xs font-bold text-muted-foreground">
                                রুটিনে নতুন দিনের রো যোগ করার জন্য নিচের থেকে নির্বাচন করুন অথবা নাম লিখুন।
                            </DialogDescription>
                        </DialogHeader>

                        <div className="space-y-4 py-2">
                            <div>
                                <Label className="text-xs font-black text-slate-700">দ্রুত নির্বাচন:</Label>
                                <div className="flex flex-wrap gap-2 mt-1.5">
                                    {["শুক্রবার", "শনিবার", "রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার"].map(d => {
                                        const exists = routineDays.includes(d);
                                        return (
                                            <Button
                                                key={d}
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                disabled={exists}
                                                onClick={() => handleAddDay(d)}
                                                className={cn(
                                                    "font-bold text-xs h-8",
                                                    exists ? "opacity-50 line-through" : "hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300"
                                                )}
                                            >
                                                {d} {exists ? '(যুক্ত)' : '+'}
                                            </Button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div>
                                <Label className="text-xs font-black text-slate-700">অথবা কাস্টম বারের নাম লিখুন:</Label>
                                <Input
                                    value={newDayName}
                                    onChange={(e) => setNewDayName(e.target.value)}
                                    placeholder="যেমন: বিশেষ ক্লাস, শুক্রবার..."
                                    className="font-bold text-sm mt-1"
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && newDayName.trim()) {
                                            e.preventDefault();
                                            handleAddDay(newDayName);
                                        }
                                    }}
                                />
                            </div>
                        </div>

                        <DialogFooter className="gap-2 sm:gap-0">
                            <Button variant="outline" onClick={() => setAddDayDialogOpen(false)} className="font-bold">
                                বাতিল
                            </Button>
                            <Button 
                                onClick={() => handleAddDay(newDayName)} 
                                disabled={!newDayName.trim()}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white font-black shadow-md"
                            >
                                <Plus className="w-4 h-4 mr-1 stroke-[3]" />
                                রো যোগ করুন
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>

                {/* Dialog: নতুন কলাম যোগ */}
                <Dialog open={addColumnDialogOpen} onOpenChange={setAddColumnDialogOpen}>
                    <DialogContent className="sm:max-w-md font-kalpurush">
                        <DialogHeader>
                            <DialogTitle className="text-xl font-black text-slate-800 flex items-center gap-2">
                                <Plus className="w-5 h-5 text-emerald-600 stroke-[3]" />
                                নতুন কলাম যোগ করুন
                            </DialogTitle>
                            <DialogDescription className="text-xs font-bold text-muted-foreground">
                                {targetInsertIndex === -1 ? 'টেবিলের শুরুতে (১ম পিরিয়ডের আগে) যোগ হবে' : `‘${columns[targetInsertIndex]?.name}’ কলামের ঠিক ডানে নতুন কলাম যোগ হবে`}
                            </DialogDescription>
                        </DialogHeader>

                        <div className="space-y-4 py-2">
                            <div>
                                <Label className="text-xs font-black text-slate-700">কলামের ধরণ:</Label>
                                <div className="grid grid-cols-2 gap-2 mt-1.5">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setNewColType('period');
                                            const currentPeriodCount = columns.filter(c => c.type === 'period').length;
                                            const ordinals = ['১ম', '২য়', '৩য়', '৪র্থ', '৫ম', '৬ষ্ঠ', '৭ম', '৮ম', '৯ম', '১০ম', '১১তম', '১২তম'];
                                            setNewColName(ordinals[currentPeriodCount] || `${toBengaliNumber(currentPeriodCount + 1)}ম`);
                                        }}
                                        className={cn(
                                            "py-2 px-3 rounded-lg border-2 text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer",
                                            newColType === 'period' ? "border-emerald-600 bg-emerald-50 text-emerald-800 shadow-sm" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                                        )}
                                    >
                                        <CalendarClock className="w-4 h-4 text-emerald-600" />
                                        পিরিয়ড (ক্লাস)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setNewColType('break');
                                            setNewColName('বিরতি');
                                            setNewColTime('টিফিন');
                                        }}
                                        className={cn(
                                            "py-2 px-3 rounded-lg border-2 text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer",
                                            newColType === 'break' ? "border-amber-600 bg-amber-50 text-amber-800 shadow-sm" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                                        )}
                                    >
                                        <span className="text-base">☕</span>
                                        বিরতি (টিফিন)
                                    </button>
                                </div>
                            </div>

                            <div>
                                <Label className="text-xs font-black text-slate-700">কলামের নাম:</Label>
                                <Input
                                    value={newColName}
                                    onChange={(e) => setNewColName(e.target.value)}
                                    placeholder="যেমন: ৬ষ্ঠ, ৭ম, বিশেষ ক্লাস..."
                                    className="font-bold text-sm mt-1"
                                />
                            </div>

                            <div>
                                <Label className="text-xs font-black text-slate-700">
                                    {newColType === 'period' ? 'পিরিয়ডের সময় (ঐচ্ছিক):' : 'বিরতির শিরোনাম বা সময় (ঐচ্ছিক):'}
                                </Label>
                                <Input
                                    value={newColTime}
                                    onChange={(e) => setNewColTime(e.target.value)}
                                    placeholder="যেমন: ০৩:২০ - ০৪:০০"
                                    className="font-bold text-sm mt-1"
                                />
                            </div>
                        </div>

                        <DialogFooter className="gap-2 sm:gap-0">
                            <Button variant="outline" onClick={() => setAddColumnDialogOpen(false)} className="font-bold">
                                বাতিল
                            </Button>
                            <Button onClick={submitAddColumn} className="bg-emerald-600 hover:bg-emerald-700 text-white font-black shadow-md">
                                <Plus className="w-4 h-4 mr-1 stroke-[3]" />
                                কলাম যোগ করুন
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>

                {/* Dialog: কলামের নাম ও সময় সম্পাদনা */}
                <Dialog open={editColumnDialogOpen} onOpenChange={setEditColumnDialogOpen}>
                    <DialogContent className="sm:max-w-md font-kalpurush">
                        <DialogHeader>
                            <DialogTitle className="text-xl font-black text-slate-800 flex items-center gap-2">
                                <FilePen className="w-5 h-5 text-primary" />
                                কলামের নাম ও সময় সম্পাদনা
                            </DialogTitle>
                            <DialogDescription className="text-xs font-bold text-muted-foreground">
                                এই কলামের শিরোনাম ও সময় পরিবর্তন করুন
                            </DialogDescription>
                        </DialogHeader>

                        <div className="space-y-4 py-2">
                            <div>
                                <Label className="text-xs font-black text-slate-700">কলামের নাম:</Label>
                                <Input
                                    value={editColName}
                                    onChange={(e) => setEditColName(e.target.value)}
                                    placeholder="কলামের নাম"
                                    className="font-bold text-sm mt-1"
                                />
                            </div>

                            <div>
                                <Label className="text-xs font-black text-slate-700">সময়:</Label>
                                <Input
                                    value={editColTime}
                                    onChange={(e) => setEditColTime(e.target.value)}
                                    placeholder="যেমন: ১০:০০ - ১১:২০"
                                    className="font-bold text-sm mt-1"
                                />
                            </div>
                        </div>

                        <DialogFooter className="gap-2 sm:gap-0">
                            <Button variant="outline" onClick={() => setEditColumnDialogOpen(false)} className="font-bold">
                                বাতিল
                            </Button>
                            <Button onClick={submitEditColumn} className="bg-primary text-white font-black shadow-md">
                                আপডেট করুন
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>

                {/* AlertDialog: কলাম ডিলিট নিশ্চিতকরণ */}
                <AlertDialog open={deleteColumnDialogOpen} onOpenChange={setDeleteColumnDialogOpen}>
                    <AlertDialogContent className="font-kalpurush">
                        <AlertDialogHeader>
                            <AlertDialogTitle className="text-xl font-black text-rose-600 flex items-center gap-2">
                                <Trash2 className="w-5 h-5 stroke-[2.5]" />
                                কলামটি কি মুছে ফেলতে চান?
                            </AlertDialogTitle>
                            <AlertDialogDescription className="text-sm font-bold text-slate-700 mt-2">
                                আপনি কি নিশ্চিত যে <span className="text-black font-black underline">"{deletingCol?.name}"</span> কলামটি মুছে ফেলতে চান?
                                {deletingCol?.type === 'period' && (
                                    <span className="block text-rose-600 font-bold mt-1">
                                        সতর্কতা: এই পিরিয়ডের অন্তর্ভুক্ত সকল শ্রেণির ক্লাস তথ্য মুছে যাবে।
                                    </span>
                                )}
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel className="font-bold">বাতিল</AlertDialogCancel>
                            <AlertDialogAction 
                                onClick={confirmDeleteColumn}
                                className="bg-rose-600 hover:bg-rose-700 text-white font-black shadow-md"
                            >
                                হ্যাঁ, মুছে ফেলুন
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            </main>

            {(() => {
                const MAX_PRINT_COLS = 7;
                const colPages: RoutineColumnConfig[][] = [];
                for (let i = 0; i < activeColumns.length; i += MAX_PRINT_COLS) {
                    colPages.push(activeColumns.slice(i, i + MAX_PRINT_COLS));
                }
                if (colPages.length === 0) colPages.push([]);

                const rawPrintDateRows = routineScope === 'standalone' && standaloneRoutine
                    ? (standaloneRoutine.dateRows || []).map(r => ({
                        id: r.id,
                        date: r.date,
                        classes: { [selectedClassFilter]: r.periods }
                    }))
                    : dateRoutineRows;
                const activeDateRows = selectedDateMonth === 'all'
                    ? rawPrintDateRows
                    : rawPrintDateRows.filter(r => extractMonthFromDateStr(r.date) === selectedDateMonth);

                const activeDayData = routineScope === 'standalone' && standaloneRoutine
                    ? { [selectedClassFilter]: standaloneRoutine.dayData || {} }
                    : routineData;

                const activeClasses = selectedClassFilter === 'all' ? ['6', '7', '8', '9', '10'] : [selectedClassFilter];
                const activeDays = activeRoutineDays;

                const estimatePageZoom = (pageCols: RoutineColumnConfig[]) => {
                    const colCount = Math.max(1, pageCols.length);
                    const approxCharsPerLine = Math.max(12, Math.floor(24 * (7 / colCount)));
                    let totalRowHeight = 36; // table header

                    if (routineFormat === 'date') {
                        const rowsToMeasure = activeDateRows.length > 0 ? activeDateRows : [{ id: 'empty', date: '', classes: {} }];
                        rowsToMeasure.forEach(r => {
                            activeClasses.forEach(cls => {
                                const periods = r.classes?.[cls] || [];
                                let maxLines = 2;
                                pageCols.forEach(col => {
                                    const origIdx = activeColumns.findIndex(c => c.id === col.id);
                                    const cell = periods[origIdx] || '';
                                    if (cell) {
                                        const lines = Math.ceil(cell.length / approxCharsPerLine);
                                        if (lines > maxLines) maxLines = lines;
                                    }
                                });
                                totalRowHeight += 10 + Math.min(4, maxLines) * 9.5;
                            });
                        });
                    } else {
                        activeDays.forEach(day => {
                            activeClasses.forEach(cls => {
                                const periods = activeDayData?.[cls]?.[day] || [];
                                let maxLines = 1;
                                pageCols.forEach(col => {
                                    const origIdx = activeColumns.findIndex(c => c.id === col.id);
                                    const cell = periods[origIdx] || '';
                                    if (cell) {
                                        const lines = Math.ceil(cell.length / approxCharsPerLine);
                                        if (lines > maxLines) maxLines = lines;
                                    }
                                });
                                totalRowHeight += 10 + Math.min(4, maxLines) * 9.5;
                            });
                        });
                    }

                    const estHeight = 115 + totalRowHeight;
                    return Math.max(0.32, Math.min(0.95, 650 / estHeight));
                };

                const remapRowPeriods = (periods: string[], pageCols: RoutineColumnConfig[]) =>
                    pageCols.map(col => {
                        const origIdx = activeColumns.findIndex(c => c.id === col.id);
                        return origIdx >= 0 ? (periods[origIdx] || '') : '';
                    });

                // Compute subject-wise class count for the printed routine
                const subjectCountsMap = new Map<string, number>();
                const periodIndices = activeColumns
                    .map((col, idx) => (col.type === 'period' ? idx : -1))
                    .filter(idx => idx >= 0);

                if (routineFormat === 'date') {
                    activeDateRows.forEach(r => {
                        activeClasses.forEach(cls => {
                            const periods = r.classes?.[cls] || [];
                            periodIndices.forEach(pIdx => {
                                const raw = (periods[pIdx] || '').trim();
                                if (!raw) return;
                                const subName = raw.split(' - ')[0].trim();
                                if (subName) {
                                    subjectCountsMap.set(subName, (subjectCountsMap.get(subName) || 0) + 1);
                                }
                            });
                        });
                    });
                } else {
                    activeDays.forEach(day => {
                        activeClasses.forEach(cls => {
                            const periods = activeDayData?.[cls]?.[day] || [];
                            periodIndices.forEach(pIdx => {
                                const raw = (periods[pIdx] || '').trim();
                                if (!raw) return;
                                const subName = raw.split(' - ')[0].trim();
                                if (subName) {
                                    subjectCountsMap.set(subName, (subjectCountsMap.get(subName) || 0) + 1);
                                }
                            });
                        });
                    });
                }

                const subjectSummaryList = Array.from(subjectCountsMap.entries())
                    .map(([subject, count]) => ({ subject, count }))
                    .sort((a, b) => b.count - a.count || a.subject.localeCompare(b.subject, 'bn'));
                const totalSubjectClasses = subjectSummaryList.reduce((acc, s) => acc + s.count, 0);

                return (
                    <>
                        <div className="printable-area routine-print-container text-black bg-white hidden print:block p-0 font-kalpurush w-full">
                            {colPages.map((pageCols, pageIdx) => {
                                const printZoom = estimatePageZoom(pageCols);
                                const mappedDateRows = activeDateRows.map(r => ({
                                    ...r,
                                    classes: Object.fromEntries(
                                        Object.entries(r.classes || {}).map(([cls, p]) => [cls, remapRowPeriods(p || [], pageCols)])
                                    )
                                }));
                                const mappedDayData: Record<string, Record<string, string[]>> = {};
                                Object.entries(activeDayData || {}).forEach(([cls, dayMap]) => {
                                    mappedDayData[cls] = {};
                                    Object.entries(dayMap || {}).forEach(([day, p]) => {
                                        mappedDayData[cls][day] = remapRowPeriods(p || [], pageCols);
                                    });
                                });

                                return (
                                    <div
                                        key={`print-page-${pageIdx}`}
                                        className={cn(
                                            "routine-print-page flex flex-col w-full",
                                            pageIdx < colPages.length - 1 ? "break-after-page" : ""
                                        )}
                                        style={{ zoom: printZoom } as any}
                                    >
                                        <header className="flex items-center gap-3 border-b-2 border-emerald-800 pb-1.5 mb-2">
                                            {schoolInfo.logoUrl && <Image src={schoolInfo.logoUrl} alt="Logo" width={40} height={40} className="object-contain" />}
                                            <div className="text-center flex-grow">
                                                <h1 className="text-lg font-black leading-tight">{schoolInfo.name}</h1>
                                                <p className="text-[10px] font-bold leading-tight">{schoolInfo.address}</p>
                                                <h2 className="text-sm font-black mt-0.5 underline">
                                                    {routineScope === 'standalone' && selectedClassFilter !== 'all'
                                                        ? (standaloneRoutine?.title || `${classNamesMap[selectedClassFilter] || selectedClassFilter} শ্রেণির স্বতন্ত্র রুটিন - ${toBengaliNumber(selectedYear)}`)
                                                        : selectedClassFilter === 'all' 
                                                            ? `সমন্বিত ক্লাস রুটিন - ${toBengaliNumber(selectedYear)}` 
                                                            : `${classNamesMap[selectedClassFilter] || selectedClassFilter} শ্রেণির ক্লাস রুটিন - ${toBengaliNumber(selectedYear)}`
                                                    }
                                                    {routineFormat === 'date' && selectedDateMonth !== 'all' ? ` (${routineMonthOptions.find(m => m.value === selectedDateMonth)?.label || ''})` : ''}
                                                    {colPages.length > 1 ? ` (অংশ ${toBengaliNumber(pageIdx + 1)})` : ''}
                                                </h2>
                                            </div>
                                        </header>
                                        <div className="w-full">
                                            {routineFormat === 'date' ? (
                                                <DateRoutineTable
                                                    rows={mappedDateRows}
                                                    selectedClass={selectedClassFilter}
                                                    isEditMode={false}
                                                    columns={pageCols}
                                                    teacherColorMap={teacherColorMap}
                                                    isMounted={isMounted}
                                                    allocationsList={scopedAllocationsList}
                                                    mainRoutineData={mappedDayData}
                                                    onDateChange={() => {}}
                                                    onCellChange={() => {}}
                                                    subjectLimitsMap={subjectLimitsMap}
                                                    allowDefaultTeacherFallback={allowDefaultTeacherFallback}
                                                />
                                            ) : (
                                                <CombinedRoutineTable 
                                                    routineData={mappedDayData} 
                                                    conflicts={{ teacherClashes: new Set(), consecutiveClassClashes: new Set(), breakClashes: new Set(), subjectRepetitionClashes: new Set(), teacherSubjectMismatchClashes: new Set() }} 
                                                    isEditMode={false} 
                                                    onCellChange={() => {}} 
                                                    teacherColorMap={teacherColorMap} 
                                                    isMounted={isMounted}
                                                    columns={pageCols}
                                                    selectedClass={selectedClassFilter}
                                                    allocationsList={scopedAllocationsList}
                                                    routineDays={activeRoutineDays}
                                                    subjectLimitsMap={subjectLimitsMap}
                                                    allowDefaultTeacherFallback={allowDefaultTeacherFallback}
                                                />
                                            )}
                                        </div>
                                        {pageIdx === colPages.length - 1 && subjectSummaryList.length > 0 && (
                                            <div className="mt-2.5 bg-white">
                                                <div className="text-[10px] font-black text-black mb-1">
                                                    বিষয়ভিত্তিক ক্লাস সংখ্যা (মোট: {toBengaliNumber(totalSubjectClasses)}টি ক্লাস):
                                                </div>
                                                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                                                    {subjectSummaryList.map((item) => (
                                                        <div
                                                            key={item.subject}
                                                            className="flex items-center justify-between border border-black px-2 py-0.5 text-[9.5px] bg-white text-black"
                                                        >
                                                            <span className="font-bold truncate pr-1">{item.subject}</span>
                                                            <span className="font-black shrink-0">{toBengaliNumber(item.count)}টি</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        <footer className="mt-3 flex justify-between border-t border-black pt-1.5">
                                            <div className="w-40 border-t border-black text-center font-bold text-[10px] pt-0.5">রুটিন কমিটির স্বাক্ষর</div>
                                            <div className="w-40 border-t border-black text-center font-bold text-[10px] pt-0.5">প্রধান শিক্ষকের স্বাক্ষর</div>
                                        </footer>
                                    </div>
                                );
                            })}
                        </div>
                        <style jsx global>{`
                            @media print {
                                @page {
                                    size: landscape;
                                    margin: 5mm;
                                }
                                html, body {
                                    background: white !important;
                                    margin: 0 !important;
                                    padding: 0 !important;
                                    height: auto !important;
                                    -webkit-print-color-adjust: exact;
                                    print-color-adjust: exact;
                                }
                                [role="status"],
                                [data-sonner-toaster],
                                .toaster {
                                    display: none !important;
                                }
                                .routine-print-container {
                                    width: 100% !important;
                                    background: #ffffff !important;
                                    color: #000000 !important;
                                }
                                .routine-print-container *,
                                .routine-print-container table,
                                .routine-print-container thead,
                                .routine-print-container tbody,
                                .routine-print-container tr,
                                .routine-print-container th,
                                .routine-print-container td,
                                .routine-print-container div,
                                .routine-print-container span {
                                    background-color: #ffffff !important;
                                    background-image: none !important;
                                    color: #000000 !important;
                                    box-shadow: none !important;
                                    outline: none !important;
                                    --tw-ring-shadow: 0 0 #0000 !important;
                                }
                                .routine-print-container table,
                                .routine-print-container th,
                                .routine-print-container td,
                                .routine-print-container tr,
                                .routine-print-container header {
                                    border-color: #000000 !important;
                                }
                                .routine-print-page {
                                    width: 100% !important;
                                }
                                .break-after-page {
                                    page-break-after: always !important;
                                    break-after: page !important;
                                }
                                .routine-print-container table {
                                    width: 100% !important;
                                    min-width: 100% !important;
                                    max-width: 100% !important;
                                    table-layout: fixed !important;
                                    border-collapse: collapse !important;
                                }
                                .routine-print-container tr {
                                    height: auto !important;
                                    page-break-inside: avoid !important;
                                    break-inside: avoid !important;
                                }
                                .routine-print-container th,
                                .routine-print-container td {
                                    border: 1px solid #15803d !important;
                                    padding: 2px 3px !important;
                                    line-height: 1.15 !important;
                                    font-size: 7.5px !important;
                                    height: auto !important;
                                    white-space: normal !important;
                                    word-break: break-word !important;
                                    overflow-wrap: anywhere !important;
                                    min-width: 0 !important;
                                }
                                .routine-print-container th:first-child,
                                .routine-print-container td:first-child {
                                    width: 78px !important;
                                }
                                .routine-print-container th:nth-child(2),
                                .routine-print-container td:nth-child(2) {
                                    width: 42px !important;
                                }
                                .routine-print-container td div,
                                .routine-print-container th div {
                                    white-space: normal !important;
                                    word-break: break-word !important;
                                    overflow-wrap: anywhere !important;
                                }
                            }
                        `}</style>
                    </>
                );
            })()}
        </div>
        </TooltipProvider>
    );
}

function ExamRoutineTab() {
    return (
        <Card className="border-2 border-dashed rounded-3xl p-20 flex flex-col items-center justify-center text-center opacity-60">
            <LayoutGrid className="h-16 w-16 text-muted-foreground mb-4" />
            <h3 className="text-xl font-black text-slate-800">পরীক্ষার রুটিন মডিউল</h3>
            <p className="font-bold text-muted-foreground">এই ফিচারটি নির্মাণাধীন আছে। শীঘ্রই এটি ব্যবহারের জন্য উন্মুক্ত হবে।</p>
        </Card>
    );
}

function CopyRoutineTab({ onCopy, targetYear, setTargetYear, availableYears, selectedYear, isProcessing }: any) {
    return (
        <Card className="border-2 border-amber-100 bg-amber-50/20 rounded-3xl overflow-hidden shadow-lg animate-in zoom-in-95 duration-500">
            <CardHeader className="bg-amber-100/50 pb-6">
                <CardTitle className="text-xl font-black text-amber-900 flex items-center gap-2">
                    <Copy className="h-6 w-6" /> রুটিন কপি করুন
                </CardTitle>
                <CardDescription className="text-amber-800 font-bold">এক বছরের রুটিন অন্য বছরের জন্য হুবহু কপি করার সুবিধা</CardDescription>
            </CardHeader>
            <CardContent className="p-8 space-y-6">
                <div className="bg-white p-6 rounded-2xl border-2 border-amber-200 shadow-sm space-y-4">
                    <div className="space-y-2">
                        <Label className="font-black text-primary">কোন বছর থেকে কপি করবেন?</Label>
                        <div className="p-3 bg-muted/30 rounded-lg border font-black text-lg text-center">{toBengaliNumber(selectedYear)}</div>
                    </div>
                    <div className="space-y-2">
                        <Label className="font-black text-primary">কোন বছরে কপি করবেন?</Label>
                        <Select value={targetYear} onValueChange={setTargetYear}>
                            <SelectTrigger className="h-12 text-lg font-black bg-white border-2 border-amber-200"><SelectValue placeholder="বছর নির্বাচন করুন" /></SelectTrigger>
                            <SelectContent>
                                {availableYears.map((y: string) => (
                                    <SelectItem key={y} value={y} disabled={y === selectedYear}>{toBengaliNumber(y)}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>
                
                <div className="p-4 bg-white/80 rounded-xl border border-dashed border-amber-300 flex items-start gap-3">
                    <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
                    <p className="text-xs font-bold text-amber-900 leading-relaxed">
                        সতর্কতা: কপি করার ফলে টার্গেট বছরের বর্তমান রুটিন (যদি থাকে) তা সম্পূর্ণভাবে মুছে যাবে এবং নতুন ডাটা দিয়ে প্রতিস্থাপিত হবে।
                    </p>
                </div>

                <Button onClick={onCopy} disabled={!targetYear || isProcessing} className="w-full h-14 text-lg font-black shadow-xl bg-amber-600 hover:bg-amber-700">
                    {isProcessing ? <Loader2 className="animate-spin mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
                    কপি নিশ্চিত করুন
                </Button>
            </CardContent>
        </Card>
    );
}

function BlankRoutineTab({
    onReset,
    selectedYear,
    isProcessing,
    defaultRoutineType = 'main_day',
    defaultStandaloneClass = 'all'
}: {
    onReset: (target: RoutineTypeKey | 'all', standaloneClass: string, clearLimits: boolean) => void;
    selectedYear: string;
    isProcessing: boolean;
    defaultRoutineType?: RoutineTypeKey;
    defaultStandaloneClass?: string;
}) {
    const [targetType, setTargetType] = useState<RoutineTypeKey | 'all'>(defaultRoutineType);
    const [standaloneClass, setStandaloneClass] = useState<string>(defaultStandaloneClass || 'all');
    const [clearLimits, setClearLimits] = useState<boolean>(false);

    const targetLabel = targetType === 'all' ? 'সকল ধরনের রুটিন' : ROUTINE_TYPE_LABELS[targetType];
    const showStandaloneClassSelector = targetType === 'standalone_day' || targetType === 'standalone_date' || targetType === 'all';

    return (
        <Card className="border-2 border-rose-100 bg-rose-50/20 rounded-3xl overflow-hidden shadow-lg animate-in zoom-in-95 duration-500">
            <CardHeader className="bg-rose-100/50 pb-6">
                <CardTitle className="text-xl font-black text-rose-900 flex items-center gap-2">
                    <FilePlus className="h-6 w-6" /> ফাঁকা রুটিন (Reset)
                </CardTitle>
                <CardDescription className="text-rose-800 font-bold">
                    কোন ধরনের রুটিন সম্পূর্ণ খালি ও পরিষ্কার করতে চান তা নির্বাচন করুন
                </CardDescription>
            </CardHeader>
            <CardContent className="p-6 pb-8 space-y-5">
                <div className="bg-white p-5 rounded-2xl border-2 border-rose-200 shadow-sm space-y-4">
                    <div className="flex flex-col items-center gap-2 text-center pb-2">
                        <div className="p-3.5 bg-rose-100 rounded-full">
                            <AlertTriangle className="h-9 w-9 text-rose-600 animate-pulse" />
                        </div>
                        <h4 className="text-lg font-black text-rose-950">{toBengaliNumber(selectedYear)} সালের কোন রুটিনটি খালি করতে চান?</h4>
                        <p className="text-xs font-bold text-muted-foreground max-w-md">
                            রুটিন মুছে ফেলার পর স্বয়ংক্রিয়ভাবে কোনো পূর্বনির্ধারিত বা ডিফল্ট রুটিন আর ফিরে আসবে না।
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t">
                        <div className="space-y-1.5">
                            <Label className="text-xs font-black text-rose-900">রুটিনের ধরন নির্বাচন করুন</Label>
                            <Select value={targetType} onValueChange={(v) => setTargetType(v as RoutineTypeKey | 'all')}>
                                <SelectTrigger className="h-11 font-bold bg-rose-50/40 border-rose-200">
                                    <SelectValue placeholder="রুটিনের ধরন বাছাই করুন" />
                                </SelectTrigger>
                                <SelectContent className="font-kalpurush">
                                    <SelectItem value="main_day" className="font-bold">মেইন রুটিন — বার হিসেবে</SelectItem>
                                    <SelectItem value="main_date" className="font-bold">মেইন রুটিন — তারিখ হিসেবে</SelectItem>
                                    <SelectItem value="standalone_day" className="font-bold">স্বতন্ত্র শ্রেণি রুটিন — বার হিসেবে</SelectItem>
                                    <SelectItem value="standalone_date" className="font-bold">স্বতন্ত্র শ্রেণি রুটিন — তারিখ হিসেবে</SelectItem>
                                    <SelectItem value="all" className="font-black text-rose-700">সকল ধরনের রুটিন (একসাথে সব)</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {showStandaloneClassSelector && (
                            <div className="space-y-1.5">
                                <Label className="text-xs font-black text-rose-900">স্বতন্ত্র রুটিনের শ্রেণি</Label>
                                <Select value={standaloneClass} onValueChange={setStandaloneClass}>
                                    <SelectTrigger className="h-11 font-bold bg-rose-50/40 border-rose-200">
                                        <SelectValue placeholder="শ্রেণি নির্বাচন করুন" />
                                    </SelectTrigger>
                                    <SelectContent className="font-kalpurush">
                                        <SelectItem value="all" className="font-black">সকল শ্রেণি (৬ষ্ঠ - ১০ম)</SelectItem>
                                        <SelectItem value="6" className="font-bold">৬ষ্ঠ শ্রেণি</SelectItem>
                                        <SelectItem value="7" className="font-bold">৭ম শ্রেণি</SelectItem>
                                        <SelectItem value="8" className="font-bold">৮ম শ্রেণি</SelectItem>
                                        <SelectItem value="9" className="font-bold">৯ম শ্রেণি</SelectItem>
                                        <SelectItem value="10" className="font-bold">১০ম শ্রেণি</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        )}
                    </div>

                    <label className="flex items-center gap-2.5 p-3 rounded-xl border border-rose-200 bg-rose-50/40 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={clearLimits}
                            onChange={(e) => setClearLimits(e.target.checked)}
                            className="h-4 w-4 accent-rose-600 rounded cursor-pointer"
                        />
                        <span className="text-xs sm:text-sm font-black text-rose-900">
                            নির্বাচিত রুটিনের সেভ করা সাপ্তাহিক বিষয় সীমাও (Subject Limits) মুছে ফেলুন
                        </span>
                    </label>
                </div>

                <AlertDialog>
                    <AlertDialogTrigger asChild>
                        <Button disabled={isProcessing} variant="destructive" className="w-full h-14 text-lg font-black shadow-xl">
                            {isProcessing ? <Loader2 className="animate-spin mr-2 h-4 w-4" /> : <Trash2 className="mr-2" />}
                            {targetLabel} খালি করুন
                        </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent className="font-kalpurush">
                        <AlertDialogHeader>
                            <AlertDialogTitle className="text-2xl font-black text-rose-700">আপনি কি নিশ্চিত?</AlertDialogTitle>
                            <AlertDialogDescription className="text-base font-bold">
                                এটি {toBengaliNumber(selectedYear)} সালের <strong>{targetLabel}</strong>
                                {showStandaloneClassSelector && standaloneClass !== 'all' ? ` (${classNamesMap[standaloneClass] || standaloneClass} শ্রেণি)` : ''} সম্পূর্ণ মুছে খালি করে দিবে
                                {clearLimits ? ' এবং এর সাপ্তাহিক বিষয় সীমাগুলোও রিসেট করবে' : ''}। আপনি কি এগিয়ে যেতে চান?
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter className="gap-2">
                            <AlertDialogCancel className="font-bold">বাতিল</AlertDialogCancel>
                            <AlertDialogAction onClick={() => onReset(targetType, standaloneClass, clearLimits)} className="bg-rose-600 hover:bg-rose-700 font-black">হ্যাঁ, মুছুন</AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            </CardContent>
        </Card>
    );
}

function BulkRoutineUploadTab({ onRoutineParsed }: { onRoutineParsed: (data: Record<string, Record<string, string[]>>) => void }) {
    return (
        <Card className="border-2 border-dashed border-rose-200 bg-rose-50/20 p-12 text-center rounded-3xl">
            <FileUp className="h-16 w-16 text-rose-500 mx-auto mb-4" />
            <h3 className="text-xl font-black mb-2">Excel রুটিন আপলোড</h3>
            <p className="text-sm font-bold text-muted-foreground mb-6">নির্ধারিত ফরম্যাটের এক্সেল ফাইল আপলোড করে এক ক্লিকে রুটিন আপডেট করুন।</p>
            <div className="flex justify-center gap-4">
                <Button variant="outline" className="font-bold"><Download className="mr-2 h-4 w-4" /> ফরম্যাট ডাউনলোড</Button>
                <Button className="font-black"><FileUp className="mr-2 h-4 w-4" /> ফাইল সিলেক্ট করুন</Button>
            </div>
        </Card>
    );
}
