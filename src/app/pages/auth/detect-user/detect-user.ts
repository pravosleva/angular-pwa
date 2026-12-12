import { Component, signal, computed, inject, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';

@Component({
  selector: 'app-detect-user',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="flex flex-col justify-center items-center min-h-screen bg-neutral-950 font-sans p-4 text-white">
      <div class="w-full max-w-xs space-y-3">

        <!-- Верхняя навигация -->
        <div class="flex items-center justify-between px-1">
          <a routerLink="/"
            class="text-xs font-mono text-neutral-400 hover:text-blue-400 transition-colors">
            ← На главную
          </a>

          <button type="button" (click)="goBack()"
            class="text-xs font-mono text-neutral-500 hover:text-neutral-300 transition-colors">
            Назад
          </button>
        </div>

        <div class="w-full bg-neutral-900 border border-neutral-800 rounded-2xl p-6 shadow-xl">

          <div class="text-center mb-6">
            <h3 class="text-lg font-bold tracking-tight text-neutral-100">Инициализация сессии</h3>
            <p class="text-xs text-neutral-400 mt-1">Для доступа к приватной панели введите ваш ID</p>
          </div>

          <div class="space-y-4">
            <div class="flex flex-col">
              <label for="chatId" class="text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-2 font-mono">
                Telegram Chat ID:
              </label>
              <input
                id="chatId"
                type="text"
                inputmode="numeric"
                pattern="[0-9]*"
                placeholder="Например: 432590698"
                [ngModel]="chatIdInput()"
                (ngModelChange)="chatIdInput.set($event)"
                (keyup.enter)="proceedToProject()"
                class="w-full text-center text-lg p-3 bg-neutral-950 border border-neutral-800 rounded-xl focus:outline-none focus:border-blue-500 font-mono text-white transition-colors"
              />
            </div>

            <button
              (click)="proceedToProject()"
              [disabled]="!isFormValid()"
              class="btn btn-blue w-full"
            >
              Открыть панель →
            </button>

            <!-- Кнопка сброса сохранённого ID -->
            @if (hasSavedId()) {
            <button
              type="button"
              (click)="resetSavedId()"
              class="btn btn-danger-ghost w-full font-normal"
            >
              Сбросить сохранённый ID
            </button>
            }
          </div>

          <p class="text-[10px] font-mono text-neutral-500 text-center mt-6 leading-relaxed">
            *ID можно получить, запустив официального Telegram-бота экосистемы.
          </p>
        </div>

      </div>
    </div>
  `
})
export class DetectUserComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);

  public readonly chatIdInput = signal<string>('');
  public readonly hasSavedId = signal<boolean>(false);

  public readonly targetProjectFrom = computed(() => {
    return this.route.snapshot.queryParamMap.get('from') || '/autopark';
  });

  public readonly isFormValid = computed(() => {
    const id = this.chatIdInput().trim();
    return id.length > 0 && !Number.isNaN(Number(id));
  });

  ngOnInit(): void {
    const lastSavedChatId = localStorage.getItem('last_detected_chat_id');
    if (lastSavedChatId) {
      this.chatIdInput.set(lastSavedChatId);
      this.hasSavedId.set(true);
    }
  }

  public goBack(): void {
    if (window.history.length > 1) {
      this.location.back();
    } else {
      this.router.navigate(['/']);
    }
  }

  public resetSavedId(): void {
    localStorage.removeItem('last_detected_chat_id');
    this.chatIdInput.set('');
    this.hasSavedId.set(false);
    this.router.navigate(['/']);
  }

  public proceedToProject(): void {
    if (!this.isFormValid()) return;

    const cleanedId = this.chatIdInput().trim();
    localStorage.setItem('last_detected_chat_id', cleanedId);
    this.hasSavedId.set(true);

    const rawTarget = decodeURIComponent(this.targetProjectFrom());
    const cleanTarget = rawTarget.split('?')[0];

    const segments = cleanTarget.split('/').filter(p => p.trim().length > 0);
    segments.push(cleanedId);

    this.router.navigate(segments);
  }
}
