import React, { useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Language, Teacher, WorkspaceData } from '../../types/uems.ts';

interface TeachersViewProps {
  workspace: WorkspaceData;
  lang: Language;
  onCreateTeacher: (payload: {
    fullName: string;
    department: string;
    subjects: string;
    assignedClasses: string;
    qualification: string;
    email: string;
    phone: string;
    weeklyHours: number;
  }) => Promise<boolean>;
  onUpdateTeacherStatus: (teacherId: string, status: Teacher['status']) => Promise<boolean>;
}

export const TeachersView: React.FC<TeachersViewProps> = ({
  workspace,
  onCreateTeacher,
  onUpdateTeacherStatus,
}) => {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState('Mathematics & CS');
  const [subjects, setSubjects] = useState('');
  const [assignedClasses, setAssignedClasses] = useState('');
  const [qualification, setQualification] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [weeklyHours, setWeeklyHours] = useState(18);

  const departments = useMemo(
    () => Array.from(new Set(workspace.teachers.map((t) => t.department))),
    [workspace.teachers],
  );

  const filteredTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.teachers.filter((t) => {
      if (deptFilter !== 'ALL' && t.department !== deptFilter) return false;
      if (!q) return true;
      return (
        t.fullName.toLowerCase().includes(q) ||
        t.staffCode.toLowerCase().includes(q) ||
        t.department.toLowerCase().includes(q) ||
        t.subjects.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [workspace.teachers, search, deptFilter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;
    setSaving(true);
    const ok = await onCreateTeacher({
      fullName: fullName.trim(),
      department,
      subjects,
      assignedClasses,
      qualification: qualification.trim() || 'M.Sc. / B.Ed.',
      email: email.trim(),
      phone: phone.trim(),
      weeklyHours,
    });
    setSaving(false);
    if (ok) {
      setFullName('');
      setSubjects('');
      setAssignedClasses('');
      setQualification('');
      setEmail('');
      setPhone('');
      setShowForm(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('uems.teacherSearchPlaceholder')}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="ALL">{t('uems.allDepartments')}</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
        >
          {showForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          <span>{showForm ? t('common.cancel') : t('uems.addTeacher')}</span>
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{t('uems.addTeacher')}</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.fullName')}</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Dr. Kumsa Benti"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.department')}</label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="Mathematics & CS">Mathematics & CS</option>
                <option value="Natural Sciences">Natural Sciences</option>
                <option value="Languages & Literature">Languages & Literature</option>
                <option value="Social Studies & Civics">Social Studies & Civics</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t('uems.subjectsLabel')}
              </label>
              <input
                type="text"
                value={subjects}
                onChange={(e) => setSubjects(e.target.value)}
                placeholder="Algebra, Geometry"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t('uems.assignedClasses')}
              </label>
              <input
                type="text"
                value={assignedClasses}
                onChange={(e) => setAssignedClasses(e.target.value)}
                placeholder="Grade 10-A, Grade 11-B"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.qualification')}</label>
              <input
                type="text"
                value={qualification}
                onChange={(e) => setQualification(e.target.value)}
                placeholder="M.Sc. Mathematics"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.email')}</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="faculty@uems.edu"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.weeklyHours')}</label>
              <input
                type="number"
                min={4}
                max={40}
                value={weeklyHours}
                onChange={(e) => setWeeklyHours(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
              >
                {saving ? '...' : t('common.save')}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t('uems.facultyDirectory')}</h2>
          <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {filteredTeachers.length} {t('uems.facultyCount')}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                <th className="px-4 py-2.5">{t('uems.codeCol')}</th>
                <th className="px-4 py-2.5">{t('uems.educatorCol')}</th>
                <th className="px-4 py-2.5">{t('uems.department')}</th>
                <th className="px-4 py-2.5">{t('uems.subjectsLabel')}</th>
                <th className="px-4 py-2.5">{t('uems.assignedClasses')}</th>
                <th className="px-4 py-2.5 text-right">{t('uems.weeklyLoadCol')}</th>
                <th className="px-4 py-2.5">{t('uems.statusCol')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredTeachers.map((teacher) => (
                <tr key={teacher.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400 whitespace-nowrap">
                    {teacher.staffCode}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{teacher.fullName}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {teacher.qualification} · {teacher.email}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{teacher.department}</td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                    {teacher.subjects.join(' · ')}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                    {teacher.assignedClasses.join(', ')}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-900 tabular-nums dark:text-slate-100 whitespace-nowrap">
                    {teacher.weeklyHours} {t('uems.hrsWk')}
                  </td>
                  <td className="px-4 py-3">
                    {teacher.status === 'pending_payment' || teacher.status === 'pending_school_approval' ? (
                      <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                        {teacher.status}
                      </span>
                    ) : (
                      <select
                        value={teacher.status}
                        aria-label={`Status for ${teacher.fullName}`}
                        onChange={(e) => void onUpdateTeacherStatus(teacher.id, e.target.value as Teacher['status'])}
                        className={`rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-950 ${
                          teacher.status === 'Active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : teacher.status === 'On Leave'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <option value="Active">Active</option>
                        <option value="On Leave">On Leave</option>
                        <option value="Visiting">Visiting</option>
                      </select>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
