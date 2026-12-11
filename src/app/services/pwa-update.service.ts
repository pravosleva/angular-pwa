import { Injectable, inject, signal, ApplicationRef } from '@angular/core';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter, first } from 'rxjs/operators';

@Injectable({
  providedIn: 'root',
})
export class PwaUpdateService {
  private readonly swUpdate = inject(SwUpdate);
  private readonly appRef = inject(ApplicationRef);

  public readonly isUpdateAvailable = signal<boolean>(false);
  public readonly isUpdating = signal<boolean>(false);

  public init(): void {
    if (!this.swUpdate.isEnabled) {
      return;
    }

    // 1. Подписываемся на готовность новой версии бандла
    this.swUpdate.versionUpdates
      .pipe(filter((evt): evt is VersionReadyEvent => evt.type === 'VERSION_READY'))
      .subscribe(() => {
        this.isUpdateAvailable.set(true);
      });

    // 2. Если кэш повреждён или неконсистентен — мягко перезагружаем страницу
    this.swUpdate.unrecoverable.subscribe(() => {
      document.location.reload();
    });

    // 3. Запускаем периодическую проверку после стабилизации приложения
    this.appRef.isStable.pipe(first((stable) => stable)).subscribe(() => {
      // Проверка каждые 15 минут
      setInterval(() => {
        this.checkForUpdate();
      }, 15 * 60 * 1000);

      // Проверка при разворачивании приложения из фона
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          this.checkForUpdate();
        }
      });
    });
  }

  public async checkForUpdate(): Promise<void> {
    if (!this.swUpdate.isEnabled) return;
    try {
      await this.swUpdate.checkForUpdate();
    } catch (err) {
      console.warn('⚠️ [PWA Update]: Не удалось проверить обновления:', err);
    }
  }

  public async applyUpdate(): Promise<void> {
    if (!this.swUpdate.isEnabled || this.isUpdating()) return;
    this.isUpdating.set(true);
    try {
      await this.swUpdate.activateUpdate();
      document.location.reload();
    } catch {
      document.location.reload();
    }
  }

  public dismissBanner(): void {
    this.isUpdateAvailable.set(false);
  }
}
