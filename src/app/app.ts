import { Component, signal, OnInit, inject, HostListener } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { PwaUpdateService } from './services/pwa-update.service';
import { SnowOverlayComponent } from './shared/components/snow-overlay/snow-overlay';

@Component({
  imports: [RouterOutlet, SnowOverlayComponent],
  selector: 'app-root',
  template: `
    <app-snow-overlay />
    <router-outlet />

    <!-- Глобальная кнопка Scroll to Top (появляется при скролле > 2 экранов) -->
    @if (showScrollTop()) {
    <button (click)="scrollToTop()"
      title="Наверх"
      aria-label="Прокрутить наверх"
      class="fixed bottom-20 md:bottom-8 right-4 md:right-8 z-40 w-11 h-11 rounded-2xl bg-neutral-900/90 hover:bg-neutral-800 backdrop-blur-md border border-neutral-700/80 hover:border-neutral-500 text-neutral-200 shadow-[0_8px_25px_rgba(0,0,0,0.8)] flex items-center justify-center transition-all active:scale-90 animate-fade-in">
      <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
        <path stroke-linecap="round" stroke-linejoin="round" d="M5 15l7-7 7 7" />
      </svg>
    </button>
    }

    <!-- Глобальное уведомление о выходе новой версии PWA -->
    @if (pwaUpdate.isUpdateAvailable()) {
    <div class="fixed bottom-20 md:bottom-6 left-4 right-4 z-50 flex justify-center pointer-events-none animate-fade-in">
      <div class="pointer-events-auto max-w-md w-full bg-neutral-900/95 backdrop-blur-md border border-emerald-500/50 rounded-2xl p-3.5 shadow-[0_10px_30px_rgba(0,0,0,0.85)] flex items-center justify-between gap-3">
        <div class="flex items-center gap-2.5 min-w-0">
          <span class="text-lg shrink-0">🚀</span>
          <div class="min-w-0">
            <div class="text-xs font-bold text-neutral-100 font-mono">Доступно обновление</div>
            <div class="text-[11px] text-neutral-400 truncate">Вышла новая версия приложения</div>
          </div>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          <button (click)="pwaUpdate.applyUpdate()"
            [disabled]="pwaUpdate.isUpdating()"
            class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-mono text-xs font-bold rounded-xl transition-all active:scale-95">
            {{ pwaUpdate.isUpdating() ? '...' : 'Обновить' }}
          </button>

          <button (click)="pwaUpdate.dismissBanner()" title="Напомнить позже"
            class="w-7 h-7 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-neutral-400 hover:text-white rounded-xl font-mono text-xs flex items-center justify-center">
            ✕
          </button>
        </div>
      </div>
    </div>
    }
  `,
})
export class App implements OnInit {
  protected readonly title = signal('autopark-pwa');
  public readonly pwaUpdate = inject(PwaUpdateService);
  public readonly showScrollTop = signal<boolean>(false);

  @HostListener('window:scroll')
  @HostListener('window:resize')
  public onWindowScroll(): void {
    const threshold = window.innerHeight * 2;
    const isBeyondTwoScreens = window.scrollY > threshold;

    if (this.showScrollTop() !== isBeyondTwoScreens) {
      this.showScrollTop.set(isBeyondTwoScreens);
    }
  }

  ngOnInit(): void {
    this.pwaUpdate.init();
  }

  public scrollToTop(): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
