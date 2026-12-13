import { Component, OnDestroy, inject, input, signal, computed, effect, HostListener, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuditSocketService } from '../../../services/audit-socket.service';
import {
  TAudit,
  IJob,
  EJobStatus,
  ESubjobStatus,
  IAuditItemBookmark,
  TAuditTemplateVariant,
  AUDIT_TEMPLATE_OPTIONS,
} from '../audit.types';
import { AutoResizeDirective } from '../../../shared/directives/auto-resize.directive';

const ITEM_BOOKMARKS_KEY = 'audit_list_item_bookmarks_v1';

function loadBookmarks(): IAuditItemBookmark[] {
  try {
    const raw = localStorage.getItem(ITEM_BOOKMARKS_KEY);
    return raw ? (JSON.parse(raw) as IAuditItemBookmark[]) : [];
  } catch {
    return [];
  }
}

@Component({
  selector: 'app-audit-private-view',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, AutoResizeDirective],
  templateUrl: './audit-private-view.html',
})
export class AuditPrivateViewComponent implements OnDestroy {
  private readonly cdr = inject(ChangeDetectorRef);
  public readonly lastViewedAuditId = signal<string | null>(null);
  private savedListScrollY = 0;
  private highlightTimeout: ReturnType<typeof setTimeout> | null = null;

  public readonly isSyncingTemplate = signal<boolean>(false);
  public readonly syncFeedbackMessage = signal<string | null>(null);
  public syncVariant: '1' | '2' = '1';

  // Фильтруем только реальные шаблоны (без 'none')
  public readonly syncableTemplateOptions = AUDIT_TEMPLATE_OPTIONS.filter(
    (opt): opt is { value: '1' | '2'; label: string; description?: string } =>
      opt.value !== 'none'
  );

  public async handleSyncTemplate(audit: TAudit): Promise<void> {
    if (this.isSyncingTemplate()) return;
    this.isSyncingTemplate.set(true);
    this.syncFeedbackMessage.set(null);
    this.socketService.errorMessage.set(null);

    try {
      const { addedCount } = await this.socketService.syncTemplateJobs(
        audit,
        this.syncVariant
      );
      this.syncFeedbackMessage.set(
        addedCount > 0
          ? `Добавлено новых пунктов: ${addedCount}`
          : 'Все пункты шаблона уже есть в списке'
      );
      setTimeout(() => {
        this.syncFeedbackMessage.set(null);
        this.cdr.markForCheck();
      }, 3500);
    } catch (err: any) {
      this.socketService.errorMessage.set(
        err?.message || 'Ошибка синхронизации шаблона'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' }); // <--- Скролл наверх к баннеру ошибки
    } finally {
      this.isSyncingTemplate.set(false);
      this.cdr.markForCheck();
    }
  }

  public handleJobLabelClick(auditId: string, job: IJob): void {
    const hasSubjobs = Array.isArray(job.subjobs) && job.subjobs.length > 0;

    // Если подзадач нет — переключаем задачу сразу без подтверждения
    if (!hasSubjobs) {
      this.socketService.toggleJobDone(auditId, job.id);
      return;
    }

    const isCurrentlyDone = job.status === EJobStatus.IS_DONE;
    const confirmText = isCurrentlyDone
      ? `Обнулить статус завершённости задачи «${job.name}» и всех её подзадач (${job.subjobs.length} шт.)?`
      : `Завершить задачу «${job.name}» и отметить выполненными все её подзадачи (${job.subjobs.length} шт.)?`;

    if (!confirm(confirmText)) {
      return;
    }

    this.socketService.toggleJobDone(auditId, job.id);
  }

  public readonly templateOptions = AUDIT_TEMPLATE_OPTIONS;
  public selectedTemplateVariant: TAuditTemplateVariant = '1';

  // Перехват системной кнопки / свайпа "Назад" на мобильных
  @HostListener('window:popstate')
  public onPopState(): void {
    if (this.selectedAuditId()) {
      this.closeAuditDetails();
    }
  }

  public autoResizeTextarea(el: HTMLTextAreaElement): void {
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 256)}px`;
  }

  public readonly socketService = inject(AuditSocketService);
  public readonly tg_chat_id = input.required<string>();

  public readonly EJobStatus = EJobStatus;
  public readonly ESubjobStatus = ESubjobStatus;

  public readonly selectedAuditId = signal<string | null>(null);
  public readonly commentDraft = signal<string>('');
  public readonly searchQuery = signal<string>('');

  // Избранные аудиты (единый ключ с публичной версией)
  public readonly itemBookmarks = signal<IAuditItemBookmark[]>(loadBookmarks());

  // Список аудитов: фильтрация по поиску + подъём избранных в топ
  public readonly sortedAudits = computed<TAudit[]>(() => {
    const chatId = this.tg_chat_id();
    const query = this.searchQuery().trim().toLowerCase();

    const favIds = new Set(
      this.itemBookmarks()
        .filter((b) => b.tg_chat_id === chatId)
        .map((b) => b.auditId)
    );

    const list = query
      ? this.socketService.audits().filter((audit) => {
          const inHeader =
            audit.name.toLowerCase().includes(query) ||
            (audit.description || '').toLowerCase().includes(query) ||
            (audit.comment || '').toLowerCase().includes(query);
          const inJobs = audit.jobs?.some((j) =>
            j.name.toLowerCase().includes(query)
          );
          return inHeader || inJobs;
        })
      : this.socketService.audits();

    return [...list].sort((a, b) => {
      const aFav = favIds.has(a.id) ? 1 : 0;
      const bFav = favIds.has(b.id) ? 1 : 0;
      return bFav - aFav;
    });
  });

  public readonly selectedAudit = computed<TAudit | null>(() => {
  const id = this.selectedAuditId();
  if (!id) return null;
    return this.socketService.audits().find((a) => a.id === id) || null;
  });
  public readonly isCommentDirty = computed(() => {
  const audit = this.selectedAudit();
  if (!audit) return false;
    return (audit.comment || '') !== this.commentDraft();
  });
  // Состояния модалок и инпутов
  public readonly isCreateModalOpen = signal(false);
  public readonly isCreating = signal(false);
  public createName = '';
  public createDesc = '';
  public useStandardTemplate = true;
  public readonly isEditModalOpen = signal(false);
  public editAuditId = '';
  public editName = '';
  public editDesc = '';
  public newJobName = '';
  public readonly activeSubjobInputJobId = signal<string | null>(null);
  public newSubjobName = '';

  // Отображение процесса создания в списке после закрытия модалки (пока ждём ответ сокета)
  public readonly pendingAuditName = signal<string | null>(null);
  private pendingAuditTimeout: ReturnType<typeof setTimeout> | null = null;

  // Множество ID аудитов, которые сейчас удаляются (ожидают ответа сервера)
  public readonly deletingAuditIds = signal<Set<string>>(new Set());

  public isAuditDeleting(auditId: string): boolean {
    return this.deletingAuditIds().has(auditId);
  }

  // Состояния сохранения заметки (комментария) по аудиту
  public readonly isSavingComment = signal<boolean>(false);
  public readonly isCommentSaved = signal<boolean>(false);
  private commentSaveTimeout: ReturnType<typeof setTimeout> | null = null;
  private commentSavedBadgeTimeout: ReturnType<typeof setTimeout> | null = null;

  public readonly isCommentExpanded = signal<boolean>(false);

  public toggleCommentExpand(): void {
    this.isCommentExpanded.update((prev) => !prev);
  }

  constructor() {
    effect(() => {
      const chatId = this.tg_chat_id();
      if (chatId) {
        this.socketService.connectToRoom(chatId);
      }
    });

    effect(() => {
      localStorage.setItem(ITEM_BOOKMARKS_KEY, JSON.stringify(this.itemBookmarks()));
    });

    // Автоскролл наверх к баннеру при возникновении любой ошибки (если не открыта модалка)
    // effect(() => {
    //   const err = this.socketService.errorMessage();
    //   if (err && !this.isCreateModalOpen() && !this.isEditModalOpen()) {
    //     window.scrollTo({ top: 0, behavior: 'smooth' });
    //   }
    // });

    // Автоматически убираем скелетон и открываем созданный аудит, как только он пришёл с сервера
    effect(() => {
      const pendingName = this.pendingAuditName();
      if (!pendingName) return;

      const createdAudit = this.socketService
        .audits()
        .find((a) => a.name.trim().toLowerCase() === pendingName.trim().toLowerCase());

      if (createdAudit) {
        this.pendingAuditName.set(null);
        if (this.pendingAuditTimeout) clearTimeout(this.pendingAuditTimeout);
        this.selectAudit(createdAudit.id); // <--- Автоматически открываем новый аудит
      }
    });
  }

    // Множество ID задач, которые сейчас удаляются (ожидают ответа сервера)
  public readonly deletingJobIds = signal<Set<string>>(new Set());

  public isJobDeleting(jobId: string): boolean {
    return this.deletingJobIds().has(jobId);
  }

  public deleteJob(auditId: string, jobId: string, jobName: string): void {
    if (this.isJobDeleting(jobId)) return;
    if (!confirm(`Удалить задачу "${jobName}"?`)) return;

    this.deletingJobIds.update((prev) => {
      const next = new Set(prev);
      next.add(jobId);
      return next;
    });

    // Страховочный сброс через 10 сек на случай обрыва связи
    setTimeout(() => {
      this.deletingJobIds.update((prev) => {
        const next = new Set(prev);
        next.delete(jobId);
        return next;
      });
    }, 10000);

    this.socketService.removeJob(auditId, jobId);
  }

  public isAuditBookmarked(auditId: string): boolean {
    const chatId = this.tg_chat_id();
    return this.itemBookmarks().some((b) => b.tg_chat_id === chatId && b.auditId === auditId);
  }

  public toggleAuditBookmark(audit: TAudit, event?: Event): void {
    event?.stopPropagation();
    const chatId = this.tg_chat_id();

    if (this.isAuditBookmarked(audit.id)) {
      this.itemBookmarks.update((prev) =>
        prev.filter((b) => !(b.tg_chat_id === chatId && b.auditId === audit.id))
      );
    } else {
      this.itemBookmarks.update((prev) => [
        ...prev,
        { tg_chat_id: chatId, auditId: audit.id, auditName: audit.name },
      ]);
    }
  }

  ngOnInit(): void {
    this.socketService.connectToRoom(this.tg_chat_id());
  }
  ngOnDestroy(): void {
    this.socketService.disconnect();
  }
  public selectAudit(id: string | null): void {
    if (id) {
      // Не открываем карточку, если она сейчас в процессе удаления
      if (this.isAuditDeleting(id)) return;

      // Если открываем аудит впервые (а не переключаемся между ними на десктопе)
      if (!this.selectedAuditId()) {
        this.savedListScrollY = window.scrollY;
        window.history.pushState({ auditDetailOpen: true }, '');
      }

      this.selectedAuditId.set(id);
      this.activeSubjobInputJobId.set(null);
      this.newJobName = '';

      this.isSavingComment.set(false);
      this.isCommentSaved.set(false);

      const target = this.socketService.audits().find((a) => a.id === id);
      this.commentDraft.set(target?.comment || '');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      // Нажали экранную кнопку "← К списку": откатываем pushState, если он был сделан
      if (window.history.state?.auditDetailOpen) {
        window.history.back();
      } else {
        this.closeAuditDetails();
      }
    }
  }

  private scrollToAuditCard(auditId: string | null): void {
    if (!auditId) return;
    // Ждём 50 мс, чтобы Angular гарантированно убрал класс hidden со списка на мобилке
    setTimeout(() => {
      const el = document.getElementById(`audit-card-${auditId}`);
      if (el) {
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
      } else {
        window.scrollTo({ top: this.savedListScrollY, behavior: 'instant' });
      }
    }, 50);
  }

  private closeAuditDetails(): void {
    const closingId = this.selectedAuditId();
    this.selectedAuditId.set(null);
    this.activeSubjobInputJobId.set(null);
    this.newJobName = '';
    this.commentDraft.set('');

    if (closingId) {
      this.triggerHighlight(closingId);
    }

    this.scrollToAuditCard(closingId)
  }
  private triggerHighlight(id: string): void {
    if (this.highlightTimeout) clearTimeout(this.highlightTimeout);
    this.lastViewedAuditId.set(id);
    this.highlightTimeout = setTimeout(() => {
      this.lastViewedAuditId.set(null);
    }, 2500);
  }
  public saveComment(auditId: string): void {
    if (this.isSavingComment() || !this.isCommentDirty()) return;

    this.isSavingComment.set(true);
    this.isCommentSaved.set(false);

    if (this.commentSaveTimeout) clearTimeout(this.commentSaveTimeout);
    this.commentSaveTimeout = setTimeout(() => {
      this.isSavingComment.set(false);
      this.cdr.markForCheck();
    }, 8000); // Страховочный сброс через 8 сек

    this.socketService.updateAuditComment(auditId, this.commentDraft());
  }
  // Создание аудита
  public openCreateModal(): void {
    this.createName = '';
    this.createDesc = '';
    this.selectedTemplateVariant = '1';
    this.isCreateModalOpen.set(true);
  }
  public closeCreateModal(): void {
    if (this.isCreating()) return; // Не закрываем во время загрузки шаблона
    this.isCreateModalOpen.set(false);
  }

  public async submitCreateAudit(): Promise<void> {
    const trimmedName = this.createName.trim();
    if (!trimmedName || this.isCreating()) return;

    this.isCreating.set(true);
    this.socketService.errorMessage.set(null);
    this.cdr.markForCheck();

    const isSuccess = await this.socketService.createAudit(
      trimmedName,
      this.createDesc,
      this.selectedTemplateVariant
    );

    this.isCreating.set(false);

    if (isSuccess) {
      // Показываем карточку-скелетон в топе списка, пока сокет сохраняет аудит на сервере
      this.pendingAuditName.set(trimmedName);
      if (this.pendingAuditTimeout) clearTimeout(this.pendingAuditTimeout);
      this.pendingAuditTimeout = setTimeout(() => {
        this.pendingAuditName.set(null);
        this.cdr.markForCheck();
      }, 10000); // Страховочный сброс через 10 сек

      this.isCreateModalOpen.set(false);
    }

    this.cdr.markForCheck();
  }

  // Редактирование аудита
  public openEditModal(audit: TAudit): void {
    this.editAuditId = audit.id;
    this.editName = audit.name;
    this.editDesc = audit.description || '';
    this.isEditModalOpen.set(true);
  }
  public closeEditModal(): void {
    this.isEditModalOpen.set(false);
  }
  public submitEditAudit(): void {
  if (!this.editName.trim() || !this.editAuditId) return;
    this.socketService.updateAudit(this.editAuditId, this.editName, this.editDesc);
    this.closeEditModal();
  }
  public deleteAudit(audit: TAudit): void {
    if (this.isAuditDeleting(audit.id)) return;
    if (!confirm(`Удалить аудит "${audit.name}"?`)) return;

    // 1. Помечаем аудит как удаляемый (визуально подсвечиваем в списке)
    this.deletingAuditIds.update((prev) => {
      const next = new Set(prev);
      next.add(audit.id);
      return next;
    });

    // Страховочный сброс через 10 сек, если сокет не ответил
    setTimeout(() => {
      this.deletingAuditIds.update((prev) => {
        const next = new Set(prev);
        next.delete(audit.id);
        return next;
      });
    }, 10000);

    // 2. Отправляем команду удаления на сервер
    this.socketService.removeAudit(audit.id);

    // 3. Если аудит был открыт в правой колонке — возвращаемся к списку, чтобы видеть прогресс удаления
    if (this.selectedAuditId() === audit.id) {
      this.selectAudit(null);
    }
  }
  // Задачи и подзадачи
  public submitNewJob(auditId: string): void {
  if (!this.newJobName.trim()) return;
    this.socketService.addJob(auditId, this.newJobName);
    this.newJobName = '';
  }

  public toggleSubjobInput(jobId: string): void {
    this.newSubjobName = '';
    this.activeSubjobInputJobId.update((prev) => (prev === jobId ? null : jobId));
  }
  public submitNewSubjob(auditId: string, jobId: string): void {
    if (!this.newSubjobName.trim()) return;
    this.socketService.addSubjob(auditId, jobId, this.newSubjobName);
    this.newSubjobName = '';
    this.activeSubjobInputJobId.set(null);
  }

  // Множество ID задач, у которых сейчас раскрыты подзадачи (по умолчанию все свёрнуты)
  public readonly expandedJobIds = signal<Set<string>>(new Set());

  public isJobExpanded(jobId: string): boolean {
    return this.expandedJobIds().has(jobId);
  }

  public toggleJobExpand(jobId: string, event?: Event): void {
    event?.stopPropagation();
    this.expandedJobIds.update((prev) => {
      const next = new Set(prev);
      if (next.has(jobId)) {
        next.delete(jobId);
      } else {
        next.add(jobId);
      }
      return next;
    });
  }

  // Хелпер прогресса по подзадачам (возвращает done, total и percent)
  public getSubjobsStats(job: { subjobs?: { status: ESubjobStatus }[] }): {
    done: number;
    total: number;
    percent: number;
  } {
    const subs = job.subjobs || [];
    const total = subs.length;
    if (total === 0) return { done: 0, total: 0, percent: 0 };
    const done = subs.filter((s) => s.status === ESubjobStatus.IS_DONE).length;
    return {
      done,
      total,
      percent: Math.round((done / total) * 100),
    };
  }

}
