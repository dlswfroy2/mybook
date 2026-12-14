'use client';

export const GRANULAR_PERMISSIONS_VERSION = 'system:granular-permissions-v2';

export interface PermissionOption {
  key: string;
  label: string;
  viewId?: string;
  viewLabel?: string;
  manageId?: string;
  manageLabel?: string;
}

export interface PermissionSection {
  key: string;
  title: string;
  description?: string;
  sectionPermissionId: string;
  sectionPermissionLabel: string;
  options: PermissionOption[];
}

export const permissionSections: PermissionSection[] = [
  {
    key: 'home',
    title: 'হোম ও ড্যাশবোর্ড',
    description: 'হোম পেজের প্রতিটি বাটন, কুইক অ্যাকশন, কার্ড ও কার্যক্রম নিয়ন্ত্রণ',
    sectionPermissionId: 'view:dashboard',
    sectionPermissionLabel: 'হোম / ড্যাশবোর্ড সেকশন দেখবে',
    options: [
      {
        key: 'home-notices',
        label: 'চলমান নোটিশ টিকার',
        viewId: 'view:home-notices',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'home-quick-admission',
        label: 'কুইক ভর্তি',
        viewId: 'view:home-quick-admission',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:home-quick-admission',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'home-quick-payment',
        label: 'কুইক পেমেন্ট',
        viewId: 'view:home-quick-payment',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:home-quick-payment',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'home-quick-attendance',
        label: 'কুইক হাজিরা',
        viewId: 'view:home-quick-attendance',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:home-quick-attendance',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'home-quick-upload',
        label: 'কুইক আপলোড (PDF/Word)',
        viewId: 'view:home-quick-upload',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:home-quick-upload',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'home-ai-portal',
        label: 'এআই অ্যাসিস্ট্যান্ট পোর্টাল',
        viewId: 'view:home-ai-portal',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:home-ai-portal',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'home-stats-cards',
        label: 'গ্যালারি ও পরিসংখ্যান কার্ড (শিক্ষার্থী/উপস্থিতি/শিক্ষক)',
        viewId: 'view:home-stats-cards',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'home-analytics-charts',
        label: 'ড্যাশবোর্ড অ্যানালিটিক্স চার্ট',
        viewId: 'view:home-analytics-charts',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'home-recent-activity',
        label: 'সর্বশেষ কার্যক্রম',
        viewId: 'view:home-recent-activity',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'home-module-links',
        label: 'মডিউল দ্রুত লিংক গ্রিড',
        viewId: 'view:home-module-links',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'home-board-books',
        label: 'বোর্ড বই (শ্রেণি নির্বাচন)',
        viewId: 'view:home-board-books',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'home-live-content',
        label: 'লাইভ কন্টেন্ট ড্যাশবোর্ড (অধ্যায়ভিত্তিক সারণী)',
        viewId: 'view:home-live-content',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'home-command-palette',
        label: 'দ্রুত সার্চ ও নেভিগেশন (Ctrl+K / মেনু সার্চ)',
        viewId: 'view:command-palette',
        viewLabel: 'ব্যবহার করবে',
      },
    ],
  },
  {
    key: 'results',
    title: 'ফলাফল ও প্রমোশন',
    description: 'নম্বর ইনপুট, ফলাফল শিট, মেধা তালিকা, প্রমোশন ও রেকর্ড শাখা',
    sectionPermissionId: 'view:results-module',
    sectionPermissionLabel: 'ফলাফল সেকশন দেখবে',
    options: [
      {
        key: 'res-marks-input',
        label: 'নম্বর ইনপুট (নির্ধারিত বিষয়)',
        viewId: 'view:result-marks-entry',
        viewLabel: 'শুধু দেখবে',
        manageId: 'input:results',
        manageLabel: 'ইনপুট ও ম্যানেজ করবে',
      },
      {
        key: 'res-manage-all',
        label: 'ফলাফল ও নম্বর নিয়ন্ত্রণ (সকল বিষয় ও ডিলিট)',
        manageId: 'manage:results',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'res-subject-report',
        label: 'বিষয় ভিত্তিক রিপোর্ট',
        viewId: 'view:result-subject-report',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:result-subject-report',
        manageLabel: 'ম্যানেজ/প্রিন্ট করবে',
      },
      {
        key: 'res-marksheet',
        label: 'শিক্ষার্থী মার্কশিট / একাডেমিক ট্রান্সক্রিপ্ট',
        viewId: 'view:marksheet',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'res-sheet',
        label: 'ফলাফল শিট (Tabulation Sheet)',
        viewId: 'view:result-sheet',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:result-sheet',
        manageLabel: 'ম্যানেজ/প্রিন্ট করবে',
      },
      {
        key: 'res-search',
        label: 'ফলাফল অনুসন্ধান',
        viewId: 'view:result-search',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'res-full-marks',
        label: 'বিষয় ও পূর্ণমান ব্যবস্থাপনা',
        viewId: 'view:full-marks',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:full-marks',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'res-merit',
        label: 'মেধা তালিকা',
        viewId: 'view:merit-list',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:merit-list',
        manageLabel: 'ম্যানেজ/প্রিন্ট করবে',
      },
      {
        key: 'res-promotion',
        label: 'প্রমোশন',
        viewId: 'view:promotion',
        viewLabel: 'শুধু দেখবে',
        manageId: 'promote:students',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'res-excel-upload',
        label: 'এক্সেল দিয়ে ফলাফল আপলোড',
        viewId: 'view:upload-marks',
        viewLabel: 'শুধু দেখবে',
        manageId: 'upload:marks',
        manageLabel: 'ম্যানেজ/আপলোড করবে',
      },
      {
        key: 'res-special-exam',
        label: 'বিশেষ পরীক্ষা',
        viewId: 'view:special-results',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:special-results',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'res-public-records',
        label: 'পাবলিক পরীক্ষা রেকর্ড শাখা',
        viewId: 'view:public-records',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:public-records',
        manageLabel: 'ম্যানেজ করবে',
      },
    ],
  },
  {
    key: 'questions',
    title: 'প্রশ্নপত্র, প্রশ্নব্যাংক, OMR ও অনলাইন পরীক্ষা',
    sectionPermissionId: 'view:questions-module',
    sectionPermissionLabel: 'প্রশ্ন ও পরীক্ষা সেকশন দেখবে',
    options: [
      {
        key: 'q-create',
        label: 'প্রশ্নপত্র তৈরি',
        viewId: 'view:create-questions',
        viewLabel: 'শুধু দেখবে',
        manageId: 'create:questions',
        manageLabel: 'তৈরি ও ম্যানেজ করবে',
      },
      {
        key: 'q-ai-assist',
        label: 'AI প্রশ্ন ও চিত্র তৈরি সহকারী',
        manageId: 'manage:ai-question-gen',
        manageLabel: 'ব্যবহার ও ম্যানেজ করবে',
      },
      {
        key: 'q-bank',
        label: 'প্রশ্নব্যাংক (কেন্দ্রীয়)',
        viewId: 'view:question-bank',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:questions',
        manageLabel: 'সব ম্যানেজ করবে',
      },
      {
        key: 'q-bank-add',
        label: 'প্রশ্নব্যাংক: নতুন প্রশ্ন যোগ ও সংশোধন',
        manageId: 'add:question-bank',
        manageLabel: 'যোগ ও সংশোধন করবে',
      },
      {
        key: 'q-bank-pdf',
        label: 'প্রশ্নব্যাংক: বোর্ড প্রশ্ন PDF/ছবি আপলোড',
        manageId: 'upload:question-bank-pdf',
        manageLabel: 'আপলোড করবে',
      },
      {
        key: 'q-bank-answer-ai',
        label: 'প্রশ্নব্যাংক: উত্তরপত্র AI',
        manageId: 'manage:answer-sheet-ai',
        manageLabel: 'ব্যবহার করবে',
      },
      {
        key: 'q-bank-delete',
        label: 'প্রশ্নব্যাংক: প্রশ্ন ডিলিট',
        manageId: 'delete:questions',
        manageLabel: 'ডিলিট করবে',
      },
      {
        key: 'q-online-exam',
        label: 'অনলাইন পরীক্ষা ও মূল্যায়ন',
        viewId: 'view:online-exams',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:online-exams',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'q-omr-sheet',
        label: 'ওএমআর (OMR) শিট তৈরি',
        viewId: 'view:omr-sheets',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:omr-sheets',
        manageLabel: 'ম্যানেজ/প্রিন্ট করবে',
      },
      {
        key: 'q-omr-results',
        label: 'OMR স্ক্যান ও ফলাফল',
        viewId: 'view:omr-results',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:omr-results',
        manageLabel: 'স্ক্যান ও ম্যানেজ করবে',
      },
    ],
  },
  {
    key: 'content',
    title: 'লেকচার শিট, আমার লাইব্রেরি ও বোর্ড বই',
    sectionPermissionId: 'view:content-module',
    sectionPermissionLabel: 'লেকচার শিট ও লাইব্রেরি সেকশন দেখবে',
    options: [
      {
        key: 'c-lecture-sheet',
        label: 'লেকচার শিট তৈরি',
        viewId: 'view:lecture-sheets',
        viewLabel: 'শুধু দেখবে',
        manageId: 'create:lecture-sheets',
        manageLabel: 'তৈরি ও সেভ করবে',
      },
      {
        key: 'c-lecture-manage',
        label: 'লেকচার শিট ও ফাইল আপলোড নিয়ন্ত্রণ',
        manageId: 'manage:lecture-sheets',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'c-my-library',
        label: 'আমার লাইব্রেরি',
        viewId: 'view:my-questions',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:my-questions',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'c-board-books',
        label: 'বোর্ড বই ও গাইড বই',
        viewId: 'view:board-books',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:board-books',
        manageLabel: 'ম্যানেজ/আপলোড করবে',
      },
    ],
  },
  {
    key: 'teaching',
    title: 'হোয়াইটবোর্ড ও টিচার্স ডায়েরি',
    sectionPermissionId: 'view:teaching-tools-module',
    sectionPermissionLabel: 'হোয়াইটবোর্ড ও ডায়েরি সেকশন দেখবে',
    options: [
      {
        key: 't-whiteboard',
        label: 'ডিজিটাল হোয়াইটবোর্ড',
        viewId: 'view:whiteboard',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:whiteboard',
        manageLabel: 'আঁকা ও AI ম্যানেজ করবে',
      },
      {
        key: 't-diary',
        label: 'টিচার্স ডায়েরি',
        viewId: 'view:diary',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:diary',
        manageLabel: 'ম্যানেজ করবে',
      },
    ],
  },
  {
    key: 'students',
    title: 'শিক্ষার্থী ও ভর্তি আবেদন',
    sectionPermissionId: 'view:students-module',
    sectionPermissionLabel: 'শিক্ষার্থী ও ভর্তি সেকশন দেখবে',
    options: [
      {
        key: 's-admissions',
        label: 'অনলাইন ভর্তি আবেদন',
        viewId: 'view:admissions',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:admissions',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 's-add',
        label: 'নতুন শিক্ষার্থী ভর্তি',
        viewId: 'view:add-student',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:students',
        manageLabel: 'ভর্তি/ম্যানেজ করবে',
      },
      {
        key: 's-list',
        label: 'শিক্ষার্থী তালিকা ও শিক্ষার্থীর পেজ',
        viewId: 'view:students',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 's-upload',
        label: 'এক্সেল দিয়ে শিক্ষার্থী আপলোড',
        manageId: 'upload:students',
        manageLabel: 'আপলোড ও ম্যানেজ করবে',
      },
      {
        key: 's-profile',
        label: 'শিক্ষার্থী প্রোফাইল সার্চ',
        viewId: 'view:student-profile',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 's-edit',
        label: 'স্পেশাল: শিক্ষার্থী এডিট',
        manageId: 'special:edit-student',
        manageLabel: 'এডিট করবে',
      },
      {
        key: 's-delete',
        label: 'স্পেশাল: শিক্ষার্থী ডিলিট',
        manageId: 'special:delete-student',
        manageLabel: 'ডিলিট করবে',
      },
    ],
  },
  {
    key: 'attendance',
    title: 'হাজিরা ও উপস্থিতি',
    sectionPermissionId: 'view:attendance-module',
    sectionPermissionLabel: 'হাজিরা সেকশন দেখবে',
    options: [
      {
        key: 'a-digital',
        label: 'দৈনিক ও ডিজিটাল (স্মার্ট) হাজিরা',
        viewId: 'view:attendance',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:digital-attendance',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'a-manage',
        label: 'শিক্ষার্থীর হাজিরা সাধারণ নিয়ন্ত্রণ',
        manageId: 'manage:attendance',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'a-quick-roll',
        label: 'রোল ইনপুট দিয়ে দ্রুত হাজিরা',
        viewId: 'view:quick-roll-attendance',
        viewLabel: 'শুধু দেখবে',
        manageId: 'input:quick-roll-attendance',
        manageLabel: 'ইনপুট/ম্যানেজ করবে',
      },
      {
        key: 'a-missed',
        label: 'বকেয়া হাজিরা',
        viewId: 'view:missed-attendance',
        viewLabel: 'শুধু দেখবে',
        manageId: 'input:missed-attendance',
        manageLabel: 'গ্রহণ ও ম্যানেজ করবে',
      },
      {
        key: 'a-absent',
        label: 'অনুপস্থিত শিক্ষার্থীর তালিকা',
        viewId: 'view:absent-student-list',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'a-report',
        label: 'হাজিরা রিপোর্ট ও মাসিক পরিসংখ্যান',
        viewId: 'view:attendance-report',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:attendance-report',
        manageLabel: 'প্রিন্ট/ম্যানেজ করবে',
      },
    ],
  },
  {
    key: 'accounts',
    title: 'হিসাব ও ফি শাখা',
    sectionPermissionId: 'view:accounts',
    sectionPermissionLabel: 'হিসাব শাখা সেকশন দেখবে',
    options: [
      {
        key: 'acc-dash',
        label: 'হিসাব ড্যাশবোর্ড',
        viewId: 'view:accounts-dashboard',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'acc-fee-setup',
        label: 'শিক্ষার্থীর ফি সেটআপ',
        viewId: 'view:fee-setup',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:fee-setup',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'acc-collect',
        label: 'বেতন ও ফি আদায়',
        viewId: 'view:collect-fees',
        viewLabel: 'শুধু দেখবে',
        manageId: 'collect:fees',
        manageLabel: 'আদায় ও ম্যানেজ করবে',
      },
      {
        key: 'acc-due',
        label: 'বকেয়া ফি ও রিমাইন্ডার রিপোর্ট',
        viewId: 'view:fee-due-report',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'acc-collection-rep',
        label: 'বেতন আদায়ের রিপোর্ট',
        viewId: 'view:collection-report',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'acc-expense-rep',
        label: 'ব্যয়ের রিপোর্ট',
        viewId: 'view:expense-report',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'acc-cashbook',
        label: 'ক্যাশবুক ও খতিয়ান',
        viewId: 'view:cashbook-ledger',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'acc-monthly',
        label: 'মাসিক আয়-ব্যয় রিপোর্ট',
        viewId: 'view:accounts-monthly-report',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'acc-transactions',
        label: 'সাধারণ আয়/ব্যয় লেনদেন এন্ট্রি',
        viewId: 'view:transactions',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:transactions',
        manageLabel: 'এন্ট্রি ও ম্যানেজ করবে',
      },
      {
        key: 'acc-prep',
        label: 'প্রস্তুতি ব্যাচ হিসাব ও ফি',
        viewId: 'view:prep-batch-accounts',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:prep-batch-accounts',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'acc-phonebook',
        label: 'হিসাব শাখা ফোন বুক',
        viewId: 'view:accounts-phonebook',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'acc-edit',
        label: 'স্পেশাল: আদায়/আয়-ব্যয় এডিট',
        manageId: 'special:edit-transaction',
        manageLabel: 'এডিট করবে',
      },
      {
        key: 'acc-delete',
        label: 'স্পেশাল: আদায়/আয়-ব্যয় ডিলিট',
        manageId: 'special:delete-transaction',
        manageLabel: 'ডিলিট করবে',
      },
    ],
  },
  {
    key: 'staff',
    title: 'শিক্ষক ও কর্মচারী (স্টাফ পোর্টাল)',
    sectionPermissionId: 'view:staff-module',
    sectionPermissionLabel: 'স্টাফ সেকশন দেখবে',
    options: [
      {
        key: 'stf-list',
        label: 'শিক্ষক ও কর্মচারী তালিকা এবং প্রোফাইল',
        viewId: 'view:staff',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:staff',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'stf-add-edit',
        label: 'নতুন স্টাফ যোগ ও প্রোফাইল এডিট',
        manageId: 'manage:staff-add-edit',
        manageLabel: 'যোগ ও এডিট করবে',
      },
      {
        key: 'stf-delete',
        label: 'স্টাফ রেকর্ড ডিলিট',
        manageId: 'delete:staff',
        manageLabel: 'ডিলিট করবে',
      },
      {
        key: 'stf-att',
        label: 'স্টাফ হাজিরা ও ছুটি',
        viewId: 'view:staff-attendance',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:staff-attendance',
        manageLabel: 'ইনপুট/ম্যানেজ করবে',
      },
      {
        key: 'stf-att-del',
        label: 'স্টাফ হাজিরা রেকর্ড ডিলিট',
        manageId: 'manage:staff-attendance-delete',
        manageLabel: 'ডিলিট করবে',
      },
      {
        key: 'stf-att-rep',
        label: 'স্টাফ হাজিরা ও ছুটির রিপোর্ট',
        viewId: 'view:staff-attendance-report',
        viewLabel: 'শুধু দেখবে',
      },
    ],
  },
  {
    key: 'academic',
    title: 'লেসন প্ল্যান, সিলেবাস, রুটিন ও ক্যালেন্ডার',
    sectionPermissionId: 'view:academic-module',
    sectionPermissionLabel: 'একাডেমিক ও রুটিন সেকশন দেখবে',
    options: [
      {
        key: 'ac-lesson',
        label: 'লেসন প্ল্যান ও প্রগ্রেস',
        viewId: 'view:lesson-plans',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:lesson-plans',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'ac-syllabus',
        label: 'সিলেবাস ব্যবস্থাপনা',
        viewId: 'view:syllabus-mgmt',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:syllabus',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'ac-syllabus-track',
        label: 'সিলেবাস ট্র্যাকার (মনিটরিং)',
        viewId: 'view:syllabus-tracker',
        viewLabel: 'শুধু দেখবে',
      },
      {
        key: 'ac-routine',
        label: 'ক্লাস ও পরীক্ষার রুটিন',
        viewId: 'view:routines',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:routines',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'ac-proxy',
        label: 'বদলি ক্লাস (Proxy Class)',
        viewId: 'view:proxy-classes',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:proxy-classes',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'ac-calendar',
        label: 'বার্ষিক একাডেমি ক্যালেন্ডার ও ছুটির তালিকা',
        viewId: 'view:calendar',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:calendar',
        manageLabel: 'ম্যানেজ করবে',
      },
    ],
  },
  {
    key: 'communication',
    title: 'ডকুমেন্ট, আর্কাইভ, নোটিশ ও মেসেজিং',
    sectionPermissionId: 'view:communication-module',
    sectionPermissionLabel: 'ডকুমেন্ট, নোটিশ ও মেসেজ সেকশন দেখবে',
    options: [
      {
        key: 'dc-documents',
        label: 'ডকুমেন্ট পোর্টাল (আইডি, প্রবেশপত্র, প্রত্যয়ন, TC)',
        viewId: 'view:documents',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:documents',
        manageLabel: 'তৈরি ও ম্যানেজ করবে',
      },
      {
        key: 'dc-doc-subpages',
        label: 'ডকুমেন্ট সাব-পেজ (সিট প্ল্যান, প্রশংসাপত্র, প্যাড, মার্কশিট)',
        viewId: 'view:documents-subpages',
        viewLabel: 'দেখবে ও প্রিন্ট করবে',
      },
      {
        key: 'dc-archive',
        label: 'নথিপত্র (ডিজিটাল আর্কাইভ)',
        viewId: 'view:archive',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:archive',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'dc-notices',
        label: 'নোটিশ বোর্ড',
        viewId: 'view:notices',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:notices',
        manageLabel: 'প্রকাশ ও ম্যানেজ করবে',
      },
      {
        key: 'dc-messaging',
        label: 'মেসেজিং শাখা',
        viewId: 'view:messaging',
        viewLabel: 'শুধু দেখবে',
        manageId: 'send:messaging',
        manageLabel: 'মেসেজ পাঠাবে',
      },
      {
        key: 'dc-msg-manage',
        label: 'মেসেজ ও টেমপ্লেট নিয়ন্ত্রণ',
        manageId: 'manage:messaging',
        manageLabel: 'ম্যানেজ করবে',
      },
    ],
  },
  {
    key: 'settings',
    title: 'সেটিংস ও সিস্টেম নিয়ন্ত্রণ',
    sectionPermissionId: 'view:settings-module',
    sectionPermissionLabel: 'সেটিংস সেকশন দেখবে',
    options: [
      {
        key: 'set-profile',
        label: 'ব্যক্তিগত প্রোফাইল',
        viewId: 'view:settings-profile',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:settings-profile',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'set-school',
        label: 'প্রতিষ্ঠানের তথ্য',
        viewId: 'view:settings-school',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:settings-school',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'set-books',
        label: 'বই ব্যবস্থাপনা',
        viewId: 'view:settings-books',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:settings-books',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'set-sheets',
        label: 'ফাইল আপলোড (PDF/Sheet)',
        viewId: 'view:settings-sheets',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:settings-sheets',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'set-requests',
        label: 'অনুমোদন আবেদন',
        viewId: 'view:settings-requests',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:settings-requests',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'set-res-pub',
        label: 'ফলাফল প্রকাশ নিয়ন্ত্রণ',
        viewId: 'view:settings-result-pub',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:settings-result-pub',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'set-software',
        label: 'সফটওয়্যার ব্র্যান্ডিং',
        viewId: 'view:settings-software',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:settings-software',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'set-holidays',
        label: 'ছুটির ক্যালেন্ডার (সেটিংস)',
        viewId: 'view:settings-holidays',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:settings-holidays',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'set-users',
        label: 'ইউজার ও পারমিশন ব্যবস্থাপনা',
        viewId: 'view:settings-users',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:settings',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'set-backup',
        label: 'সিস্টেম ব্যাকআপ ও ডাটা এক্সপোর্ট',
        viewId: 'view:settings-backup',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:backup-export',
        manageLabel: 'এক্সপোর্ট ও ম্যানেজ করবে',
      },
      {
        key: 'set-gallery',
        label: 'স্কুলের ফটো গ্যালারি',
        viewId: 'view:settings-gallery',
        viewLabel: 'শুধু দেখবে',
        manageId: 'manage:gallery',
        manageLabel: 'ম্যানেজ করবে',
      },
      {
        key: 'set-system',
        label: 'সিস্টেম ওভারভিউ',
        viewId: 'view:settings-system',
        viewLabel: 'শুধু দেখবে',
      },
    ],
  },
];

// Flat list derived from permissionSections for compatibility across the app
export const availablePermissions: { id: string; label: string }[] = (() => {
  const map = new Map<string, string>();
  for (const section of permissionSections) {
    map.set(section.sectionPermissionId, section.sectionPermissionLabel);
    for (const opt of section.options) {
      if (opt.viewId) {
        map.set(opt.viewId, `${opt.label} (${opt.viewLabel || 'শুধু দেখবে'})`);
      }
      if (opt.manageId) {
        map.set(opt.manageId, `${opt.label} (${opt.manageLabel || 'ম্যানেজ করবে'})`);
      }
    }
  }
  return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
})();

/**
 * Maps newly introduced granular permission IDs to legacy IDs that used to govern them.
 * Used ONLY when a user account has not yet been saved under `GRANULAR_PERMISSIONS_VERSION`
 * so existing teachers do not lose access overnight before an admin customizes their boxes.
 */
export const LEGACY_PERMISSION_FALLBACKS: Record<string, string[]> = {
  // Home
  'view:home-notices': ['view:dashboard'],
  'view:home-quick-admission': ['view:dashboard'],
  'manage:home-quick-admission': ['manage:students'],
  'view:home-quick-payment': ['view:dashboard'],
  'manage:home-quick-payment': ['collect:fees'],
  'view:home-quick-attendance': ['view:dashboard'],
  'manage:home-quick-attendance': ['input:quick-roll-attendance', 'manage:attendance'],
  'view:home-quick-upload': ['view:dashboard'],
  'manage:home-quick-upload': ['create:questions', 'create:lecture-sheets'],
  'view:home-ai-portal': ['view:dashboard'],
  'manage:home-ai-portal': ['view:dashboard'],
  'view:home-stats-cards': ['view:dashboard'],
  'view:home-analytics-charts': ['view:dashboard'],
  'view:home-recent-activity': ['view:dashboard'],
  'view:home-module-links': ['view:dashboard'],
  'view:home-board-books': ['view:dashboard'],
  'view:home-live-content': ['view:dashboard'],

  // Results
  'view:results-module': ['input:results', 'manage:results', 'manage:full-marks', 'view:merit-list', 'promote:students', 'upload:marks', 'manage:special-results', 'view:public-records', 'manage:public-records'],
  'view:result-marks-entry': ['input:results', 'manage:results'],
  'view:result-subject-report': ['input:results', 'manage:results'],
  'manage:result-subject-report': ['input:results', 'manage:results'],
  'view:result-sheet': ['input:results', 'manage:results'],
  'manage:result-sheet': ['manage:results'],
  'view:result-search': ['input:results', 'manage:results', 'view:merit-list'],
  'view:full-marks': ['manage:full-marks'],
  'manage:merit-list': ['view:merit-list', 'manage:results'],
  'view:promotion': ['promote:students'],
  'view:upload-marks': ['upload:marks'],
  'view:special-results': ['manage:special-results', 'manage:results'],

  // Questions & Exams
  'view:questions-module': ['create:questions', 'view:my-questions', 'manage:questions', 'manage:online-exams', 'manage:omr-sheets'],
  'view:create-questions': ['create:questions'],
  'manage:ai-question-gen': ['create:questions'],
  'view:question-bank': ['view:my-questions', 'manage:questions'],
  'add:question-bank': ['manage:questions', 'create:questions'],
  'upload:question-bank-pdf': ['manage:questions'],
  'manage:answer-sheet-ai': ['manage:questions'],
  'delete:questions': ['manage:questions'],
  'view:marksheet': ['view:result-sheet', 'manage:results'],
  'view:command-palette': ['view:dashboard'],
  'manage:staff-add-edit': ['manage:staff'],
  'delete:staff': ['manage:staff'],
  'view:documents-subpages': ['view:documents', 'manage:documents'],
  'view:online-exams': ['manage:online-exams'],
  'view:omr-sheets': ['manage:omr-sheets'],
  'view:omr-results': ['manage:omr-sheets', 'input:results', 'manage:results'],
  'manage:omr-results': ['manage:omr-sheets', 'input:results', 'manage:results'],

  // Content
  'view:content-module': ['create:lecture-sheets', 'manage:lecture-sheets', 'view:board-books', 'manage:board-books', 'view:my-questions'],
  'view:lecture-sheets': ['create:lecture-sheets', 'manage:lecture-sheets'],
  'manage:my-questions': ['view:my-questions', 'create:questions', 'manage:questions'],

  // Teaching tools
  'view:teaching-tools-module': ['view:whiteboard', 'view:diary', 'manage:diary'],
  'manage:whiteboard': ['view:whiteboard'],

  // Students
  'view:students-module': ['view:students', 'manage:students', 'view:student-profile', 'manage:admissions'],
  'view:admissions': ['manage:admissions'],
  'view:add-student': ['manage:students'],

  // Attendance
  'view:attendance-module': ['manage:attendance', 'manage:digital-attendance', 'input:quick-roll-attendance', 'view:missed-attendance', 'view:absent-student-list', 'view:attendance-report'],
  'view:attendance': ['manage:attendance', 'manage:digital-attendance'],
  'view:quick-roll-attendance': ['input:quick-roll-attendance'],
  'manage:attendance-report': ['view:attendance-report'],

  // Accounts
  'view:accounts-dashboard': ['view:accounts'],
  'view:fee-setup': ['manage:fee-setup'],
  'view:collect-fees': ['collect:fees'],
  'view:transactions': ['manage:transactions'],
  'view:prep-batch-accounts': ['view:accounts'],
  'manage:prep-batch-accounts': ['manage:transactions', 'collect:fees'],
  'view:accounts-phonebook': ['view:accounts'],

  // Staff
  'view:staff-module': ['view:staff', 'manage:staff', 'manage:staff-attendance', 'view:staff-attendance-report'],
  'view:staff-attendance': ['manage:staff-attendance'],

  // Academic
  'view:academic-module': ['manage:lesson-plans', 'view:syllabus-mgmt', 'manage:syllabus', 'view:syllabus-tracker', 'view:routines', 'manage:routines', 'view:proxy-classes', 'manage:proxy-classes', 'view:calendar', 'manage:calendar'],
  'view:lesson-plans': ['manage:lesson-plans'],

  // Communication & Docs
  'view:communication-module': ['manage:documents', 'view:archive', 'manage:archive', 'view:notices', 'manage:notices', 'send:messaging', 'manage:messaging'],
  'view:documents': ['manage:documents'],
  'view:messaging': ['send:messaging', 'manage:messaging'],

  // Settings
  'view:settings-module': ['manage:settings', 'manage:backup-export', 'manage:gallery', 'view:dashboard'],
  'view:settings-profile': ['view:dashboard', 'manage:settings'],
  'manage:settings-profile': ['view:dashboard', 'manage:settings'],
  'view:settings-books': ['view:board-books', 'manage:board-books'],
  'manage:settings-books': ['manage:board-books', 'manage:settings'],
  'view:settings-school': ['manage:settings'],
  'manage:settings-school': ['manage:settings'],
  'view:settings-sheets': ['manage:settings', 'manage:lecture-sheets'],
  'manage:settings-sheets': ['manage:settings', 'manage:lecture-sheets'],
  'view:settings-requests': ['manage:settings'],
  'manage:settings-requests': ['manage:settings'],
  'view:settings-result-pub': ['manage:settings', 'manage:results'],
  'manage:settings-result-pub': ['manage:settings', 'manage:results'],
  'view:settings-software': ['manage:settings'],
  'manage:settings-software': ['manage:settings'],
  'view:settings-holidays': ['manage:settings', 'manage:calendar'],
  'manage:settings-holidays': ['manage:settings', 'manage:calendar'],
  'view:settings-users': ['manage:settings'],
  'view:settings-backup': ['manage:backup-export'],
  'view:settings-gallery': ['manage:gallery'],
  'view:settings-system': ['manage:settings'],
};

/**
 * Evaluates whether a list of user permission IDs satisfies `permissionId`.
 */
export function isPermissionGranted(userPerms: string[] | undefined, permissionId: string): boolean {
  if (!userPerms || !Array.isArray(userPerms) || userPerms.length === 0) return false;
  if (userPerms.includes(permissionId)) return true;

  // Enforce strict exact check once saved under v2 granular schema
  if (userPerms.includes(GRANULAR_PERMISSIONS_VERSION)) {
    return false;
  }

  // Legacy migration fallback for accounts created before v2
  const fallbacks = LEGACY_PERMISSION_FALLBACKS[permissionId];
  if (fallbacks) {
    return fallbacks.some(fid => userPerms.includes(fid));
  }
  return false;
}

/**
 * Expands legacy permissions into a Set containing all implied v2 IDs so PermissionDialog
 * starts with accurate pre-checked boxes for existing users before they are re-saved.
 */
export function expandUserPermissionsForEditor(rawPerms: string[] | undefined): Set<string> {
  const source = Array.isArray(rawPerms) ? rawPerms : [];
  if (source.includes(GRANULAR_PERMISSIONS_VERSION)) {
    return new Set(source);
  }
  const result = new Set<string>(source);
  for (const perm of availablePermissions) {
    if (isPermissionGranted(source, perm.id)) {
      result.add(perm.id);
    }
  }
  return result;
}

/**
 * Collects all permission IDs belonging to a given section.
 */
export function getAllIdsInSection(section: PermissionSection): string[] {
  const ids: string[] = [section.sectionPermissionId];
  for (const opt of section.options) {
    if (opt.viewId) ids.push(opt.viewId);
    if (opt.manageId) ids.push(opt.manageId);
  }
  return ids;
}

export const defaultPermissions: { [key: string]: string[] } = {
  admin: [GRANULAR_PERMISSIONS_VERSION, ...availablePermissions.map(p => p.id)],
  teacher: [
    GRANULAR_PERMISSIONS_VERSION,
    // Home
    'view:dashboard',
    'view:home-notices',
    'view:home-quick-admission',
    'view:home-quick-payment',
    'view:home-quick-attendance',
    'manage:home-quick-attendance',
    'view:home-quick-upload',
    'manage:home-quick-upload',
    'view:home-ai-portal',
    'manage:home-ai-portal',
    'view:home-stats-cards',
    'view:home-analytics-charts',
    'view:home-recent-activity',
    'view:home-module-links',
    'view:home-board-books',
    'view:home-live-content',
    // Results
    'view:results-module',
    'view:result-marks-entry',
    'input:results',
    'view:result-subject-report',
    'view:result-sheet',
    'view:result-search',
    'view:merit-list',
    'view:promotion',
    'promote:students',
    'view:special-results',
    'manage:special-results',
    'view:public-records',
    // Questions & Content
    'view:questions-module',
    'view:create-questions',
    'create:questions',
    'manage:ai-question-gen',
    'view:question-bank',
    'view:content-module',
    'view:lecture-sheets',
    'create:lecture-sheets',
    'view:my-questions',
    'manage:my-questions',
    'view:board-books',
    // Teaching
    'view:teaching-tools-module',
    'view:whiteboard',
    'manage:whiteboard',
    'view:diary',
    'manage:diary',
    // Students
    'view:students-module',
    'view:students',
    'view:student-profile',
    'view:admissions',
    'manage:admissions',
    // Attendance
    'view:attendance-module',
    'view:attendance',
    'manage:attendance',
    'manage:digital-attendance',
    'view:quick-roll-attendance',
    'input:quick-roll-attendance',
    'view:missed-attendance',
    'view:absent-student-list',
    'view:attendance-report',
    // Accounts
    'view:accounts',
    'view:accounts-dashboard',
    'view:collect-fees',
    'collect:fees',
    'view:fee-setup',
    'manage:fee-setup',
    'view:fee-due-report',
    'view:collection-report',
    'view:expense-report',
    'view:accounts-monthly-report',
    'view:cashbook-ledger',
    'view:accounts-phonebook',
    // Staff
    'view:staff-module',
    'view:staff',
    'view:staff-attendance',
    'manage:staff-attendance',
    'view:staff-attendance-report',
    // Academic
    'view:academic-module',
    'view:lesson-plans',
    'manage:lesson-plans',
    'view:syllabus-mgmt',
    'view:calendar',
    'view:routines',
    'view:proxy-classes',
    // Communication
    'view:communication-module',
    'view:documents',
    'manage:documents',
    'view:archive',
    'view:notices',
    'manage:notices',
    'view:messaging',
    'send:messaging',
    // Settings (profile + books by default for teacher)
    'view:settings-module',
    'view:settings-profile',
    'manage:settings-profile',
    'view:settings-books',
  ],
};
