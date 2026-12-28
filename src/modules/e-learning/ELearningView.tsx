import React, { useMemo, useState } from 'react';
import { BookOpen, ExternalLink, FileText, Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Language, LearningResource, UserRole, WorkspaceData } from '../../types/uems.ts';

interface ELearningViewProps {
  workspace: WorkspaceData;
  lang: Language;
  currentRole: UserRole;
  onCreateCourse: (payload: { title: string; description: string; grade: string }) => Promise<boolean>;
  onCreateResource: (
    courseId: string,
    payload: { title: string; resourceType: LearningResource['resourceType']; resourceUrl: string },
  ) => Promise<boolean>;
  onCreateAssignment: (
    courseId: string,
    payload: { title: string; instructions: string; dueAt: string; maxPoints: number },
  ) => Promise<boolean>;
}

export const ELearningView: React.FC<ELearningViewProps> = ({
  workspace,
  currentRole,
  onCreateCourse,
  onCreateResource,
  onCreateAssignment,
}) => {
  const { t } = useTranslation();
  const [selectedCourseId, setSelectedCourseId] = useState(workspace.courses[0]?.id || '');
  const [showCourseForm, setShowCourseForm] = useState(false);
  const [showResourceForm, setShowResourceForm] = useState(false);
  const [showAssignmentForm, setShowAssignmentForm] = useState(false);
  const [saving, setSaving] = useState(false);

  // Course form
  const [courseTitle, setCourseTitle] = useState('');
  const [courseDesc, setCourseDesc] = useState('');
  const [courseGrade, setCourseGrade] = useState('Grade 11');

  // Resource form
  const [resTitle, setResTitle] = useState('');
  const [resType, setResType] = useState<LearningResource['resourceType']>('Digital Book');
  const [resUrl, setResUrl] = useState('https://');

  // Assignment form
  const [asgTitle, setAsgTitle] = useState('');
  const [asgInstructions, setAsgInstructions] = useState('');
  const [asgDueAt, setAsgDueAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [asgMaxPoints, setAsgMaxPoints] = useState(100);

  const activeCourse =
    workspace.courses.find((c) => c.id === selectedCourseId) || workspace.courses[0] || null;

  const courseResources = useMemo(
    () =>
      activeCourse
        ? workspace.learningResources.filter((r) => r.courseId === activeCourse.id)
        : [],
    [workspace.learningResources, activeCourse],
  );

  const courseAssignments = useMemo(
    () =>
      activeCourse ? workspace.assignments.filter((a) => a.courseId === activeCourse.id) : [],
    [workspace.assignments, activeCourse],
  );

  const canEdit = currentRole !== 'parent' && currentRole !== 'finance' && currentRole !== 'student';

  const handleAddCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseTitle.trim()) return;
    setSaving(true);
    const ok = await onCreateCourse({
      title: courseTitle.trim(),
      description: courseDesc.trim(),
      grade: courseGrade,
    });
    setSaving(false);
    if (ok) {
      setCourseTitle('');
      setCourseDesc('');
      setShowCourseForm(false);
    }
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourse || !resTitle.trim() || !resUrl.trim()) return;
    setSaving(true);
    const ok = await onCreateResource(activeCourse.id, {
      title: resTitle.trim(),
      resourceType: resType,
      resourceUrl: resUrl.trim(),
    });
    setSaving(false);
    if (ok) {
      setResTitle('');
      setResUrl('https://');
      setShowResourceForm(false);
    }
  };

  const handleAddAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourse || !asgTitle.trim()) return;
    setSaving(true);
    const ok = await onCreateAssignment(activeCourse.id, {
      title: asgTitle.trim(),
      instructions: asgInstructions.trim(),
      dueAt: asgDueAt,
      maxPoints: asgMaxPoints,
    });
    setSaving(false);
    if (ok) {
      setAsgTitle('');
      setAsgInstructions('');
      setShowAssignmentForm(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('uems.elearningDesc')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {workspace.courses.length} · {workspace.learningResources.length} · {workspace.assignments.length}
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => setShowCourseForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600 whitespace-nowrap shrink-0"
          >
            {showCourseForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            <span>{showCourseForm ? t('common.cancel') : t('uems.newCourseBtn')}</span>
          </button>
        )}
      </div>

      {showCourseForm && (
        <form
          onSubmit={handleAddCourse}
          className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{t('uems.newCourseBtn')}</h3>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12">
            <input
              type="text"
              required
              value={courseTitle}
              onChange={(e) => setCourseTitle(e.target.value)}
              placeholder={t('uems.newCourseBtn')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-4"
            />
            <select
              value={courseGrade}
              onChange={(e) => setCourseGrade(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-2"
            >
              <option value="Grade 9">Grade 9</option>
              <option value="Grade 10">Grade 10</option>
              <option value="Grade 11">Grade 11</option>
              <option value="Grade 12">Grade 12</option>
            </select>
            <input
              type="text"
              value={courseDesc}
              onChange={(e) => setCourseDesc(e.target.value)}
              placeholder={t('uems.description')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-4"
            />
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 sm:col-span-2"
            >
              {saving ? t('common.loading') : t('common.save')}
            </button>
          </div>
        </form>
      )}

      {/* Course Selector + Content Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-2.5 lg:col-span-4">
          {workspace.courses.map((course) => {
            const selected = activeCourse?.id === course.id;
            return (
              <button
                key={course.id}
                type="button"
                onClick={() => setSelectedCourseId(course.id)}
                className={`w-full rounded-xl border p-4 text-left transition-colors ${
                  selected
                    ? 'border-blue-600 bg-blue-50/40 dark:border-blue-500 dark:bg-blue-950/20'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-blue-700 dark:text-blue-400">{course.grade}</span>
                  <span aria-hidden="true">·</span>
                  <span>{course.teacherName}</span>
                </div>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{course.title}</p>
                <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">{course.description}</p>
              </button>
            );
          })}
        </div>

        {activeCourse && (
          <div className="space-y-6 lg:col-span-8">
            {/* Digital Books & Resources */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {activeCourse.title} — Digital Library
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Digital textbooks, lab guides, and lecture references
                  </p>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setShowResourceForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t('uems.addResourceBtn')}</span>
                  </button>
                )}
              </div>

              {showResourceForm && (
                <form
                  onSubmit={handleAddResource}
                  className="mt-4 grid grid-cols-1 gap-3 border-b border-slate-100 pb-4 dark:border-slate-800 sm:grid-cols-12"
                >
                  <input
                    type="text"
                    required
                    value={resTitle}
                    onChange={(e) => setResTitle(e.target.value)}
                    placeholder={t('uems.addResourceBtn')}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-4"
                  />
                  <select
                    value={resType}
                    onChange={(e) => setResType(e.target.value as LearningResource['resourceType'])}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-3"
                  >
                    <option value="Digital Book">Digital Book</option>
                    <option value="Lecture Notes">Lecture Notes</option>
                    <option value="Lab Guide">Lab Guide</option>
                    <option value="Video Lesson">Video Lesson</option>
                  </select>
                  <input
                    type="url"
                    required
                    value={resUrl}
                    onChange={(e) => setResUrl(e.target.value)}
                    placeholder="https://..."
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-3"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600 sm:col-span-2"
                  >
                    {t('common.save')}
                  </button>
                </form>
              )}

              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {courseResources.length === 0 ? (
                  <p className="py-4 text-sm text-slate-500">{t('common.noData')}</p>
                ) : (
                  courseResources.map((res) => (
                    <div key={res.id} className="flex items-center justify-between gap-4 py-3 first:pt-1 last:pb-1">
                      <div className="flex items-center gap-3 min-w-0">
                        <BookOpen className="h-4 w-4 shrink-0 text-blue-700 dark:text-blue-400" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                            {res.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {res.resourceType} · Added {res.createdAt}
                          </p>
                        </div>
                      </div>
                      <a
                        href={res.resourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
                      >
                        <span>Open</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Assignments */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Course Assignments</h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Track deadlines, instructions, and point weightings
                  </p>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setShowAssignmentForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t('uems.newAssignmentBtn')}</span>
                  </button>
                )}
              </div>

              {showAssignmentForm && (
                <form
                  onSubmit={handleAddAssignment}
                  className="mt-4 grid grid-cols-1 gap-3 border-b border-slate-100 pb-4 dark:border-slate-800 sm:grid-cols-12"
                >
                  <input
                    type="text"
                    required
                    value={asgTitle}
                    onChange={(e) => setAsgTitle(e.target.value)}
                    placeholder={t('uems.newAssignmentBtn')}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-4"
                  />
                  <input
                    type="text"
                    value={asgInstructions}
                    onChange={(e) => setAsgInstructions(e.target.value)}
                    placeholder={t('uems.description')}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-4"
                  />
                  <input
                    type="date"
                    required
                    value={asgDueAt}
                    onChange={(e) => setAsgDueAt(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-2"
                  />
                  <div className="flex gap-2 sm:col-span-2">
                    <input
                      type="number"
                      min={10}
                      max={500}
                      value={asgMaxPoints}
                      onChange={(e) => setAsgMaxPoints(Number(e.target.value))}
                      className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-2 font-mono text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={saving}
                      className="flex-1 rounded-lg bg-blue-700 px-3 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600"
                    >
                      {t('common.save')}
                    </button>
                  </div>
                </form>
              )}

              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {courseAssignments.length === 0 ? (
                  <p className="py-4 text-sm text-slate-500">{t('common.noData')}</p>
                ) : (
                  courseAssignments.map((asg) => (
                    <div key={asg.id} className="flex items-start justify-between gap-4 py-3 first:pt-1 last:pb-1">
                      <div className="flex items-start gap-3">
                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        <div>
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{asg.title}</p>
                          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{asg.instructions}</p>
                        </div>
                      </div>
                      <div className="text-right font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400 whitespace-nowrap">
                        <p>Due {asg.dueAt}</p>
                        <p className="mt-0.5 text-slate-900 dark:text-slate-100">{asg.maxPoints} pts</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
