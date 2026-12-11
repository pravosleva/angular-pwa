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
  template: `
    <div class="min-h-screen bg-neutral-950 font-sans text-neutral-100 px-0 py-4 md:p-8">
      <div class="max-w-4xl mx-auto space-y-5 md:space-y-6">

        <!-- Верхняя навигация -->
        <div class="flex items-center justify-between gap-2 px-4 md:px-0">
          <a routerLink="/"
            class="text-xs font-mono text-neutral-400 hover:text-emerald-400 transition-colors">
            ← Hub
          </a>

          <div class="flex items-center gap-2">
            <a [routerLink]="['/auditor-todo', tg_chat_id()]"
              class="px-2.5 py-1 bg-amber-950/30 hover:bg-amber-950/60 border border-amber-800/40 rounded-full text-[10px] font-mono text-amber-400 transition-colors">
              ⚡ Todo
            </a>

            <a [routerLink]="['/audit-list', tg_chat_id(), 'public']"
              class="px-2.5 py-1 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-full text-[10px] font-mono text-neutral-300 transition-colors">
              📋 Public
            </a>

            <div class="flex items-center gap-1.5 bg-neutral-900 border border-neutral-800 px-2.5 py-1 rounded-full">
              <span class="w-2 h-2 rounded-full"
                [ngClass]="socketService.isConnected() ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'">
              </span>
              <span class="text-[10px] font-mono text-neutral-300 hidden sm:inline">
                #{{ tg_chat_id() }}
              </span>
            </div>
          </div>
        </div>

        <!-- Шапка раздела + кнопка создания -->
        <div class="bg-neutral-900 border-y md:border border-neutral-800 rounded-none md:rounded-2xl p-4 md:p-6 shadow-xl flex items-center justify-between gap-4">
          <div>
            <div class="text-[9px] font-mono bg-emerald-950/50 border border-emerald-800/50 text-emerald-400 px-2 py-0.5 rounded-md inline-block uppercase tracking-wider font-bold mb-1">
              🛡️ Управление аудитами
            </div>
            <h2 class="text-lg md:text-xl font-bold tracking-tight text-neutral-100">
              AuditList
              <span class="text-xs font-mono font-normal text-neutral-400 ml-1">
                ({{ socketService.completedAuditsCount() }}/{{ socketService.audits().length }})
              </span>
            </h2>
          </div>

          <button (click)="openCreateModal()" [disabled]="!socketService.isConnected()"
            class="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500 font-bold rounded-xl text-xs uppercase font-mono tracking-wider transition-all active:scale-95 shrink-0 text-white">
            + Аудит
          </button>
        </div>

        <!-- Ошибка сокета -->
        @if (socketService.errorMessage(); as err) {
        <div class="p-3 bg-red-950/40 border-y md:border border-red-900/50 rounded-none md:rounded-xl text-xs text-red-400 font-mono flex justify-between items-center px-4">
          <span>⚠️ {{ err }}</span>
          <button (click)="socketService.errorMessage.set(null)" class="text-red-400 font-bold ml-2">✕</button>
        </div>
        }

        @if (socketService.isLoading()) {
        <div class="p-6 bg-neutral-900 border-y md:border border-neutral-800 rounded-none md:rounded-2xl text-center text-sm font-mono text-emerald-400 animate-pulse">
          📡 Подключение к комнате #{{ tg_chat_id() }}...
        </div>
        } @else {

        <!-- Основная сетка: Список + Детали -->
        <div class="grid grid-cols-1 md:grid-cols-[320px_1fr] gap-5 items-start">

          <!-- Левая колонка: Список аудитов -->
          <div class="space-y-2.5" [class.hidden]="selectedAudit()" [class.md:block]="selectedAudit()">
            <!-- Строка поиска -->
            <div class="px-4 md:px-0">
              <div class="relative">
                <input type="text"
                  [value]="searchQuery()"
                  (input)="searchQuery.set($any($event.target).value)"
                  placeholder="Поиск по аудитам и задачам..."
                  class="w-full bg-neutral-900 border border-neutral-800 focus:border-emerald-500 rounded-xl pl-8 pr-8 py-2 text-xs font-mono text-white placeholder:text-neutral-500 focus:outline-none transition-colors" />
                <span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-500 text-xs">🔍</span>
                @if (searchQuery()) {
                <button (click)="searchQuery.set('')"
                  class="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white text-xs font-mono">
                  ✕
                </button>
                }
              </div>
            </div>

            <div class="px-4 md:px-1 text-[10px] font-mono uppercase text-neutral-400 tracking-wider">
              Список аудитов ({{ sortedAudits().length }})
            </div>

            @for (audit of sortedAudits(); track audit.id) {
              @let progress = socketService.getAuditProgress(audit);
              @let isSelected = selectedAuditId() === audit.id;
              @let isJustReturned = lastViewedAuditId() === audit.id;
              @let isFav = isAuditBookmarked(audit.id);

              <div [id]="'audit-card-' + audit.id" (click)="selectAudit(audit.id)"
                class="p-4 border-y md:border rounded-none md:rounded-2xl cursor-pointer transition-all duration-500 active:scale-[0.99] space-y-3"
                [ngClass]="{
                  'bg-neutral-900/90 border-emerald-500/60 ring-1 ring-emerald-500/20': isSelected,
                  'bg-emerald-950/20 border-emerald-500/50 ring-2 ring-emerald-500/30': !isSelected && isJustReturned,
                  'bg-neutral-900 border-neutral-800 hover:border-neutral-700': !isSelected && !isJustReturned
                }">

                <div class="flex justify-between items-start gap-2">
                  <div class="min-w-0 flex-1">
                    <h3 class="text-sm font-bold text-neutral-100 truncate">{{ audit.name }}</h3>
                    @if (audit.description) {
                    <p class="text-xs text-neutral-400 line-clamp-2 mt-0.5">{{ audit.description }}</p>
                    }
                  </div>

                  <div class="flex items-center gap-1.5 shrink-0">
                    <span class="text-xs font-mono font-bold px-2 py-0.5 rounded-lg bg-neutral-950 border border-neutral-800"
                      [ngClass]="progress === 100 ? 'text-emerald-400' : 'text-neutral-300'">
                      {{ progress }}%
                    </span>

                    <!-- Звезда избранного (поднимает аудит в топ списка) -->
                    <button (click)="toggleAuditBookmark(audit, $event)"
                      [title]="isFav ? 'Убрать из избранного' : 'В избранное'"
                      class="w-7 h-7 rounded-lg border flex items-center justify-center text-xs transition-all active:scale-90"
                      [ngClass]="isFav
                        ? 'bg-amber-950/50 border-amber-500/50 text-amber-400'
                        : 'bg-neutral-950 border-neutral-800 text-neutral-500 hover:text-amber-300'">
                      ★
                    </button>
                  </div>
                </div>

                <div class="w-full h-1.5 bg-neutral-950 rounded-full overflow-hidden border border-neutral-800">
                  <div class="h-full transition-all duration-300 rounded-full"
                    [style.width.%]="progress"
                    [ngClass]="progress === 100 ? 'bg-emerald-500' : 'bg-blue-500'">
                  </div>
                </div>

                <div class="flex items-center justify-between text-[10px] font-mono text-neutral-500">
                  <span>Задач: {{ audit.jobs.length }}</span>
                  <span class="text-neutral-400">Открыть →</span>
                </div>
              </div>
            } @empty {
              <div class="p-8 bg-neutral-900 border-y md:border border-neutral-800 border-dashed rounded-none md:rounded-2xl text-center text-xs font-mono text-neutral-500">
                Список аудитов пуст. Нажмите «+ Аудит», чтобы начать.
              </div>
            }
          </div>

          <!-- Правая колонка: Редактирование выбранного аудита -->
          @if (selectedAudit(); as audit) {
          <div class="bg-neutral-900 border-y md:border border-neutral-800 rounded-none md:rounded-2xl p-4 md:p-6 shadow-xl space-y-5">

            <!-- Верхняя панель деталей -->
            <div class="flex items-center justify-between border-b border-neutral-800 pb-3 gap-2">
              <button (click)="selectAudit(null)"
                class="md:hidden text-xs font-mono text-emerald-400 hover:text-emerald-300">
                ← К списку
              </button>

              <div class="flex items-center gap-1.5 ml-auto">
                <button (click)="openEditModal(audit)" title="Редактировать заголовок"
                  class="p-1.5 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-neutral-400 hover:text-emerald-400 rounded-lg text-xs font-mono transition-colors">
                  ✏️
                </button>
                <button (click)="deleteAudit(audit)" title="Удалить аудит"
                  class="p-1.5 bg-neutral-950 hover:bg-red-950/40 border border-neutral-800 hover:border-red-900/50 text-neutral-400 hover:text-red-400 rounded-lg text-xs font-mono transition-colors">
                  🗑️
                </button>
              </div>
            </div>

            <!-- Заголовок и описание -->
            <div>
              <h3 class="text-base md:text-lg font-bold text-neutral-100">{{ audit.name }}</h3>
              @if (audit.description) {
              <p class="text-xs text-neutral-400 mt-1">{{ audit.description }}</p>
              }
            </div>

            <!-- Блок комментария аудита (auto-grow без внутреннего скролла) -->
            <div class="space-y-1.5">
              <div class="flex items-center justify-between">
                <label class="text-[10px] font-mono uppercase text-neutral-400">Заметка по аудиту:</label>
                @if (isCommentDirty()) {
                <button (click)="saveComment(audit.id)"
                  class="text-[10px] font-mono font-bold text-emerald-400 hover:text-emerald-300 bg-emerald-950/40 border border-emerald-800/50 px-2.5 py-1 rounded-lg transition-colors">
                  Сохранить заметку ✓
                </button>
                }
              </div>
              <textarea
                #commentBox
                appAutoResize
                [rows]="commentDraft() ? 4 : 2"
                [ngModel]="commentDraft()"
                (ngModelChange)="commentDraft.set($event); autoResizeTextarea(commentBox)"
                placeholder="Добавить общий комментарий или заметку..."
                style="field-sizing: content;"
                class="w-full min-h-[56px] max-h-64 bg-neutral-950 border border-neutral-800 p-3 rounded-xl text-xs sm:text-sm leading-relaxed focus:outline-none focus:border-emerald-500 font-mono text-white resize-none overflow-y-auto"></textarea>
            </div>

            <!-- Форма быстрого добавления новой задачи (Job) -->
            <div class="flex gap-2">
              <input type="text"
                [(ngModel)]="newJobName"
                (keyup.enter)="submitNewJob(audit.id)"
                placeholder="Новая задача в чек-лист..."
                class="flex-1 bg-neutral-950 border border-neutral-800 px-3 py-2 rounded-xl text-xs focus:outline-none focus:border-emerald-500 font-mono text-white" />
              <button (click)="submitNewJob(audit.id)" [disabled]="!newJobName.trim()"
                class="px-3 py-2 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40 rounded-xl text-xs font-mono font-bold text-emerald-400 transition-colors shrink-0">
                + Задача
              </button>
            </div>

                        <!-- Список задач (Jobs) -->
            <div class="space-y-2.5 pt-1">
              <div class="text-[10px] font-mono uppercase text-neutral-400">
                Чек-лист работ ({{ audit.jobs.length }})
              </div>

              @for (job of audit.jobs; track job.id) {
              <div class="p-3.5 bg-neutral-950 border border-neutral-850 rounded-xl space-y-2.5">
                <div class="flex items-start justify-between gap-2">
                  <div (click)="socketService.toggleJobDone(audit.id, job.id)"
                    class="flex items-start gap-2.5 cursor-pointer select-none flex-1 min-w-0 group">
                    <span class="text-sm leading-none mt-0.5">
                      @switch (job.status) {
                        @case (EJobStatus.IS_DONE) { ✅ }
                        @case (EJobStatus.IS_NOT_AVAILABLE) { ⛔ }
                        @default { ⏳ }
                      }
                    </span>
                    <div class="min-w-0 flex-1">
                      <div class="text-xs font-bold transition-colors"
                        [ngClass]="job.status === EJobStatus.IS_DONE ? 'text-neutral-500 line-through' : 'text-neutral-200 group-hover:text-white'">
                        {{ job.name }}
                      </div>
                      @if (job.description) {
                      <div class="text-[11px] text-neutral-500 mt-0.5">{{ job.description }}</div>
                      }
                    </div>
                  </div>

                  <!-- Действия над задачей -->
                  @let isAddingSubjob = activeSubjobInputJobId() === job.id;
                  <div class="flex items-center gap-1.5 shrink-0">
                    <!-- Кнопка добавления подзадачи (меняется на крестик отмены, когда инпут открыт) -->
                    <button (click)="toggleSubjobInput(job.id)"
                      [title]="isAddingSubjob ? 'Отменить добавление' : 'Добавить подзадачу'"
                      class="h-8 px-2.5 border rounded-xl text-xs font-mono font-bold transition-all active:scale-95 flex items-center justify-center"
                      [ngClass]="isAddingSubjob
                        ? 'bg-neutral-800 border-neutral-600 text-neutral-200'
                        : 'bg-neutral-900 hover:bg-neutral-800 border-neutral-800 text-neutral-300 hover:text-emerald-400'">
                      {{ isAddingSubjob ? '✕' : '+п/з' }}
                    </button>

                    <!-- Кнопка удаления задачи (иконка урны) -->
                    <button (click)="deleteJob(audit.id, job.id, job.name)"
                      title="Удалить задачу"
                      class="w-8 h-8 bg-neutral-900 hover:bg-red-950/40 border border-neutral-800 hover:border-red-900/50 rounded-xl text-sm transition-all active:scale-95 flex items-center justify-center">
                      🗑️
                    </button>
                  </div>
                </div>

                <!-- Инпут добавления подзадачи -->
                @if (activeSubjobInputJobId() === job.id) {
                <div class="pl-6 flex gap-1.5">
                  <input type="text"
                    [(ngModel)]="newSubjobName"
                    (keyup.enter)="submitNewSubjob(audit.id, job.id)"
                    placeholder="Название подзадачи..."
                    class="flex-1 bg-neutral-900 border border-neutral-800 px-2.5 py-1.5 rounded-lg text-[11px] focus:outline-none focus:border-emerald-500 font-mono text-white" />
                  <button (click)="submitNewSubjob(audit.id, job.id)" [disabled]="!newSubjobName.trim()"
                    class="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 rounded-lg text-[10px] font-mono font-bold text-white">
                    ОК
                  </button>
                </div>
                }

                <!-- Подзадачи (Subjobs) -->
                @if (job.subjobs && job.subjobs.length > 0) {
                <div class="pl-4 sm:pl-6 space-y-1.5 border-l-2 border-neutral-800 ml-1.5 pt-1">
                  @for (sub of job.subjobs; track sub.id) {
                  @let isSubDone = sub.status === ESubjobStatus.IS_DONE;
                  <div (click)="socketService.toggleSubjobDone(audit.id, job.id, sub.id)"
                    class="flex items-start gap-2.5 text-xs sm:text-sm font-mono py-1.5 px-2.5 -mx-2 rounded-xl hover:bg-neutral-900/90 active:bg-neutral-900 cursor-pointer select-none group transition-colors">

                    <!-- Кастомный чекбокс -->
                    <span
                      class="w-4 h-4 mt-[2px] rounded-[5px] border flex items-center justify-center shrink-0 transition-all"
                      [ngClass]="isSubDone
                        ? 'bg-emerald-600 border-emerald-500 text-white shadow-sm'
                        : 'bg-neutral-900 border-neutral-700 group-hover:border-emerald-500/60'">
                      @if (isSubDone) {
                      <svg class="w-3 h-3 stroke-[3]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                      }
                    </span>

                    <span class="leading-snug transition-colors"
                      [ngClass]="isSubDone ? 'text-neutral-500 line-through' : 'text-neutral-200 group-hover:text-white'">
                      {{ sub.name }}
                    </span>
                  </div>
                  }
                </div>
                }

              </div>
              } @empty {
              <p class="text-xs font-mono text-neutral-500 text-center py-4">В этом аудите пока нет задач</p>
              }
            </div>
          </div>
          } @else {
          <div class="hidden md:flex flex-col items-center justify-center p-12 bg-neutral-900 border border-neutral-800 border-dashed rounded-2xl text-center text-neutral-500 font-mono text-xs">
            ← Выберите аудит из списка слева для управления задачами
          </div>
          }

        </div>
        }
      </div>
    </div>

    <!-- Модальное окно СОЗДАНИЯ аудита -->
    @if (isCreateModalOpen()) {
    <div class="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in">
      <div class="absolute inset-0 bg-neutral-950/80 backdrop-blur-sm" (click)="closeCreateModal()"></div>

      <div class="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 md:p-6 w-full max-w-md shadow-2xl relative z-10 space-y-4">
        <div class="flex justify-between items-center border-b border-neutral-800 pb-3">
          <h3 class="text-base font-bold text-neutral-100 font-mono uppercase">Новый аудит</h3>
          <button (click)="closeCreateModal()" class="text-neutral-500 hover:text-neutral-300 font-mono text-xs">✕</button>
        </div>

        <div class="space-y-4">
          <div class="flex flex-col gap-1">
            <label class="text-[10px] font-mono uppercase text-neutral-400">Название:</label>
            <input type="text" [(ngModel)]="createName" placeholder="Например: АТ Г 12 мес 2026"
              class="bg-neutral-950 border border-neutral-800 p-2.5 rounded-xl text-sm focus:outline-none focus:border-emerald-500 text-white" />
          </div>

          <div class="flex flex-col gap-1">
            <label class="text-[10px] font-mono uppercase text-neutral-400">Описание / Руководитель:</label>
            <input type="text" [(ngModel)]="createDesc" placeholder="Например: Группа: Воробьев А."
              class="bg-neutral-950 border border-neutral-800 p-2.5 rounded-xl text-sm focus:outline-none focus:border-emerald-500 text-white" />
          </div>

          <label class="flex items-center gap-2.5 bg-neutral-950 border border-neutral-800 p-3 rounded-xl cursor-pointer select-none">
            <input type="checkbox" [(ngModel)]="useStandardTemplate"
              class="rounded border-neutral-700 bg-neutral-900 text-emerald-500 focus:ring-emerald-500 w-4 h-4" />
            <span class="text-xs font-mono text-neutral-300">Загрузить стандартный шаблон работ</span>
          </label>

          <div class="grid grid-cols-2 gap-3 pt-2">
            <button (click)="closeCreateModal()"
              class="p-3 border border-neutral-800 hover:bg-neutral-850 font-bold rounded-xl text-xs uppercase tracking-wider font-mono transition-colors">
              Отмена
            </button>
            <button (click)="submitCreateAudit()" [disabled]="!createName.trim() || isCreating()"
              class="p-3 bg-emerald-600 hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500 font-bold rounded-xl text-xs uppercase tracking-wider font-mono transition-all text-white">
              {{ isCreating() ? 'Создание...' : 'Создать' }}
            </button>
          </div>
        </div>
      </div>
    </div>
    }

    <!-- Модальное окно РЕДАКТИРОВАНИЯ аудита -->
    @if (isEditModalOpen()) {
    <div class="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in">
      <div class="absolute inset-0 bg-neutral-950/80 backdrop-blur-sm" (click)="closeEditModal()"></div>

      <div class="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 md:p-6 w-full max-w-md shadow-2xl relative z-10 space-y-4">
        <div class="flex justify-between items-center border-b border-neutral-800 pb-3">
          <h3 class="text-base font-bold text-neutral-100 font-mono uppercase">Редактировать аудит</h3>
          <button (click)="closeEditModal()" class="text-neutral-500 hover:text-neutral-300 font-mono text-xs">✕</button>
        </div>

        <div class="space-y-4">
          <div class="flex flex-col gap-1">
            <label class="text-[10px] font-mono uppercase text-neutral-400">Название:</label>
            <input type="text" [(ngModel)]="editName"
              class="bg-neutral-950 border border-neutral-800 p-2.5 rounded-xl text-sm focus:outline-none focus:border-emerald-500 text-white" />
          </div>

          <div class="flex flex-col gap-1">
            <label class="text-[10px] font-mono uppercase text-neutral-400">Описание:</label>
            <input type="text" [(ngModel)]="editDesc"
              class="bg-neutral-950 border border-neutral-800 p-2.5 rounded-xl text-sm focus:outline-none focus:border-emerald-500 text-white" />
          </div>

          <div class="grid grid-cols-2 gap-3 pt-2">
            <button (click)="closeEditModal()"
              class="p-3 border border-neutral-800 hover:bg-neutral-850 font-bold rounded-xl text-xs uppercase tracking-wider font-mono transition-colors">
              Закрыть
            </button>
            <button (click)="submitEditAudit()" [disabled]="!editName.trim()"
              class="p-3 bg-emerald-600 hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500 font-bold rounded-xl text-xs uppercase tracking-wider font-mono transition-all text-white">
              Сохранить
            </button>
          </div>
        </div>
      </div>
    </div>
    }
  `,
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
