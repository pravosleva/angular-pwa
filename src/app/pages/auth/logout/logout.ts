import { Component, OnInit, signal, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '~/services/auth.service';
import { AutoparkStoreService } from '~/services/autopark-store.service';

@Component({
  selector: 'app-logout',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="flex flex-col justify-center items-center min-h-screen bg-neutral-950 font-sans p-4 text-white">
      <div class="w-full max-w-xs space-y-3">

        <!-- Верхняя навигация для выхода со страницы в любой момент -->
        <div class="flex items-center justify-between px-1">
          <a routerLink="/"
            class="text-xs font-mono text-neutral-400 hover:text-blue-400 transition-colors">
            ← На главную
          </a>
        </div>

        <div class="w-full bg-neutral-900 border border-neutral-800 rounded-2xl p-6 shadow-xl text-center space-y-4">

          <h3 class="text-lg font-bold tracking-tight text-neutral-100">Завершение сессии</h3>

          @if (isLoading()) {
            <div class="space-y-3 py-4 animate-fade-in">
              <div class="animate-spin inline-block w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full"></div>
              <p class="text-xs text-neutral-400 font-mono">📡 Деавторизация на сервере рантайма...</p>
            </div>
          }

          @if (errorMessage(); as err) {
            <div class="space-y-3 py-2 animate-fade-in">
              <div class="p-3 bg-red-950/50 border border-red-900/50 rounded-xl text-xs text-red-400 font-mono flex items-start gap-2 text-left">
                <span>⚠️</span>
                <span class="leading-relaxed break-words">{{ err }}</span>
              </div>

              <div class="space-y-2 pt-1">
                <button
                  type="button"
                  (click)="runLogoutProcedure()"
                  class="btn btn-blue w-full"
                >
                  🔄 Повторить выход
                </button>

                <button
                  type="button"
                  (click)="fallbackNavigation()"
                  class="btn btn-ghost w-full"
                >
                  Продолжить без выхода →
                </button>

                <a
                  routerLink="/"
                  class="btn btn-danger-ghost w-full font-normal"
                >
                  На главную
                </a>
              </div>
            </div>
          }

        </div>

      </div>
    </div>
  `
})
export class LogoutComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly store = inject(AutoparkStoreService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  public readonly isLoading = signal<boolean>(true);
  public readonly errorMessage = signal<string | null>(null);

  /**
   * Извлекаем чистый целевой путь для редиректа.
   */
  public readonly successRedirectUrl = computed(() => {
    return this.route.snapshot.queryParamMap.get('success') || '/';
  });

  ngOnInit(): void {
    this.runLogoutProcedure();
  }

  public runLogoutProcedure(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.authService.logout().subscribe({
      next: (res) => {
        this.isLoading.set(false);
        if (res && res.ok === true) {
          this.store.clearCache(); // Очищаем локальный кэш гаража при выходе
          this.fallbackNavigation();
        } else {
          this.errorMessage.set(res?.message || 'Сервер отклонил запрос на выход.');
        }
      }
    });
  }

  /**
   * Метод выполняет переход, сохраняя или транслируя параметры контекста
   */
  public fallbackNavigation(): void {
    const target = this.successRedirectUrl();
    const segments = target.split('/').filter(p => p.trim().length > 0);

    // Получаем текущие query-параметры страницы логаута (например, там будет chat_id)
    const currentQueryParams = { ...this.route.snapshot.queryParams };

    // Исключаем сам управляющий параметр "success", чтобы он не дублировался на странице логина
    delete currentQueryParams['success'];

    this.router.navigate(segments.length ? segments : [''], {
      queryParams: currentQueryParams,
    }).catch((err) => {
      console.error('🚨 [Logout Router Error]:', err);
      this.router.navigate(['']);
    });
  }
}
