import React, { useState } from 'react';
import { ArrowUpRight, BookOpen, Calendar, Layers, Users } from 'lucide-react';
import type {
  AcademicYearRecord,
  AuthState,
  ClassSectionRecord,
  School,
  SemesterRecord,
  Student,
  SubjectItem,
  Teacher,
  TeacherAssignmentRecord,
} from '../../types/uems';
import { useTranslation } from 'react-i18next';
import { EDUCATION_LEVELS } from '../../types/uems';

interface AcademicManagementViewProps {
  initialTab?: 'classes' | 'years' | 'subjects' | 'assignments';
  auth: AuthState;
  schools: School[];
  students: Student[];
  teachers: Teacher[];
  subjects: SubjectItem[];
  academicYears: AcademicYearRecord[];
  semesters: SemesterRecord[];
  sections: ClassSectionRecord[];
  teacherAssignments: TeacherAssignmentRecord[];
  onCreateAcademicYear: (payload: {
    name: string;
    startDate: string;
    endDate: string;
    isCurrent: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onCreateSemester: (payload: {
    academicYearId: string;
    name: string;
    status: 'active' | 'upcoming' | 'closed';
  }) => Promise<{ ok: boolean; error?: string }>;
  onCreateSection: (payload: {
    schoolId?: string;
    schoolName?: string;
    gradeLevel: string;
    sectionName: string;
    homeroomTeacherId?: string;
    capacity: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  onCreateSubject: (payload: {
    code: string;
    name: string;
    department: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onCreateTeacherAssignment: (payload: {
    schoolId: string;
    teacherId: string;
    subjectId: string;
    gradeLevel: string;
    sectionName: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onPromoteStudent: (
    studentId: string,
    payload: { nextGradeLevel: string; nextSection: string; academicYear?: string },
  ) => Promise<{ ok: boolean; error?: string }>;
}

export const AcademicManagementView: React.FC<AcademicManagementViewProps> = ({
  initialTab = 'classes',
  auth,
  schools,
  students,
  teachers,
  subjects,
  academicYears,
  semesters,
  sections,
  teacherAssignments,
  onCreateAcademicYear,
  onCreateSemester,
  onCreateSection,
  onCreateSubject,
  onCreateTeacherAssignment,
  onPromoteStudent,
}) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'classes' | 'years' | 'subjects' | 'assignments'>(initialTab);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Forms
  const [sectionSchoolId, setSectionSchoolId] = useState(schools[0]?.id || '');
  const [sectionSchoolName, setSectionSchoolName] = useState(schools[0]?.name || '');
  const [sectionLevel, setSectionLevel] = useState<string>('Grade 10');
  const [sectionName, setSectionName] = useState('A');
  const [homeroomId, setHomeroomId] = useState(teachers[0]?.id || '');
  const [capacity, setCapacity] = useState(40);

  const [promoStudentId, setPromoStudentId] = useState(students[0]?.id || '');
  const [promoLevel, setPromoLevel] = useState<string>("Bachelor's Degree");
  const [promoSection, setPromoSection] = useState('A');

  const [ayName, setAyName] = useState('2027/2028');
  const [ayStart, setAyStart] = useState('2027-09-11');
  const [ayEnd, setAyEnd] = useState('2028-06-30');
  const [ayCurrent, setAyCurrent] = useState(false);

  const [semYearId, setSemYearId] = useState(academicYears[0]?.id || '');
  const [semName, setSemName] = useState('Semester 2');

  const [subCode, setSubCode] = useState('');
  const [subName, setSubName] = useState('');
  const [subDept, setSubDept] = useState('Natural Sciences');

  const [taTeacherId, setTaTeacherId] = useState(teachers[0]?.id || '');
  const [taSubjectId, setTaSubjectId] = useState(subjects[0]?.id || '');
  const [taLevel, setTaLevel] = useState<string>('Grade 10');
  const [taSection, setTaSection] = useState('A');

  const canEdit = [
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'registrar',
    'university_admin',
  ].includes(auth.role);

  const runAction = async (fn: () => Promise<{ ok: boolean; error?: string }>, successText: string) => {
    setBusy(true);
    setFeedback(null);
    const res = await fn();
    setBusy(false);
    setFeedback(
      res.ok ? { type: 'ok', text: successText } : { type: 'err', text: res.error || 'Action failed.' },
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
          {t('uems.classesTab')}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('uems.educationLevel')}
        </p>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {[
          { key: 'classes', label: t('uems.classesTab'), icon: Layers },
          { key: 'years', label: t('uems.yearsTab'), icon: Calendar },
          { key: 'subjects', label: t('uems.subjectsTab'), icon: BookOpen },
          { key: 'assignments', label: t('uems.assignmentsTab'), icon: Users },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key as typeof tab)}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                active
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/50 dark:bg-emerald-950/30 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/50 dark:bg-rose-950/30 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {tab === 'classes' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('uems.educationLevel')}
              </h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {EDUCATION_LEVELS.map((lvl, i) => (
                  <div
                    key={lvl}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                  >
                    <span className="font-medium text-slate-800 dark:text-slate-200">{lvl}</span>
                    <span className="font-mono text-[10px] text-slate-400">#{i + 1}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('uems.section')} ({sections.length})
                </h3>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {sections.map((sec) => {
                  const sch = schools.find((s) => s.id === sec.schoolId);
                  return (
                    <div key={sec.id} className="flex items-center justify-between px-5 py-3 text-sm">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {sec.gradeLevel} — {sec.sectionName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {sec.schoolName || sch?.name || sec.schoolId} · {sec.homeroomTeacherName || '—'}
                        </div>
                      </div>
                      <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                        {sec.capacity}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="space-y-6 lg:col-span-5">
            {canEdit && (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(
                      () =>
                        onPromoteStudent(promoStudentId, {
                          nextGradeLevel: promoLevel,
                          nextSection: promoSection,
                        }),
                      t('common.success'),
                    );
                  }}
                  className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center gap-2">
                    <ArrowUpRight className="h-4 w-4 text-emerald-600" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t('uems.promoteStudentBtn')}
                    </h3>
                  </div>
                  <select
                    value={promoStudentId}
                    onChange={(e) => setPromoStudentId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.gradeLevel}-{s.section})
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={promoLevel}
                      onChange={(e) => setPromoLevel(e.target.value)}
                      className="col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    >
                      {EDUCATION_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={promoSection}
                      onChange={(e) => setPromoSection(e.target.value)}
                      placeholder={t('uems.section')}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {t('uems.promoteStudentBtn')}
                  </button>
                </form>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmedSchool = sectionSchoolName.trim();
                    if (!trimmedSchool) {
                      setFeedback({ type: 'err', text: t('uems.schoolNamePlaceholder') });
                      return;
                    }
                    const matchedSchool = schools.find(
                      (s) => s.name.trim().toLowerCase() === trimmedSchool.toLowerCase(),
                    );
                    runAction(
                      () =>
                        onCreateSection({
                          schoolId: matchedSchool?.id,
                          schoolName: trimmedSchool,
                          gradeLevel: sectionLevel,
                          sectionName,
                          homeroomTeacherId: homeroomId || undefined,
                          capacity,
                        }),
                      `${t('common.success')}: ${trimmedSchool} · ${sectionLevel} - ${sectionName}`,
                    );
                  }}
                  className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t('uems.createSectionBtn')}
                  </h3>
                  <input
                    type="text"
                    list="uems-section-schools-list"
                    value={sectionSchoolName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSectionSchoolName(val);
                      const matched = schools.find(
                        (s) => s.name.trim().toLowerCase() === val.trim().toLowerCase(),
                      );
                      if (matched) setSectionSchoolId(matched.id);
                    }}
                    placeholder={t('uems.schoolNamePlaceholder')}
                    aria-label={t('uems.schoolNamePlaceholder')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    required
                  />
                  <datalist id="uems-section-schools-list">
                    {schools.map((s) => (
                      <option key={s.id} value={s.name} />
                    ))}
                  </datalist>
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={sectionLevel}
                      onChange={(e) => setSectionLevel(e.target.value)}
                      className="col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    >
                      {EDUCATION_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={sectionName}
                      onChange={(e) => setSectionName(e.target.value)}
                      placeholder={t('uems.section')}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={homeroomId}
                      onChange={(e) => setHomeroomId(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    >
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.fullName}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={5}
                      max={200}
                      value={capacity}
                      onChange={(e) => setCapacity(Number(e.target.value))}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                  >
                    {t('uems.createSectionBtn')}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {tab === 'years' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('uems.yearsTab')} ({academicYears.length})
              </h3>
              <div className="space-y-2">
                {academicYears.map((y) => (
                  <div
                    key={y.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3 text-sm dark:border-slate-800"
                  >
                    <div>
                      <span className="font-semibold">{y.name}</span>
                      <span className="ml-2 text-xs text-slate-500">
                        {y.startDate} — {y.endDate}
                      </span>
                    </div>
                    <span className="text-xs font-medium uppercase text-emerald-700 dark:text-emerald-400">
                      {y.isCurrent ? t('common.active') : y.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('uems.yearsTab')} ({semesters.length})
              </h3>
              <div className="space-y-2">
                {semesters.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-2.5 text-sm dark:border-slate-800"
                  >
                    <span className="font-medium">{s.name}</span>
                    <span className="text-xs uppercase text-slate-500">{s.status}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {canEdit && (
            <div className="space-y-6 lg:col-span-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction(
                    () =>
                      onCreateAcademicYear({
                        name: ayName,
                        startDate: ayStart,
                        endDate: ayEnd,
                        isCurrent: ayCurrent,
                      }),
                    `${t('common.success')}: ${ayName}`,
                  );
                }}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <h3 className="text-sm font-semibold">{t('uems.addAcademicYearBtn')}</h3>
                <input
                  type="text"
                  value={ayName}
                  onChange={(e) => setAyName(e.target.value)}
                  placeholder="2027/2028"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  required
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={ayStart}
                    onChange={(e) => setAyStart(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="date"
                    value={ayEnd}
                    onChange={(e) => setAyEnd(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={ayCurrent}
                    onChange={(e) => setAyCurrent(e.target.checked)}
                  />
                  {t('common.active')}
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"
                >
                  {t('uems.addAcademicYearBtn')}
                </button>
              </form>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction(
                    () =>
                      onCreateSemester({
                        academicYearId: semYearId,
                        name: semName,
                        status: 'active',
                      }),
                    `${t('common.success')}: ${semName}`,
                  );
                }}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <h3 className="text-sm font-semibold">{t('uems.addSemesterBtn')}</h3>
                <select
                  value={semYearId}
                  onChange={(e) => setSemYearId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={semName}
                  onChange={(e) => setSemName(e.target.value)}
                  placeholder="Semester 2"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  required
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                >
                  {t('uems.addSemesterBtn')}
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {tab === 'subjects' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h3 className="text-sm font-semibold">{t('uems.subjectsTab')} ({subjects.length})</h3>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {subjects.map((sub) => (
                <div key={sub.id} className="flex items-center justify-between px-5 py-3 text-sm">
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{sub.name}</span>
                    <span className="ml-2 text-xs text-slate-500">· {sub.department}</span>
                  </div>
                  <span className="font-mono text-xs text-slate-500">{sub.code}</span>
                </div>
              ))}
            </div>
          </div>

          {canEdit && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  () => onCreateSubject({ code: subCode, name: subName, department: subDept }),
                  `${t('common.success')}: ${subName}`,
                );
                setSubCode('');
                setSubName('');
              }}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <h3 className="text-sm font-semibold">{t('uems.addSubjectBtn')}</h3>
              <input
                type="text"
                value={subCode}
                onChange={(e) => setSubCode(e.target.value)}
                placeholder="BIO-201"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                required
              />
              <input
                type="text"
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
                placeholder={t('uems.subjectCol')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                required
              />
              <input
                type="text"
                value={subDept}
                onChange={(e) => setSubDept(e.target.value)}
                placeholder={t('uems.department')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"
              >
                {t('uems.addSubjectBtn')}
              </button>
            </form>
          )}
        </div>
      )}

      {tab === 'assignments' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h3 className="text-sm font-semibold">{t('uems.assignmentsTab')} ({teacherAssignments.length})</h3>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {teacherAssignments.map((ta) => (
                <div key={ta.id} className="flex items-center justify-between px-5 py-3 text-sm">
                  <div>
                    <div className="font-semibold">{ta.teacherName}</div>
                    <div className="text-xs text-slate-500">
                      {ta.subjectName} · {ta.gradeLevel} - {ta.sectionName}
                    </div>
                  </div>
                  <span className="text-xs text-slate-400">{ta.academicYear}</span>
                </div>
              ))}
            </div>
          </div>

          {canEdit && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  () =>
                    onCreateTeacherAssignment({
                      schoolId: sectionSchoolId,
                      teacherId: taTeacherId,
                      subjectId: taSubjectId,
                      gradeLevel: taLevel,
                      sectionName: taSection,
                    }),
                  t('common.success'),
                );
              }}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <h3 className="text-sm font-semibold">{t('uems.assignTeacherBtn')}</h3>
              <select
                value={taTeacherId}
                onChange={(e) => setTaTeacherId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName}
                  </option>
                ))}
              </select>
              <select
                value={taSubjectId}
                onChange={(e) => setTaSubjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={taLevel}
                  onChange={(e) => setTaLevel(e.target.value)}
                  className="col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {EDUCATION_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={taSection}
                  onChange={(e) => setTaSection(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"
              >
                {t('uems.assignTeacherBtn')}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
