import { Component, OnInit, OnDestroy, inject, input, signal, computed, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuditorTodoSocketService } from '~/services/auditor-todo-socket.service';
import {
  ITodo,
  ETodoStatus,
  TODO_STATUS_LABELS,
} from '../auditor-todo.types';
import { AutoResizeDirective } from '~/shared/directives/auto-resize.directive';

@Component({
  selector: 'app-auditor-todo-view',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, AutoResizeDirective],
  templateUrl: './auditor-todo-view.html',
})
export class AuditorTodoViewComponent implements OnInit, OnDestroy {
  public readonly todoService = inject(AuditorTodoSocketService);
  public readonly tg_chat_id = input.required<string>();

  public readonly ETodoStatus = ETodoStatus;
  public readonly statusLabels = TODO_STATUS_LABELS;
  public readonly allStatuses = Object.values(ETodoStatus);

  // Фильтры
  public readonly searchQuery = signal<string>(''); // <--- НОВОЕ
  public readonly selectedNamespace = signal<string | null>(null);
  public readonly selectedStatus = signal<ETodoStatus | null>(null);
  public readonly hideDone = signal<boolean>(false);

  constructor() {
    effect(() => {
      const chatId = this.tg_chat_id();
      if (chatId) {
        this.todoService.connectToRoom(chatId);
      }
    });

    // Автоскролл наверх при возникновении ошибки сокета (если не открыта модалка)
    // effect(() => {
    //   const err = this.todoService.errorMessage();
    //   if (err && !this.isCreateModalOpen() && !this.editingTodo()) {
    //     window.scrollTo({ top: 0, behavior: 'smooth' });
    //   }
    // });
  }

  // Отфильтрованный и отсортированный список
  public readonly filteredTodos = computed<ITodo[]>(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const ns = this.selectedNamespace();
    const status = this.selectedStatus();
    const skipDone = this.hideDone();

    return this.todoService
      .todos()
      .filter((t) => {
        if (ns && t.namespace !== ns) return false;
        if (status && t.status !== status) return false;
        if (skipDone && t.status === ETodoStatus.IS_DONE) return false;

        if (query) {
          const matchLabel = t.label.toLowerCase().includes(query);
          const matchDesc = (t.description || t.descr || '').toLowerCase().includes(query);
          const matchNs = (t.namespace || '').toLowerCase().includes(query);
          if (!matchLabel && !matchDesc && !matchNs) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (b.priority !== a.priority) return b.priority - a.priority;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  });

  // Модалка создания
  public readonly isCreateModalOpen = signal(false);
  public readonly createNamespace = signal(''); // Переводим в сигнал для мгновенной фильтрации
  public readonly isCreateNsDropdownOpen = signal(false);
  public createLabel = '';
  public createPriority = 3;

  // Модалка редактирования
  public readonly editingTodo = signal<ITodo | null>(null);
  public readonly editNamespace = signal(''); // Переводим в сигнал для мгновенной фильтрации
  public readonly isEditNsDropdownOpen = signal(false);
  public editLabel = '';
  public editDescription = '';
  public editPriority = 3;
  public editStatus: ETodoStatus = ETodoStatus.NO_STATUS;

  // Отфильтрованные подсказки для модалки создания
  public readonly filteredCreateNamespaces = computed(() => {
    const q = this.createNamespace().trim().toLowerCase();
    const all = this.todoService.namespaces();
    return q ? all.filter((ns) => ns.toLowerCase().includes(q)) : all;
  });

  // Отфильтрованные подсказки для модалки редактирования
  public readonly filteredEditNamespaces = computed(() => {
    const q = this.editNamespace().trim().toLowerCase();
    const all = this.todoService.namespaces();
    return q ? all.filter((ns) => ns.toLowerCase().includes(q)) : all;
  });

  // Проверка, является ли введённая категория абсолютно новой
  public isNewNamespace(value: string): boolean {
    const trimmed = value.trim().toLowerCase();
    if (!trimmed) return false;
    return !this.todoService.namespaces().some((ns) => ns.toLowerCase() === trimmed);
  }

  ngOnInit(): void {
    this.todoService.connectToRoom(this.tg_chat_id());
  }

  ngOnDestroy(): void {
    this.todoService.disconnect();
  }

  public goToPage(page: number): void {
    this.todoService.requestPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  public changeStatus(todo: ITodo, newStatus: ETodoStatus): void {
    this.todoService.updateTodo(todo, { status: newStatus });
  }

  public changePriority(todo: ITodo, newPriority: number): void {
    if (todo.priority === newPriority) return;
    this.todoService.updateTodo(todo, { priority: newPriority });
  }

  public deleteTodo(todo: ITodo): void {
    if (!confirm(`Удалить задачу "${todo.label}"?`)) return;
    this.todoService.removeTodo(todo.id, todo.namespace);
  }

  // Создание
  public openCreateModal(): void {
    this.createNamespace.set(this.selectedNamespace() || this.todoService.namespaces()[0] || 'general');
    this.isCreateNsDropdownOpen.set(false);
    this.createLabel = '';
    this.createPriority = 3;
    this.isCreateModalOpen.set(true);
  }

  public closeCreateModal(): void {
    this.isCreateModalOpen.set(false);
  }

  public submitCreateTodo(): void {
    if (!this.createLabel.trim() || !this.createNamespace().trim()) return;
    this.todoService.addTodo(this.createLabel, this.createNamespace(), this.createPriority);
    this.closeCreateModal();
  }
  // Редактирование
  public openEditModal(todo: ITodo): void {
    this.editingTodo.set(todo);
    this.editNamespace.set(todo.namespace);
    this.isEditNsDropdownOpen.set(false);
    this.editLabel = todo.label;
    this.editDescription = todo.description || todo.descr || '';
    this.editPriority = todo.priority || 1;
    this.editStatus = todo.status;
  }
  public closeEditModal(): void {
    this.editingTodo.set(null);
  }
  public submitEditTodo(): void {
    const target = this.editingTodo();
    if (!target || !this.editLabel.trim() || !this.editNamespace().trim()) return;
    this.todoService.updateTodo(target, {
      namespace: this.editNamespace(),
      label: this.editLabel,
      description: this.editDescription,
      priority: this.editPriority,
      status: this.editStatus,
    });
    this.closeEditModal();
  }
  public getStatusDot(status: ETodoStatus): string {
    switch (status) {
      case ETodoStatus.DANGER:
        return '🔴';
      case ETodoStatus.WARNING:
        return '🟡';
      case ETodoStatus.INFO:
        return '🔵';
      case ETodoStatus.SUCCESS:
      case ETodoStatus.IS_DONE:
        return '🟢';
      default:
        return '⚪';
    }
  }

  public getStatusBadgeClass(status: ETodoStatus): string {
    switch (status) {
      case ETodoStatus.DANGER:
        return 'bg-red-950/60 border-red-700/70 text-red-300 hover:border-red-500';
      case ETodoStatus.WARNING:
        return 'bg-amber-950/60 border-amber-700/70 text-amber-300 hover:border-amber-500';
      case ETodoStatus.INFO:
        return 'bg-blue-950/60 border-blue-700/70 text-blue-300 hover:border-blue-500';
      case ETodoStatus.SUCCESS:
      case ETodoStatus.IS_DONE:
        return 'bg-emerald-950/60 border-emerald-700/70 text-emerald-300 hover:border-emerald-500';
      default:
        return 'bg-neutral-900 border-neutral-700/80 text-neutral-200 hover:border-neutral-500';
    }
  }

  public selectNamespaceAndScroll(ns: string | null): void {
    const nextValue = this.selectedNamespace() === ns ? null : ns;
    this.selectedNamespace.set(nextValue);

    // Плавный скролл страницы к началу списка
    window.scrollTo({ top: 0, behavior: 'smooth' });

    setTimeout(() => {
      const targetId = nextValue ? `ns-chip-${nextValue}` : 'ns-chip-all';
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({
          behavior: 'smooth',
          inline: 'center',
          block: 'nearest',
        });
      }
    }, 30);
  }

}
