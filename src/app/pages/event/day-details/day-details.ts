import { Component, signal, computed, inject, OnInit, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IEventTemplate, IEventLog } from '../interfaces';

@Component({
  selector: 'app-event-day-details',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
    template: `
    <!-- 1. Внешний контейнер: убираем горизонтальный padding на мобилках (px-0 py-4 md:p-8) -->
    <div class="min-h-screen bg-neutral-950 font-sans text-neutral-100 px-0 py-4 md:p-8">
      <div class="max-w-xl mx-auto space-y-5 md:space-y-6">

        <!-- 2. Навигация: оставляем боковые отступы на мобилках -->
        <div class="flex items-center justify-between px-4 md:px-0">
          <a [routerLink]="['/event', tg_chat_id(), project_id()]" class="text-xs font-mono text-neutral-400 hover:text-purple-400 transition-colors">← Назад к календарю</a>
          <span class="text-xs font-mono text-purple-400 font-bold bg-neutral-900 px-3 py-1 border border-neutral-800 rounded-xl">{{ date() }}</span>
        </div>

        <!-- 3. Секция легенды и выбора событий: edge-to-edge на мобилках -->
        <div class="bg-neutral-900 border-y md:border border-neutral-800 rounded-none md:rounded-2xl p-4 md:p-6 shadow-xl space-y-4">
          <h3 class="text-sm font-bold tracking-tight text-neutral-200 font-mono uppercase">События в этот день</h3>

          <div class="space-y-2.5 md:space-y-3">
            @for (tpl of templates(); track tpl.id) {
              <div class="flex items-center justify-between gap-3 bg-neutral-950 border border-neutral-850 p-3.5 md:p-4 rounded-xl">
                <div class="flex items-center gap-3 min-w-0">
                  <!-- Цветной индикатор легенды -->
                  <div [style.backgroundColor]="tpl.color" class="w-4 h-4 shrink-0 rounded-full ring-2 ring-black/40"></div>
                  <div class="flex items-center flex-wrap gap-1.5 min-w-0">
                    <span class="text-sm font-bold text-neutral-200 truncate">{{ tpl.name }}</span>
                    @if (tpl.hasCycleCounter) {
                      <span class="text-[9px] font-mono text-purple-400 border border-purple-900/50 px-1.5 py-0.5 rounded bg-purple-950/20">Цикличное</span>
                    }
                  </div>
                </div>

                <!-- Кнопка включения/выключения события для этого дня -->
                <button (click)="toggleEvent(tpl.id)"
                        [class.bg-purple-600]="isEventLogged(tpl.id)"
                        [class.bg-neutral-800]="!isEventLogged(tpl.id)"
                        class="shrink-0 px-3 py-1.5 font-mono text-xs font-bold rounded-lg transition-all active:scale-95 text-white">
                  {{ isEventLogged(tpl.id) ? 'Отмечено ✓' : 'Добавить' }}
                </button>
              </div>
            } @empty {
              <p class="text-xs text-neutral-500 font-mono text-center py-4">Сначала создайте шаблоны событий на странице календаря.</p>
            }
          </div>
        </div>

        <!-- 4. Текстовые логи и комментарии: edge-to-edge на мобилках -->
        @if (dayLogs().length > 0) {
          <div class="bg-neutral-900 border-y md:border border-neutral-800 rounded-none md:rounded-2xl p-4 md:p-6 shadow-xl space-y-4">
            <h3 class="text-sm font-bold tracking-tight text-neutral-200 font-mono uppercase">Журнал комментариев (макс. 200 симв.)</h3>

            <div class="space-y-3 md:space-y-4">
              @for (log of dayLogs(); track log.id) {
                <div class="space-y-2 bg-neutral-950 p-3.5 md:p-4 border border-neutral-850 rounded-xl">
                  <div class="flex items-center gap-2">
                    <div [style.backgroundColor]="getTemplateColor(log.templateId)" class="w-2.5 h-2.5 shrink-0 rounded-full"></div>
                    <span class="text-xs font-bold font-mono text-neutral-300">{{ getTemplateName(log.templateId) }}</span>
                  </div>

                  <textarea
                    maxLength="200"
                    placeholder="Добавить примечание или симптомы..."
                    [ngModel]="log.comment || ''"
                    (ngModelChange)="updateComment(log.id, $event)"
                    class="w-full bg-neutral-900 border border-neutral-800 p-2.5 rounded-xl text-xs focus:outline-none focus:border-purple-500 font-mono text-white h-20 md:h-16 resize-none"
                  ></textarea>
                  <div class="text-[10px] text-neutral-500 font-mono text-right">
                    {{ (log.comment || '').length }}/200
                  </div>
                </div>
              }
            </div>
          </div>
        }

      </div>
    </div>
  `
})
export class DayDetailsComponent implements OnInit {
  public readonly tg_chat_id = input.required<string>();
  public readonly project_id = input.required<string>();
  public readonly date = input.required<string>(); // Юрл-параметр YYYY-MM-DD

  public readonly templates = signal<IEventTemplate[]>([]);
  public readonly allLogs = signal<IEventLog[]>([]);

  // Логи исключительно для текущего выбранного дня
  public readonly dayLogs = computed(() => {
    return this.allLogs().filter(l => l.dateStr === this.date());
  });

  ngOnInit(): void {
    this.templates.set(JSON.parse(localStorage.getItem(`event_tpls_${this.project_id()}`) || '[]'));

    const rawLogs: IEventLog[] = JSON.parse(localStorage.getItem(`event_logs_${this.project_id()}`) || '[]');
    // Дедупликация при загрузке: оставляем только по одной записи на пару (dateStr + templateId)
    const seenKeys = new Set<string>();
    const cleanLogs = rawLogs.filter(log => {
      const key = `${log.dateStr}_${log.templateId}`;
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });

    this.allLogs.set(cleanLogs);
    if (cleanLogs.length !== rawLogs.length) {
      this.save(); // Сразу перезаписываем очищенный массив в localStorage
    }
  }

  public isEventLogged(templateId: string): boolean {
    return this.dayLogs().some(l => l.templateId === templateId);
  }

  public toggleEvent(templateId: string): void {
    const currentDate = this.date();
    const hasLog = this.allLogs().some(
      l => l.dateStr === currentDate && l.templateId === templateId
    );

    if (hasLog) {
      // Удаляем ВСЕ записи для этой даты и шаблона (гарантированно вычищает даже старые дубли)
      this.allLogs.update(prev =>
        prev.filter(l => !(l.dateStr === currentDate && l.templateId === templateId))
      );
    } else {
      // Атомарно добавляем новую запись внутри update(), проверяя актуальное состояние сигнала
      this.allLogs.update(prev => {
        if (prev.some(l => l.dateStr === currentDate && l.templateId === templateId)) {
          return prev;
        }
        const newLog: IEventLog = {
          id: 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
          projectId: this.project_id(),
          templateId,
          dateStr: currentDate,
          comment: ''
        };
        return [...prev, newLog];
      });
    }

    this.save();
  }

  public updateComment(logId: string, text: string): void {
    const truncatedText = text.substring(0, 200); // Страховка лимита
    this.allLogs.update(prev =>
      prev.map(l => l.id === logId ? { ...l, comment: truncatedText } : l)
    );
    this.save();
  }

  // Вспомогательные хелперы маппинга легенды
  public getTemplateName(templateId: string): string {
    return this.templates().find(t => t.id === templateId)?.name || 'Событие';
  }

  public getTemplateColor(templateId: string): string {
    return this.templates().find(t => t.id === templateId)?.color || '#6B7280';
  }

  private save(): void {
    localStorage.setItem(`event_logs_${this.project_id()}`, JSON.stringify(this.allLogs()));
  }
}
