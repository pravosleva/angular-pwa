import { Injectable, inject, signal, computed } from '@angular/core';
import { io, Socket } from 'socket.io-client';
import { API_BASE_URL } from '../core/config/api.token';
import {
  ITodo,
  ITodoItem,
  ITodoPaginationMeta,
  ETodoStatus,
  ETodoSocketIncoming,
  ETodoSocketOutgoing,
} from '../pages/auditor-todo/auditor-todo.types';

@Injectable({
  providedIn: 'root',
})
export class AuditorTodoSocketService {
  private readonly baseUrl = inject(API_BASE_URL);
  private socket: Socket | null = null;
  private currentRoom: number | null = null;

  public readonly isConnected = signal<boolean>(false);
  public readonly isLoading = signal<boolean>(false);
  public readonly isInitialized = signal<boolean>(false); // <--- НОВОЕ: флаг первой загрузки
  public readonly isPageLoading = signal<boolean>(false); // <--- НОВОЕ: загрузка при смене страницы
  public readonly todos = signal<ITodo[]>([]);
  public readonly meta = signal<ITodoPaginationMeta | null>(null);
  public readonly errorMessage = signal<string | null>(null);

  // Уникальный отсортированный список неймспейсов из текущих задач
  public readonly namespaces = computed<string[]>(() => {
    const set = new Set<string>();
    this.todos().forEach((t) => {
      if (t.namespace) set.add(t.namespace);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  });

  public connectToRoom(tgChatId: string): void {
    const room = Number(tgChatId);
    if (!room || Number.isNaN(room)) {
      this.errorMessage.set('Некорректный ID комнаты');
      return;
    }

    if (this.socket?.connected && this.currentRoom === room) {
      return;
    }

    this.disconnect();
    this.currentRoom = room;
    this.isLoading.set(true);
    this.isInitialized.set(false); // <--- Сбрасываем при новом подключении
    this.errorMessage.set(null);

    this.socket = io(this.baseUrl, {
      reconnection: true,
      transports: ['websocket', 'polling'],
    });

    this.socket.on('connect', () => {
      this.isConnected.set(true);
      this.errorMessage.set(null);
      this.socket?.emit(
        ETodoSocketIncoming.CLIENT_CONNECT_TO_ROOM,
        { room },
        (res: {
          ok: boolean;
          message?: string;
          data?: {
            strapiTodos?: ITodo[];
            strapiTodosMeta?: ITodoPaginationMeta;
          };
        }) => {
          this.isLoading.set(false);
          this.isInitialized.set(true); // <--- Ставим true только здесь, когда данные реально пришли
          if (res?.ok && res.data) {
            this.todos.set(res.data.strapiTodos || []);
            this.meta.set(res.data.strapiTodosMeta || null);
          } else {
            this.errorMessage.set(res?.message || 'Ошибка инициализации комнаты');
          }
        }
      );
    });

    this.socket.on('disconnect', () => {
      this.isConnected.set(false);
    });

    this.socket.io.on('reconnect_attempt', (attempt: number) => {
      if (!document.hidden && attempt >= 3) {
        this.errorMessage.set(`Потеряна связь. Попытка переподключения (${attempt})...`);
      }
    });

    this.socket.on('connect_error', () => {
      this.isConnected.set(false);
      // НЕ ставим здесь isInitialized.set(true) и isLoading.set(false),
      // пока сокет сам пытается подключиться!
      if (!document.hidden && !this.socket?.active) {
        this.isLoading.set(false);
        this.isInitialized.set(true);
        this.errorMessage.set('Ошибка подключения к сокет-серверу');
      }
    });

    this.socket.on(
      ETodoSocketOutgoing.REPLACE_ALL,
      (data: { strapiTodos?: ITodo[]; strapiTodosMeta?: ITodoPaginationMeta }) => {
        this.isPageLoading.set(false); // <--- Страница загружена
        if (Array.isArray(data?.strapiTodos)) {
          this.todos.set(data.strapiTodos);
        }
        if (data?.strapiTodosMeta !== undefined) {
          this.meta.set(data.strapiTodosMeta);
        }
      }
    );

    this.socket.on(ETodoSocketOutgoing.ITEM_ADDED, (data: { newTodo?: ITodo }) => {
      if (data?.newTodo) {
        const added = data.newTodo;
        const alreadyExists = this.todos().some((t) => t.id === added.id);

        this.todos.update((prev) => [added, ...prev.filter((t) => t.id !== added.id)]);

        if (!alreadyExists) {
          this.meta.update((m) =>
            m
              ? {
                  ...m,
                  pagination: {
                    ...m.pagination,
                    total: m.pagination.total + 1,
                  },
                }
              : null
          );
        }
      }
    });

    this.socket.on(ETodoSocketOutgoing.ITEM_UPDATED, (data: { updatedTodo?: ITodo }) => {
      if (data?.updatedTodo) {
        const updated = data.updatedTodo;
        this.todos.update((prev) =>
          prev.map((t) => (t.id === updated.id ? updated : t))
        );
      }
    });

    this.socket.on(ETodoSocketOutgoing.ITEM_REMOVED, (data: { removedTodoId?: number }) => {
      if (typeof data?.removedTodoId === 'number') {
        const existedLocally = this.todos().some((t) => t.id === data.removedTodoId);
        this.todos.update((prev) => prev.filter((t) => t.id !== data.removedTodoId));

        if (existedLocally) {
          this.meta.update((m) =>
            m
              ? {
                  ...m,
                  pagination: {
                    ...m.pagination,
                    total: Math.max(0, m.pagination.total - 1),
                  },
                }
              : null
          );
        }

        this.handleEmptyPageFallback(); // <--- Если страница опустела, уходим на page - 1
      }
    });

    this.socket.on(ETodoSocketOutgoing.ERR_MESSAGE, (data: { message?: string }) => {
      if (data?.message) {
        this.errorMessage.set(data.message);
      }
    });
  }

  public disconnect(): void {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.currentRoom = null;
    this.isConnected.set(false);
    this.isInitialized.set(false);
    this.isPageLoading.set(false); // <--- Добавить сброс индикатора страницы
    this.todos.set([]);
    this.meta.set(null);
  }

  public requestPage(page: number): void {
    if (!this.socket || !this.currentRoom || page < 1) return;
    this.isPageLoading.set(true);
    this.socket.emit(ETodoSocketIncoming.REQUEST_PAGE, {
      room: this.currentRoom,
      page,
    });
  }

  public addTodo(label: string, namespace: string, priority: number): void {
    if (!this.socket || !this.currentRoom || !label.trim() || !namespace.trim()) return;
    this.socket.emit(ETodoSocketIncoming.ADD_TODO_ITEM, {
      room: this.currentRoom,
      namespace: namespace.trim(),
      todoItem: {
        label: label.trim(),
        descr: '',
        status: ETodoStatus.NO_STATUS,
        priority: Math.max(1, Math.min(5, priority || 1)),
      },
    });
  }

  public updateTodo(todo: ITodo, patch: Partial<ITodoItem> & { namespace?: string }): void {
    if (!this.socket || !this.currentRoom) return;
    const targetNamespace = patch.namespace?.trim() || todo.namespace;
    const updatedLabel = (patch.label ?? todo.label).trim();
    const updatedDescription = (patch.description ?? todo.description ?? todo.descr ?? '').trim();
    const updatedStatus = patch.status ?? todo.status;
    const updatedPriority = patch.priority ?? todo.priority;

    // 1. Optimistic Update: мгновенно обновляем задачу в сигнале todos
    this.todos.update((prev) =>
      prev.map((item) => {
        if (item.id !== todo.id) return item;
        return {
          ...item,
          namespace: targetNamespace,
          label: updatedLabel,
          description: updatedDescription,
          descr: updatedDescription,
          status: updatedStatus,
          priority: updatedPriority,
        };
      })
    );

    // 2. Отправляем команду на сервер (при приходе s:todo-2023:todo-item-updated запись обновится актуальным ответом)
    this.socket.emit(ETodoSocketIncoming.UPDATE_TODO_ITEM, {
      room: this.currentRoom,
      namespace: targetNamespace,
      todoId: todo.id,
      newTodoItem: {
        label: updatedLabel,
        description: updatedDescription,
        status: updatedStatus,
        priority: updatedPriority,
      },
    });
  }

  public removeTodo(todoId: number, namespace: string): void {
    if (!this.socket || !this.currentRoom) return;

    const existedLocally = this.todos().some((t) => t.id === todoId);

    // 1. Optimistic Update: убираем карточку и уменьшаем общий счетчик total
    this.todos.update((prev) => prev.filter((t) => t.id !== todoId));

    if (existedLocally) {
      this.meta.update((m) =>
        m
          ? {
              ...m,
              pagination: {
                ...m.pagination,
                total: Math.max(0, m.pagination.total - 1),
              },
            }
          : null
      );
    }

    // 2. Отправляем команду удаления на сервер
    this.socket.emit(ETodoSocketIncoming.REMOVE_TODO_ITEM, {
      room: this.currentRoom,
      namespace,
      todoId,
    });

    // 3. Если удалили последнюю запись на странице > 1, сразу подгружаем предыдущую
    this.handleEmptyPageFallback();
  }

  private handleEmptyPageFallback(): void {
    const currentMeta = this.meta();
    if (!currentMeta) return;

    const currentPage = currentMeta.pagination.page;
    // Если текущая страница > 1 и на ней не осталось ни одной задачи — запрашиваем предыдущую
    if (this.todos().length === 0 && currentPage > 1) {
      this.requestPage(currentPage - 1);
    }
  }

}
