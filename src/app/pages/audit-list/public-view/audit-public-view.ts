import { Component, OnDestroy, inject, input, signal, computed, effect } from '@angular/core';
import { AuthService } from '../../../services/auth.service'; // укажите актуальный путь
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AuditSocketService } from '../../../services/audit-socket.service';
import {
  TAudit,
  EJobStatus,
  ESubjobStatus,
  IAuditRoomBookmark,
  IAuditItemBookmark,
} from '../audit.types';

const ROOM_BOOKMARKS_KEY = 'audit_list_room_bookmarks_v1';
const ITEM_BOOKMARKS_KEY = 'audit_list_item_bookmarks_v1';

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

@Component({
  selector: 'app-audit-public-view',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './audit-public-view.html',
})
export class AuditPublicViewComponent implements OnDestroy {
  public readonly socketService = inject(AuditSocketService);
  private readonly router = inject(Router);

  private readonly authService = inject(AuthService);

  // Извлекаем chat_id текущего пользователя (из AuthService или localStorage)
  public readonly currentUserChatId = computed<string | null>(() => {
    // Если в AuthService есть сигнал/метод текущего пользователя — используй его,
    // иначе берём сохранённый при входе ID:
    return localStorage.getItem('last_detected_chat_id');
  });

  // Является ли текущий пользователь владельцем просматриваемой страницы
  public readonly isOwner = computed<boolean>(() => {
    const viewerId = this.currentUserChatId();
    const pageOwnerId = this.tg_chat_id();
    return Boolean(viewerId && pageOwnerId && String(viewerId) === String(pageOwnerId));
  });

  // Параметры маршрута (withComponentInputBinding)
  public readonly tg_chat_id = input.required<string>();
  public readonly audit = input<string | null>(null); // query-параметр ?audit=ID

  public readonly EJobStatus = EJobStatus;
  public readonly ESubjobStatus = ESubjobStatus;

  public readonly selectedAuditId = signal<string | null>(null);

  private savedListScrollY = 0;

  // Двухуровневое избранное (читаем сразу при инициализации!)
  public readonly roomBookmarks = signal<IAuditRoomBookmark[]>(
    loadFromStorage<IAuditRoomBookmark[]>(ROOM_BOOKMARKS_KEY, [])
  );
  public readonly itemBookmarks = signal<IAuditItemBookmark[]>(
    loadFromStorage<IAuditItemBookmark[]>(ITEM_BOOKMARKS_KEY, [])
  );

  public readonly selectedAudit = computed<TAudit | null>(() => {
    const id = this.selectedAuditId();
    if (!id) return null;
    return this.socketService.audits().find((a) => a.id === id) || null;
  });

  // Проверка: добавлена ли текущая страница в избранное
  public readonly isCurrentRoomBookmarked = computed(() => {
    const chatId = this.tg_chat_id();
    return this.roomBookmarks().some((b) => b.tg_chat_id === chatId);
  });

  public readonly searchQuery = signal<string>('');

  // Отсортированный список: избранные аудиты этой комнаты поднимаем наверх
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

  public readonly lastViewedAuditId = signal<string | null>(null);
  private highlightTimeout: ReturnType<typeof setTimeout> | null = null;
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

  public readonly isCommentExpanded = signal<boolean>(false);

  public toggleCommentExpand(): void {
    this.isCommentExpanded.update((prev) => !prev);
  }

  constructor() {
    // 1. Подключение к комнате
    effect(() => {
      const chatId = this.tg_chat_id();
      if (chatId) {
        this.socketService.connectToRoom(chatId);
      }
    });

    // 2. Реакция на открытие/закрытие аудита (в т.ч. через системную кнопку "Назад")
    effect(() => {
      const queryAuditId = this.audit() || null;
      const prevId = this.selectedAuditId();

      if (queryAuditId) {
        if (!prevId) {
          this.savedListScrollY = window.scrollY;
        }
        this.selectedAuditId.set(queryAuditId);
        this.isCommentExpanded.set(false); // <--- Сбрасываем в свёрнутое состояние при открытии другого аудита
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (prevId) {
        this.selectedAuditId.set(null);
        this.isCommentExpanded.set(false);
        this.triggerHighlight(prevId);
        this.scrollToAuditCard(prevId);
      }
    }, { allowSignalWrites: true });

    // 3. Автосохранение закладок
    effect(() => {
      localStorage.setItem(ROOM_BOOKMARKS_KEY, JSON.stringify(this.roomBookmarks()));
    });

    effect(() => {
      localStorage.setItem(ITEM_BOOKMARKS_KEY, JSON.stringify(this.itemBookmarks()));
    });

    // Автоскролл наверх к баннеру при появлении ошибки сокета
    effect(() => {
      if (this.socketService.errorMessage()) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }

  ngOnDestroy(): void {
    this.socketService.disconnect();
  }

  public selectAudit(id: string | null): void {
    if (!id && window.history.length > 1 && this.audit()) {
      // Если закрываем через экранную кнопку — используем штатный шаг назад по истории
      window.history.back();
      return;
    }

    this.router.navigate([], {
      queryParams: { audit: id || null },
      queryParamsHandling: 'merge',
      // Создаём запись в истории при первом открытии, чтобы работал жест "Назад"
      replaceUrl: Boolean(this.selectedAuditId()),
    });
  }

  private triggerHighlight(id: string): void {
    if (this.highlightTimeout) clearTimeout(this.highlightTimeout);
    this.lastViewedAuditId.set(id);
    this.highlightTimeout = setTimeout(() => {
      this.lastViewedAuditId.set(null);
    }, 2500);
  }

  // --- УРОВЕНЬ 1: Избранные страницы (контуры) ---

  public toggleRoomBookmark(): void {
    const chatId = this.tg_chat_id();
    if (this.isCurrentRoomBookmarked()) {
      this.roomBookmarks.update((prev) => prev.filter((b) => b.tg_chat_id !== chatId));
      return;
    }

    const firstAuditName = this.socketService.audits()[0]?.name;
    const defaultLabel = firstAuditName ? firstAuditName : `Комната #${chatId}`;
    const customLabel = prompt('Название страницы в избранном:', defaultLabel);
    if (customLabel === null) return;

    this.roomBookmarks.update((prev) => [
      ...prev,
      { tg_chat_id: chatId, label: customLabel.trim() || defaultLabel },
    ]);
  }

  public removeRoomBookmark(chatId: string, event: Event): void {
    event.stopPropagation();
    this.roomBookmarks.update((prev) => prev.filter((b) => b.tg_chat_id !== chatId));
  }

  // --- УРОВЕНЬ 2: Избранные конкретные аудиты ---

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

  public removeItemBookmark(bm: IAuditItemBookmark, event: Event): void {
    event.stopPropagation();
    this.itemBookmarks.update((prev) =>
      prev.filter((b) => !(b.tg_chat_id === bm.tg_chat_id && b.auditId === bm.auditId))
    );
  }

  public readonly isLinkCopied = signal<boolean>(false);

  public copyShareLink(): void {
    const url = window.location.href;
    navigator.clipboard?.writeText(url).then(() => {
      this.isLinkCopied.set(true);
      setTimeout(() => this.isLinkCopied.set(false), 2000);
    });
  }

  public editRoomBookmark(bm: IAuditRoomBookmark, event: Event): void {
    event.stopPropagation();
    const newLabel = prompt('Новое название страницы в избранном:', bm.label);
    if (newLabel === null || !newLabel.trim()) return;

    this.roomBookmarks.update((prev) =>
      prev.map((item) =>
        item.tg_chat_id === bm.tg_chat_id ? { ...item, label: newLabel.trim() } : item
      )
    );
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
