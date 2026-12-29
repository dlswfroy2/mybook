'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { BankQuestion } from '@/lib/question-bank-storage';
import { getExtraDuplicateIds, QuestionAuditResult, QuestionIssueKind } from '@/lib/question-bank-audit';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertTriangle,
  CheckCircle2,
  Pencil,
  Trash2,
  Save,
  X,
  ArrowRightLeft,
  ShieldAlert,
} from 'lucide-react';
import { toBengaliNumber, cn } from '@/lib/utils';

interface QuestionAuditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  auditResult: QuestionAuditResult;
  scopeLabel: string;
  availableChapters: string[];
  canManage: boolean;
  onDeleteQuestion: (id: string) => void;
  onDeleteExtraDuplicates: (idsToDelete: string[]) => void;
  onDeleteQuestionsBatch: (idsToDelete: string[], label: string) => void;
  onFixAllSuggestedChapters: (updates: Array<{ id: string; chapter: string }>) => void;
  onUpdateQuestion: (
    id: string,
    patch: Partial<Pick<BankQuestion, 'content' | 'options' | 'chapter'>>
  ) => void;
}

const TYPE_LABELS: Record<BankQuestion['type'], string> = {
  mcq: 'বহুনির্বাচনী',
  creative: 'সৃজনশীল',
  short: 'সংক্ষিপ্ত',
};

type FilterTab =
  | 'all'
  | 'duplicate'
  | 'missing-stimulus'
  | 'missing-diagram'
  | 'missing-options'
  | 'multiple-short'
  | 'text-error'
  | 'wrong-chapter';

export function QuestionAuditDialog({
  open,
  onOpenChange,
  auditResult,
  scopeLabel,
  availableChapters,
  canManage,
  onDeleteQuestion,
  onDeleteExtraDuplicates,
  onDeleteQuestionsBatch,
  onFixAllSuggestedChapters,
  onUpdateQuestion,
}: QuestionAuditDialogProps) {
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [visibleLimit, setVisibleLimit] = useState(50);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editOptionsText, setEditOptionsText] = useState('');
  const [editChapter, setEditChapter] = useState('');

  useEffect(() => {
    setVisibleLimit(50);
  }, [filterTab, open]);

  const { summary, flaggedQuestions, duplicateGroups, issuesByQuestionId } = auditResult;

  const suggestedChapterUpdates = useMemo(() => {
    const list: Array<{ id: string; chapter: string }> = [];
    flaggedQuestions.forEach((item) => {
      const wc = item.issues.find((i) => i.kind === 'wrong-chapter' && i.suggestedChapter);
      if (wc?.suggestedChapter) {
        list.push({ id: item.question.id, chapter: wc.suggestedChapter });
      }
    });
    return list;
  }, [flaggedQuestions]);

  const extraDuplicateIds = useMemo(() => {
    return getExtraDuplicateIds(duplicateGroups, issuesByQuestionId);
  }, [duplicateGroups, issuesByQuestionId]);

  const visibleItems = useMemo(() => {
    if (filterTab === 'all') return flaggedQuestions;
    if (filterTab === 'missing-stimulus') {
      return flaggedQuestions.filter((item) =>
        item.issues.some((i) => i.kind === 'missing-stimulus' || i.kind === 'missing-subquestions')
      );
    }
    return flaggedQuestions.filter((item) =>
      item.issues.some((i) => i.kind === (filterTab as QuestionIssueKind))
    );
  }, [flaggedQuestions, filterTab]);

  const renderedItems = useMemo(
    () => visibleItems.slice(0, visibleLimit),
    [visibleItems, visibleLimit]
  );

  const startEdit = (q: BankQuestion) => {
    setEditingId(q.id);
    setEditContent(q.content || '');
    setEditOptionsText(Array.isArray(q.options) ? q.options.join('\n') : '');
    setEditChapter(q.chapter || '');
  };

  const handleSaveEdit = (q: BankQuestion) => {
    const patch: Partial<Pick<BankQuestion, 'content' | 'options' | 'chapter'>> = {
      content: editContent.trim(),
      chapter: editChapter.trim() || q.chapter,
    };
    if (q.type === 'mcq' && editOptionsText.trim()) {
      patch.options = editOptionsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
    }
    onUpdateQuestion(q.id, patch);
    setEditingId(null);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="font-kalpurush z-[150] sm:max-w-4xl w-[96vw] max-h-[88vh] flex flex-col p-0 overflow-hidden border-2 border-red-600 rounded-2xl shadow-2xl bg-white">
        <DialogHeader className="p-4 sm:p-5 bg-gradient-to-r from-red-600 to-rose-600 text-white shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
            <div>
              <DialogTitle className="text-lg sm:text-xl font-black flex items-center gap-2">
                <ShieldAlert className="h-5 w-5" />
                <span>ডুপ্লিকেট ও প্রশ্নের ভুল যাচাই রিপোর্ট</span>
              </DialogTitle>
              <DialogDescription className="text-rose-100 text-xs font-bold mt-0.5">
                {scopeLabel} — মোট {toBengaliNumber(auditResult.totalScanned)}টি প্রশ্ন যাচাই করা হয়েছে
              </DialogDescription>
            </div>
            {canManage && (
              <div className="flex flex-wrap items-center gap-1.5">
                {suggestedChapterUpdates.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => onFixAllSuggestedChapters(suggestedChapterUpdates)}
                    className="bg-amber-400 text-amber-950 hover:bg-amber-300 font-black text-xs h-9 px-3 rounded-xl shadow-md gap-1.5"
                  >
                    <ArrowRightLeft className="h-4 w-4" />
                    সঠিক অধ্যায়ে পাঠান ({toBengaliNumber(suggestedChapterUpdates.length)}টি)
                  </Button>
                )}
                {extraDuplicateIds.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => onDeleteExtraDuplicates(extraDuplicateIds)}
                    className="bg-white text-red-700 hover:bg-rose-50 font-black text-xs h-9 px-3 rounded-xl shadow-md gap-1.5"
                  >
                    <Trash2 className="h-4 w-4" />
                    অতিরিক্ত {toBengaliNumber(extraDuplicateIds.length)}টি ডুপ্লিকেট মুছুন
                  </Button>
                )}
                {visibleItems.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => onDeleteQuestionsBatch(visibleItems.map((i) => i.question.id), filterTab === 'all' ? 'ফ্ল্যাগ করা' : 'এই ক্যাটাগরির')}
                    className="bg-rose-900 text-white hover:bg-rose-950 font-black text-xs h-9 px-3 rounded-xl shadow-md gap-1.5"
                  >
                    <Trash2 className="h-4 w-4" />
                    এই তালিকার সব মুছুন ({toBengaliNumber(visibleItems.length)}টি)
                  </Button>
                )}
              </div>
            )}
          </div>
        </DialogHeader>

        {/* Red Summary Strip */}
        <div className="p-3 sm:p-4 bg-rose-50/70 border-b border-red-200 space-y-2.5 shrink-0">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setFilterTab('all')}
              className={cn(
                'px-2.5 py-1 rounded-lg border text-xs font-black transition cursor-pointer',
                filterTab === 'all'
                  ? 'bg-red-600 text-white border-red-700 shadow-xs'
                  : 'bg-white text-red-700 border-red-300 hover:bg-red-50'
              )}
            >
              সব সমস্যা ({toBengaliNumber(summary.totalFlagged)})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('duplicate')}
              className={cn(
                'px-2.5 py-1 rounded-lg border text-xs font-black transition cursor-pointer',
                filterTab === 'duplicate'
                  ? 'bg-red-600 text-white border-red-700 shadow-xs'
                  : 'bg-white text-red-700 border-red-300 hover:bg-red-50'
              )}
            >
              ডুপ্লিকেট: {toBengaliNumber(summary.duplicateQuestionsCount)}টি (অতিরিক্ত {toBengaliNumber(summary.duplicateExtraCount)})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('missing-stimulus')}
              className={cn(
                'px-2.5 py-1 rounded-lg border text-xs font-black transition cursor-pointer',
                filterTab === 'missing-stimulus'
                  ? 'bg-red-600 text-white border-red-700 shadow-xs'
                  : 'bg-white text-red-700 border-red-300 hover:bg-red-50'
              )}
            >
              উদ্দীপক/অংশ নেই ({toBengaliNumber(summary.missingStimulusCount + summary.missingSubquestionsCount)})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('missing-diagram')}
              className={cn(
                'px-2.5 py-1 rounded-lg border text-xs font-black transition cursor-pointer',
                filterTab === 'missing-diagram'
                  ? 'bg-red-600 text-white border-red-700 shadow-xs'
                  : 'bg-white text-red-700 border-red-300 hover:bg-red-50'
              )}
            >
              সঠিক চিত্র নেই ({toBengaliNumber(summary.missingDiagramCount)})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('missing-options')}
              className={cn(
                'px-2.5 py-1 rounded-lg border text-xs font-black transition cursor-pointer',
                filterTab === 'missing-options'
                  ? 'bg-red-600 text-white border-red-700 shadow-xs'
                  : 'bg-white text-red-700 border-red-300 hover:bg-red-50'
              )}
            >
              অপশন নেই ({toBengaliNumber(summary.missingOptionsCount)})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('multiple-short')}
              className={cn(
                'px-2.5 py-1 rounded-lg border text-xs font-black transition cursor-pointer',
                filterTab === 'multiple-short'
                  ? 'bg-red-600 text-white border-red-700 shadow-xs'
                  : 'bg-white text-red-700 border-red-300 hover:bg-red-50'
              )}
            >
              একাধিক সংক্ষিপ্ত ({toBengaliNumber(summary.multipleShortCount)})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('text-error')}
              className={cn(
                'px-2.5 py-1 rounded-lg border text-xs font-black transition cursor-pointer',
                filterTab === 'text-error'
                  ? 'bg-red-600 text-white border-red-700 shadow-xs'
                  : 'bg-white text-red-700 border-red-300 hover:bg-red-50'
              )}
            >
              লেখার ভুল ({toBengaliNumber(summary.textErrorCount)})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('wrong-chapter')}
              className={cn(
                'px-2.5 py-1 rounded-lg border text-xs font-black transition cursor-pointer',
                filterTab === 'wrong-chapter'
                  ? 'bg-red-600 text-white border-red-700 shadow-xs'
                  : 'bg-white text-red-700 border-red-300 hover:bg-red-50'
              )}
            >
              অন্য অধ্যায়ের প্রশ্ন ({toBengaliNumber(summary.wrongChapterCount)})
            </button>
          </div>
        </div>

        {/* Flagged Questions List */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3 bg-white">
          {visibleItems.length === 0 ? (
            <div className="text-center py-14 text-emerald-700 font-bold space-y-2">
              <CheckCircle2 className="h-12 w-12 mx-auto text-emerald-500" />
              <p className="text-base font-black">
                {summary.totalFlagged === 0
                  ? 'দারুণ! নির্বাচিত প্রশ্নগুলোতে কোনো ডুপ্লিকেট বা ভুল পাওয়া যায়নি।'
                  : 'এই ক্যাটাগরিতে কোনো ত্রুটি পাওয়া যায়নি।'}
              </p>
            </div>
          ) : (
            <>
              {renderedItems.map(({ question: q, displaySerial, issues }) => {
              const wrongChapIssue = issues.find((i) => i.kind === 'wrong-chapter' && i.suggestedChapter);
              const isEditing = editingId === q.id;

              return (
                <div
                  key={q.id}
                  className="p-3 sm:p-4 rounded-xl border-2 border-red-300 bg-rose-50/40 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge className="bg-red-600 text-white font-black text-xs px-2 py-0.5">
                        ক্রমিক {toBengaliNumber(displaySerial)} (ব্যাংক #{toBengaliNumber(q.serialNo)})
                      </Badge>
                      <Badge variant="outline" className="border-red-300 text-red-800 bg-white font-black text-xs">
                        {TYPE_LABELS[q.type]}
                      </Badge>
                      <span className="text-xs font-bold text-slate-700">
                        অধ্যায়: {q.chapter || 'নির্ধারিত নয়'}
                      </span>
                    </div>

                    {canManage && !isEditing && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {wrongChapIssue?.suggestedChapter && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              onUpdateQuestion(q.id, { chapter: wrongChapIssue.suggestedChapter! })
                            }
                            className="h-7 px-2 text-[11px] font-black border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100 gap-1"
                          >
                            <ArrowRightLeft className="h-3 w-3" />
                            সঠিক অধ্যায়ে সরান
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => startEdit(q)}
                          className="h-7 px-2 text-[11px] font-black border-slate-300 bg-white hover:bg-slate-100 gap-1"
                        >
                          <Pencil className="h-3 w-3" />
                          এডিট
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          onClick={() => onDeleteQuestion(q.id)}
                          className="h-7 px-2 text-[11px] font-black gap-1"
                        >
                          <Trash2 className="h-3 w-3" />
                          মুছুন
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Red Issue Badges & Details */}
                  <div className="space-y-1">
                    {issues.map((issue, iIdx) => (
                      <div
                        key={iIdx}
                        className="flex items-start gap-1.5 text-xs font-black text-red-700"
                      >
                        <AlertTriangle className="h-3.5 w-3.5 text-red-600 shrink-0 mt-0.5" />
                        <span>
                          [{issue.label}] {issue.detail}
                        </span>
                      </div>
                    ))}
                  </div>

                  {isEditing ? (
                    <div className="p-3 bg-white rounded-lg border border-red-200 space-y-3">
                      <div className="space-y-1">
                        <Label className="text-xs font-black text-slate-700">অধ্যায়</Label>
                        {availableChapters.length > 0 ? (
                          <Select value={editChapter} onValueChange={setEditChapter}>
                            <SelectTrigger className="h-9 text-xs font-bold">
                              <SelectValue placeholder="অধ্যায় নির্বাচন করুন" />
                            </SelectTrigger>
                            <SelectContent className="font-kalpurush z-[160] max-h-60">
                              {availableChapters.map((ch) => (
                                <SelectItem key={ch} value={ch} className="text-xs font-bold">
                                  {ch}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input
                            value={editChapter}
                            onChange={(e) => setEditChapter(e.target.value)}
                            className="h-9 text-xs font-bold"
                          />
                        )}
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-black text-slate-700">প্রশ্নের লেখা</Label>
                        <Textarea
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                          rows={4}
                          className="text-xs font-bold"
                        />
                      </div>
                      {q.type === 'mcq' && (
                        <div className="space-y-1">
                          <Label className="text-xs font-black text-slate-700">
                            অপশনসমূহ (প্রতি লাইনে একটি)
                          </Label>
                          <Textarea
                            value={editOptionsText}
                            onChange={(e) => setEditOptionsText(e.target.value)}
                            rows={4}
                            placeholder="(ক) ...\n(খ) ...\n(গ) ...\n(ঘ) ..."
                            className="text-xs font-bold"
                          />
                        </div>
                      )}
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setEditingId(null)}
                          className="h-8 text-xs font-bold gap-1"
                        >
                          <X className="h-3.5 w-3.5" />
                          বাতিল
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleSaveEdit(q)}
                          className="h-8 text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                        >
                          <Save className="h-3.5 w-3.5" />
                          সেভ করুন
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-2.5 bg-white rounded-lg border border-rose-200 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                      {q.content}
                      {q.type === 'mcq' && Array.isArray(q.options) && q.options.length > 0 && (
                        <div className="mt-1.5 pt-1.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-slate-700">
                          {q.options.map((opt, idx) => (
                            <div key={idx}>{opt}</div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
              })}
              {visibleItems.length > renderedItems.length && (
                <div className="flex items-center justify-center gap-3 pt-2 pb-1">
                  <span className="text-xs font-bold text-slate-500">
                    দেখানো হচ্ছে {toBengaliNumber(renderedItems.length)} / {toBengaliNumber(visibleItems.length)}টি
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setVisibleLimit((prev) => prev + 50)}
                    className="h-8 px-3 text-xs font-black border-red-300 text-red-700 hover:bg-red-50"
                  >
                    আরও ৫০টি দেখুন
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}