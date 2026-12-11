import { Component, OnDestroy, inject, input, signal, computed, effect, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuditSocketService } from '../../../services/audit-socket.service';
import { TAudit, EJobStatus, ESubjobStatus, IAuditItemBookmark } from '../audit.types';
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
  public readonly lastViewedAuditId = signal<string | null>(null);
  private savedListScrollY = 0;
  private highlightTimeout: ReturnType<typeof setTimeout> | null = null;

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
      // Если открываем аудит впервые (а не переключаемся между ними на десктопе)
      if (!this.selectedAuditId()) {
        this.savedListScrollY = window.scrollY;
        window.history.pushState({ auditDetailOpen: true }, '');
      }

      this.selectedAuditId.set(id);
      this.activeSubjobInputJobId.set(null);
      this.newJobName = '';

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
    this.socketService.updateAuditComment(auditId, this.commentDraft());
  }
  // Создание аудита
  public openCreateModal(): void {
    this.createName = '';
    this.createDesc = '';
    this.useStandardTemplate = true;
    this.isCreateModalOpen.set(true);
  }
  public closeCreateModal(): void {
    this.isCreateModalOpen.set(false);
  }
  public async submitCreateAudit(): Promise<void> {
    if (!this.createName.trim() || this.isCreating()) return;
    this.isCreating.set(true);
    await this.socketService.createAudit(this.createName, this.createDesc, this.useStandardTemplate);
    this.isCreating.set(false);
    this.closeCreateModal();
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
    if (!confirm(`Удалить аудит "${audit.name}"?`)) return;
    this.socketService.removeAudit(audit.id);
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
  public deleteJob(auditId: string, jobId: string, jobName: string): void {
    if (!confirm(`Удалить задачу "${jobName}"?`)) return;
    this.socketService.removeJob(auditId, jobId);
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
}
