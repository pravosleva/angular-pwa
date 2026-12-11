import { Component, OnDestroy, inject, input, signal, computed, effect } from '@angular/core';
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

  // Параметры маршрута (withComponentInputBinding)
  public readonly tg_chat_id = input.required<string>();
  public readonly audit = input<string | null>(null); // query-параметр ?audit=ID

  public readonly EJobStatus = EJobStatus;
  public readonly ESubjobStatus = ESubjobStatus;

  public readonly selectedAuditId = signal<string | null>(null);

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

  constructor() {
    // 1. Подключение к комнате при смене tg_chat_id
    effect(() => {
      const chatId = this.tg_chat_id();
      if (chatId) {
        this.socketService.connectToRoom(chatId);
      }
    });

    // 2. Автовыбор аудита, если пришли по ссылке с ?audit=ID
    effect(() => {
      const queryAuditId = this.audit();
      this.selectedAuditId.set(queryAuditId || null);
    }, { allowSignalWrites: true });

    // 3. Автосохранение обоих списков в localStorage
    effect(() => {
      localStorage.setItem(ROOM_BOOKMARKS_KEY, JSON.stringify(this.roomBookmarks()));
    });

    effect(() => {
      localStorage.setItem(ITEM_BOOKMARKS_KEY, JSON.stringify(this.itemBookmarks()));
    });
  }

  ngOnDestroy(): void {
    this.socketService.disconnect();
  }

  public selectAudit(id: string | null): void {
    this.selectedAuditId.set(id);
    // Синхронизируем ?audit= в URL без перезагрузки страницы
    this.router.navigate([], {
      queryParams: { audit: id || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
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
}
