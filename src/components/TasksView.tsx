import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Edit3,
  ListChecks,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { getOffsetDate } from '../data/seedData';
import { TranslationSchema } from '../data/translations';
import { requestDailyFocusPlan } from '../services/aiClient';
import {
  Language,
  SmartTask,
  TaskCategory,
  TaskPriority,
} from '../types/orbit';

type TaskFilter = 'all' | 'active' | 'completed' | 'high';

interface TasksViewProps {
  t: TranslationSchema;
  language: Language;
  tasks: SmartTask[];
  onAddTask: (
    title: string,
    options?: {
      priority?: TaskPriority;
      category?: TaskCategory;
      dueDate?: string;
      notes?: string;
    }
  ) => void;
  onToggleTask: (id: string) => void;
  onUpdateTask: (id: string, patch: Partial<SmartTask>) => void;
  onDeleteTask: (id: string) => void;
  onClearCompleted: () => void;
}

export function TasksView({
  t,
  language,
  tasks,
  onAddTask,
  onToggleTask,
  onUpdateTask,
  onDeleteTask,
  onClearCompleted,
}: TasksViewProps) {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [category, setCategory] = useState<TaskCategory>('focus');
  const [dueDate, setDueDate] = useState(getOffsetDate(0));
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [search, setSearch] = useState('');
  const [focusPlan, setFocusPlan] = useState<string[] | null>(null);
  const [isPlanning, setIsPlanning] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [planNotice, setPlanNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editPriority, setEditPriority] = useState<TaskPriority>('medium');
  const [editCategory, setEditCategory] = useState<TaskCategory>('focus');
  const [editDueDate, setEditDueDate] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingDeleteId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendingDeleteId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingDeleteId]);

  const handleBuildPlan = async () => {
    if (isPlanning) return;
    setIsPlanning(true);
    setPlanError(null);
    try {
      const result = await requestDailyFocusPlan(tasks, language);
      setFocusPlan(result.slots);
      setPlanNotice(result.source === 'demo' && result.notice ? result.notice : null);
    } catch (err) {
      setPlanError(
        err instanceof Error
          ? err.message
          : language === 'ar'
          ? 'تعذّر إنشاء خطة التركيز.'
          : 'Unable to build focus plan.'
      );
    } finally {
      setIsPlanning(false);
    }
  };

  const completedCount = tasks.filter((x) => x.completed).length;
  const remainingCount = tasks.length - completedCount;

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((task) => {
      if (filter === 'active' && task.completed) return false;
      if (filter === 'completed' && !task.completed) return false;
      if (filter === 'high' && task.priority !== 'high') return false;
      if (
        q &&
        !task.title.toLowerCase().includes(q) &&
        !(task.notes || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [tasks, filter, search]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddTask(title, { priority, category, dueDate });
    setTitle('');
  };

  const startEdit = (task: SmartTask) => {
    setEditingId(task.id);
    setEditTitle(task.title);
    setEditPriority(task.priority);
    setEditCategory(task.category);
    setEditDueDate(task.dueDate);
  };

  const saveEdit = () => {
    if (!editingId || !editTitle.trim()) return;
    onUpdateTask(editingId, {
      title: editTitle.trim(),
      priority: editPriority,
      category: editCategory,
      dueDate: editDueDate,
    });
    setEditingId(null);
  };

  const filters: TaskFilter[] = ['all', 'active', 'completed', 'high'];

  const priorityTextColor: Record<TaskPriority, string> = {
    high: 'text-[var(--orbit-danger)]',
    medium: 'text-[var(--orbit-accent-soft)]',
    low: 'text-[var(--orbit-text-muted)]',
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-10 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--orbit-text)]">
            {t.tasks.title}
          </h1>
          <p className="mt-1 text-sm text-[var(--orbit-text-muted)]">
            {t.tasks.subtitle} ·{' '}
            <span className="font-mono tabular-nums text-[var(--orbit-text-secondary)]">
              {remainingCount} {t.tasks.remainingCount}
            </span>{' '}
            ·{' '}
            <span className="font-mono tabular-nums">
              {completedCount} {t.tasks.completedCount}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={handleBuildPlan}
          disabled={isPlanning}
          className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary disabled:opacity-60 text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap self-start sm:self-auto cursor-pointer orbit-focus-ring"
        >
          {isPlanning ? (
            <Loader2 className="w-4 h-4 animate-spin text-[var(--orbit-accent-soft)]" />
          ) : (
            <ListChecks className="w-4 h-4 text-[var(--orbit-accent-soft)]" />
          )}
          <span>{t.tasks.autoPlan}</span>
        </button>
      </div>

      {planNotice && (
        <div
          role="status"
          className="mb-5 rounded-xl bg-[var(--orbit-info-bg)] border border-[var(--orbit-info-border)] px-4 py-3 text-sm text-[var(--orbit-info-text)] flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-[var(--orbit-info-accent)] shrink-0 mt-0.5" />
          <span>{planNotice}</span>
        </div>
      )}

      {planError && (
        <div
          role="alert"
          className="mb-5 rounded-xl bg-[var(--orbit-danger-bg)] border border-[var(--orbit-danger-border)] px-4 py-3 text-sm text-[var(--orbit-danger-text)] flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-[var(--orbit-danger)] shrink-0 mt-0.5" />
          <span>{planError}</span>
        </div>
      )}

      {/* Focus Plan Panel */}
      {focusPlan && (
        <div className="mb-6 p-5 rounded-2xl bg-[var(--orbit-accent-tint)] border border-[var(--orbit-accent)] animate-fade-up">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="font-display text-base font-semibold text-[var(--orbit-text)]">
              {t.tasks.focusPlanTitle}
            </h2>
            <button
              type="button"
              onClick={() => setFocusPlan(null)}
              className="text-xs text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>{t.tasks.closePlan}</span>
            </button>
          </div>
          <ol className="space-y-2 text-sm text-[var(--orbit-text)]">
            {focusPlan.map((slot, i) => (
              <li
                key={i}
                className="font-mono text-[13px] sm:text-sm tabular-nums leading-relaxed"
              >
                {slot}
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Add Task Form */}
      <form onSubmit={handleAdd} className="p-4 sm:p-5 rounded-2xl orbit-surface space-y-3">
        <div className="flex gap-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t.tasks.newTaskPlaceholder}
            className="flex-1 min-w-0 min-h-[44px] rounded-xl orbit-input px-3.5 text-sm sm:text-[15px]"
          />
          <button
            type="submit"
            disabled={!title.trim()}
            className="min-h-[44px] px-4 rounded-xl orbit-btn-primary disabled:opacity-45 text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer orbit-focus-ring"
          >
            <Plus className="w-4 h-4" />
            <span>{t.tasks.addTask}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            className="min-h-[38px] px-3 rounded-xl orbit-input"
            aria-label="Priority"
          >
            <option value="high">{t.tasks.priorities.high}</option>
            <option value="medium">{t.tasks.priorities.medium}</option>
            <option value="low">{t.tasks.priorities.low}</option>
          </select>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as TaskCategory)}
            className="min-h-[38px] px-3 rounded-xl orbit-input"
            aria-label="Category"
          >
            <option value="focus">{t.tasks.categories.focus}</option>
            <option value="research">{t.tasks.categories.research}</option>
            <option value="files">{t.tasks.categories.files}</option>
            <option value="followup">{t.tasks.categories.followup}</option>
          </select>

          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="min-h-[38px] px-3 rounded-xl orbit-input font-mono tabular-nums"
            aria-label={t.tasks.dueDate}
          />
        </div>
      </form>

      {/* Filters & Search */}
      <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl orbit-segmented max-w-full overflow-x-auto">
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer orbit-focus-ring ${
                filter === f
                  ? 'bg-[var(--orbit-surface)] text-[var(--orbit-text)] shadow-[var(--orbit-shadow-sm)] border border-[var(--orbit-border)]'
                  : 'text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] border border-transparent'
              }`}
            >
              {t.tasks.filters[f]}
            </button>
          ))}
        </div>

        <div className="relative sm:w-60">
          <Search className="w-4 h-4 text-[var(--orbit-text-muted)] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.tasks.searchPlaceholder}
            className="w-full min-h-[40px] rounded-xl orbit-input ps-9 pe-8 text-xs"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute top-1/2 -translate-y-1/2 end-2.5 text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] cursor-pointer"
              aria-label={t.common.close}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Task List */}
      <div className="mt-4 divide-y divide-[var(--orbit-border)] rounded-2xl orbit-surface overflow-hidden">
        {filteredTasks.length === 0 ? (
          <div className="p-8 text-start space-y-1">
            <h3 className="font-display text-base font-semibold text-[var(--orbit-text)]">
              {t.tasks.emptyTitle}
            </h3>
            <p className="text-sm text-[var(--orbit-text-muted)]">{t.tasks.emptySub}</p>
          </div>
        ) : (
          filteredTasks.map((task) => {
            const isEditing = editingId === task.id;
            return (
              <div
                key={task.id}
                className="px-4 py-3.5 hover:bg-[var(--orbit-hover)]/45 transition-colors"
              >
                {isEditing ? (
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') saveEdit();
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      className="w-full min-h-[40px] rounded-xl orbit-input px-3 text-sm"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={editPriority}
                        onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
                        className="min-h-[36px] px-2.5 rounded-lg orbit-input text-xs"
                        aria-label="Priority"
                      >
                        <option value="high">{t.tasks.priorities.high}</option>
                        <option value="medium">{t.tasks.priorities.medium}</option>
                        <option value="low">{t.tasks.priorities.low}</option>
                      </select>
                      <select
                        value={editCategory}
                        onChange={(e) => setEditCategory(e.target.value as TaskCategory)}
                        className="min-h-[36px] px-2.5 rounded-lg orbit-input text-xs"
                        aria-label="Category"
                      >
                        <option value="focus">{t.tasks.categories.focus}</option>
                        <option value="research">{t.tasks.categories.research}</option>
                        <option value="files">{t.tasks.categories.files}</option>
                        <option value="followup">{t.tasks.categories.followup}</option>
                      </select>
                      <input
                        type="date"
                        value={editDueDate}
                        onChange={(e) => setEditDueDate(e.target.value)}
                        className="min-h-[36px] px-2.5 rounded-lg orbit-input text-xs font-mono tabular-nums"
                        aria-label={t.tasks.dueDate}
                      />
                      <button
                        type="button"
                        onClick={saveEdit}
                        className="min-h-[36px] px-3 rounded-lg orbit-btn-primary text-xs font-medium cursor-pointer"
                      >
                        {t.tasks.saveChanges}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="min-h-[36px] px-3 rounded-lg text-xs text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] cursor-pointer"
                      >
                        {t.tasks.cancel}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onToggleTask(task.id)}
                        className={`mt-0.5 w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer orbit-focus-ring ${
                          task.completed
                            ? 'bg-[var(--orbit-accent)] border-[var(--orbit-accent)] text-[var(--orbit-accent-fg)]'
                            : 'border-[var(--orbit-border-strong)] hover:border-[var(--orbit-accent)]'
                        }`}
                        aria-label={task.completed ? t.tasks.markUndo : t.tasks.markDone}
                      >
                        {task.completed && <Check className="w-3.5 h-3.5" />}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-sm sm:text-[15px] leading-snug ${
                            task.completed
                              ? 'line-through text-[var(--orbit-text-muted)]'
                              : 'text-[var(--orbit-text)]'
                          }`}
                        >
                          {task.title}
                        </div>
                        {task.notes && (
                          <p className="mt-0.5 text-xs text-[var(--orbit-text-muted)]">
                            {task.notes}
                          </p>
                        )}
                        <div className="mt-1.5 text-xs text-[var(--orbit-text-muted)] flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className={priorityTextColor[task.priority]}>
                            {t.tasks.priorities[task.priority]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{t.tasks.categories[task.category]}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{task.dueDate}</span>
                          {task.source && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[160px]">{task.source}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEdit(task)}
                        className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] hover:bg-[var(--orbit-hover)] cursor-pointer"
                        aria-label={t.tasks.editTask}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(task.id)}
                        className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[var(--orbit-text-muted)] hover:text-[var(--orbit-danger)] hover:bg-[var(--orbit-hover)] cursor-pointer"
                        aria-label={t.tasks.deleteTask}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {completedCount > 0 && (
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onClearCompleted}
            className="text-xs text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] transition-colors cursor-pointer"
          >
            {t.tasks.clearCompleted} ({completedCount})
          </button>
        </div>
      )}

      {/* Delete Task Confirmation Dialog */}
      {pendingDeleteId && (
        <div
          className="fixed inset-0 z-50 bg-[var(--orbit-scrim)] backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPendingDeleteId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="orbit-delete-task-title"
            className="w-full max-w-sm rounded-2xl bg-[var(--orbit-surface)] border border-[var(--orbit-border-strong)] p-6 space-y-4 shadow-[var(--orbit-shadow-md)]"
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              id="orbit-delete-task-title"
              className="font-display text-lg font-semibold text-[var(--orbit-text)]"
            >
              {t.tasks.deleteConfirmTitle}
            </h3>
            <p className="text-sm text-[var(--orbit-text-secondary)] leading-relaxed">
              {t.tasks.deleteConfirmBody}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingDeleteId(null)}
                className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium cursor-pointer"
              >
                {t.tasks.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteTask(pendingDeleteId);
                  setPendingDeleteId(null);
                }}
                className="min-h-[40px] px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-xs font-medium text-white cursor-pointer"
              >
                {t.tasks.confirmDelete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
