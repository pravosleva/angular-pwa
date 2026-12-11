import { Component, signal, OnInit, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { PwaUpdateService } from './services/pwa-update.service';

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  template: `
    <router-outlet />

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

  ngOnInit(): void {
    this.pwaUpdate.init();
  }
}
