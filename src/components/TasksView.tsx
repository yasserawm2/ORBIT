import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckSquare,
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
import { OrbitDialog } from './OrbitDialog';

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

  const planInFlightRef = useRef(false);
  const planAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      planAbortRef.current?.abort();
    };
  }, []);

  const handleBuildPlan = async () => {
    if (isPlanning || planInFlightRef.current) return;
    planInFlightRef.current = true;
    planAbortRef.current?.abort();
    const controller = new AbortController();
    planAbortRef.current = controller;
    setIsPlanning(true);
    setPlanError(null);
    try {
      const result = await requestDailyFocusPlan(tasks, language, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setFocusPlan(result.slots);
      setPlanNotice(result.source === 'demo' && result.notice ? result.notice : null);
    } catch (err) {
      if (controller.signal.aborted) return;
      setPlanError(
        err instanceof Error
          ? err.message
          : language === 'ar'
          ? 'تعذّر إنشاء خطة التركيز.'
          : 'Unable to build focus plan.'
      );
    } finally {
      if (planAbortRef.current === controller) {
        planAbortRef.current = null;
      }
      planInFlightRef.current = false;
      setIsPlanning(false);
    }
  };

  const completedCount = tasks.filter((x) => x.completed).length;
  const remainingCount = tasks.length - completedCount;
  const highPriorityCount = tasks.filter((x) => !x.completed && x.priority === 'high').length;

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
    high: 'text-[var(--orbit-danger)] font-medium',
    medium: 'text-[var(--orbit-accent-soft)] font-medium',
    low: 'text-[var(--orbit-text-muted)]',
  };

  return (
    <div className="w-full min-w-0 animate-fade-up">
      {/* Phase 2 Full-Width Focus Planner Header Band */}
      <section className="orbit-section-band">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <span className="hidden sm:flex w-10 h-10 rounded-xl bg-[var(--orbit-accent-tint)] items-center justify-center shrink-0 mt-0.5">
                <CheckSquare className="w-5 h-5 text-[var(--orbit-accent-soft)]" />
              </span>
              <div className="min-w-0">
                <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--orbit-text)]">
                  {t.tasks.title}
                </h1>
                <p className="mt-1 text-sm text-[var(--orbit-text-secondary)]">{t.tasks.subtitle}</p>
              </div>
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

          {/* Real-Time Summary Strip */}
          <div className="grid grid-cols-3 gap-px bg-[var(--orbit-border)] rounded-2xl overflow-hidden border border-[var(--orbit-border)]">
            <div className="bg-[var(--orbit-surface)] px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="font-display text-2xl sm:text-[28px] font-semibold tabular-nums text-[var(--orbit-text)] leading-none">
                {remainingCount}
              </div>
              <div className="mt-1.5 text-xs text-[var(--orbit-text-muted)] truncate">
                {t.tasks.remainingCount}
              </div>
            </div>
            <div className="bg-[var(--orbit-surface)] px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="font-display text-2xl sm:text-[28px] font-semibold tabular-nums text-[var(--orbit-text)] leading-none">
                {completedCount}
              </div>
              <div className="mt-1.5 text-xs text-[var(--orbit-text-muted)] truncate">
                {t.tasks.completedCount}
              </div>
            </div>
            <div className="bg-[var(--orbit-surface)] px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="font-display text-2xl sm:text-[28px] font-semibold tabular-nums text-[var(--orbit-accent-soft)] leading-none">
                {highPriorityCount}
              </div>
              <div className="mt-1.5 text-xs text-[var(--orbit-text-muted)] truncate">
                {t.tasks.priorities.high}
              </div>
            </div>
          </div>

          {/* Elevated Quick-Add Task Composer */}
          <form onSubmit={handleAdd} className="p-3.5 sm:p-4 rounded-2xl orbit-composer space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t.tasks.newTaskPlaceholder}
                className="flex-1 min-w-0 min-h-[42px] bg-transparent px-2.5 text-[15px] text-[var(--orbit-text)] placeholder:text-[var(--orbit-text-muted)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!title.trim()}
                className="min-h-[42px] px-4 rounded-xl orbit-btn-primary disabled:opacity-45 text-sm font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer orbit-focus-ring"
              >
                <Plus className="w-4 h-4" />
                <span>{t.tasks.addTask}</span>
              </button>
            </div>

            <div className="pt-2.5 border-t border-[var(--orbit-border)] flex flex-wrap items-center gap-2 text-xs">
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="min-h-[38px] px-3 rounded-xl orbit-input"
                aria-label={t.tasks.priorityAria}
              >
                <option value="high">{t.tasks.priorities.high}</option>
                <option value="medium">{t.tasks.priorities.medium}</option>
                <option value="low">{t.tasks.priorities.low}</option>
              </select>

              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
                className="min-h-[38px] px-3 rounded-xl orbit-input"
                aria-label={t.tasks.categoryAria}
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
        </div>
      </section>

      {/* Main Ledger Workspace */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-7 sm:py-8 space-y-5">
        {planNotice && (
          <div
            role="status"
            className="rounded-xl bg-[var(--orbit-info-bg)] border border-[var(--orbit-info-border)] px-4 py-3 text-sm text-[var(--orbit-info-text)] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-[var(--orbit-info-accent)] shrink-0 mt-0.5" />
            <span>{planNotice}</span>
          </div>
        )}

        {planError && (
          <div
            role="alert"
            className="rounded-xl bg-[var(--orbit-danger-bg)] border border-[var(--orbit-danger-border)] px-4 py-3 text-sm text-[var(--orbit-danger-text)] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-[var(--orbit-danger)] shrink-0 mt-0.5" />
            <span>{planError}</span>
          </div>
        )}

        {/* Focus Plan Panel */}
        {focusPlan && (
          <div className="p-5 sm:p-6 rounded-2xl orbit-accent-surface animate-fade-up">
            <div className="flex items-center justify-between gap-3 mb-3">
              <h2 className="font-display text-base font-semibold text-[var(--orbit-text)]">
                {t.tasks.focusPlanTitle}
              </h2>
              <button
                type="button"
                onClick={() => setFocusPlan(null)}
                className="text-xs font-medium text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] inline-flex items-center gap-1 cursor-pointer orbit-focus-ring rounded-md px-2 py-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>{t.tasks.closePlan}</span>
              </button>
            </div>
            <ol className="divide-y divide-[var(--orbit-border)] text-sm text-[var(--orbit-text)]">
              {focusPlan.map((slot, i) => (
                <li
                  key={i}
                  className="py-2.5 font-mono text-[13px] sm:text-sm tabular-nums leading-relaxed"
                >
                  {slot}
                </li>
              ))}
            </ol>
          </div>
        )}

        {/* Filters & Search Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex w-full sm:inline-flex sm:w-auto items-center gap-1 p-1 rounded-xl orbit-segmented max-w-full overflow-x-auto">
            {filters.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer orbit-focus-ring ${
                  filter === f
                    ? 'bg-[var(--orbit-surface)] text-[var(--orbit-text)] shadow-[var(--orbit-shadow-sm)] border border-[var(--orbit-border)]'
                    : 'text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] border border-transparent'
                }`}
              >
                {t.tasks.filters[f]}
              </button>
            ))}
          </div>

          <div className="relative sm:w-64">
            <Search className="w-4 h-4 text-[var(--orbit-text-muted)] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.tasks.searchPlaceholder}
              className="w-full min-h-[40px] rounded-xl orbit-input ps-9 pe-8 text-base sm:text-xs"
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

        {/* Hairline-Divided Task Ledger */}
        <div className="divide-y divide-[var(--orbit-border)] rounded-2xl orbit-surface overflow-hidden">
          {filteredTasks.length === 0 ? (
            <div className="p-8 sm:p-12 text-start space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-[var(--orbit-accent-tint)] flex items-center justify-center">
                <ListChecks className="w-5 h-5 text-[var(--orbit-accent-soft)]" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-lg font-semibold text-[var(--orbit-text)]">
                  {t.tasks.emptyTitle}
                </h3>
                <p className="text-sm text-[var(--orbit-text-muted)]">{t.tasks.emptySub}</p>
              </div>
              <p className="text-xs text-[var(--orbit-accent-soft)] font-medium">
                {t.tasks.emptyCta}
              </p>
            </div>
          ) : (
            filteredTasks.map((task) => {
              const isEditing = editingId === task.id;
              return (
                <div
                  key={task.id}
                  className="px-4 py-4 sm:px-5 hover:bg-[var(--orbit-elevated)]/65 transition-colors"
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
                        className="w-full min-h-[40px] rounded-xl orbit-input px-3 text-base sm:text-sm"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={editPriority}
                          onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
                          className="min-h-[38px] px-2.5 rounded-lg orbit-input text-base sm:text-xs"
                          aria-label={t.tasks.priorityAria}
                        >
                          <option value="high">{t.tasks.priorities.high}</option>
                          <option value="medium">{t.tasks.priorities.medium}</option>
                          <option value="low">{t.tasks.priorities.low}</option>
                        </select>
                        <select
                          value={editCategory}
                          onChange={(e) => setEditCategory(e.target.value as TaskCategory)}
                          className="min-h-[38px] px-2.5 rounded-lg orbit-input text-base sm:text-xs"
                          aria-label={t.tasks.categoryAria}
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
                          className="min-h-[38px] px-2.5 rounded-lg orbit-input text-base sm:text-xs font-mono tabular-nums"
                          aria-label={t.tasks.dueDate}
                        />
                        <button
                          type="button"
                          onClick={saveEdit}
                          className="min-h-[38px] px-3.5 rounded-lg orbit-btn-primary text-xs font-medium cursor-pointer"
                        >
                          {t.tasks.saveChanges}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="min-h-[38px] px-3 rounded-lg text-xs text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] cursor-pointer"
                        >
                          {t.tasks.cancel}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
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
                            className={`text-[14.5px] sm:text-[15px] font-medium leading-snug ${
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
                                <span className="truncate max-w-[180px]">{task.source}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(task)}
                          className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] hover:bg-[var(--orbit-hover)] cursor-pointer orbit-focus-ring"
                          aria-label={t.tasks.editTask}
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId(task.id)}
                          className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-[var(--orbit-text-muted)] hover:text-[var(--orbit-danger)] hover:bg-[var(--orbit-hover)] cursor-pointer orbit-focus-ring"
                          aria-label={t.tasks.deleteTask}
                        >
                          <Trash2 className="w-4 h-4" />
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
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClearCompleted}
              className="text-xs font-medium text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] transition-colors cursor-pointer orbit-focus-ring rounded-md px-2 py-1"
            >
              {t.tasks.clearCompleted} ({completedCount})
            </button>
          </div>
        )}
      </div>

      <OrbitDialog
        open={Boolean(pendingDeleteId)}
        onClose={() => setPendingDeleteId(null)}
        title={t.tasks.deleteConfirmTitle}
        description={t.tasks.deleteConfirmBody}
        closeLabel={t.common.close}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPendingDeleteId(null)}
              className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium cursor-pointer orbit-focus-ring"
            >
              {t.tasks.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                if (pendingDeleteId) onDeleteTask(pendingDeleteId);
                setPendingDeleteId(null);
              }}
              className="min-h-[40px] px-4 rounded-xl orbit-btn-danger text-xs font-medium cursor-pointer orbit-focus-ring"
            >
              {t.tasks.confirmDelete}
            </button>
          </>
        }
      />
    </div>
  );
}
