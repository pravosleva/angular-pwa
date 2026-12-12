import { Injectable, signal, computed, OnDestroy } from '@angular/core';

export type TSnowIntensity = 'none' | 'low' | 'medium' | 'high';

@Injectable({
  providedIn: 'root',
})
export class SeasonalService implements OnDestroy {
  private readonly now = signal<Date>(new Date());
  private timerId: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.timerId = setInterval(() => {
      this.now.set(new Date());
    }, 1000);
  }

  ngOnDestroy(): void {
    if (this.timerId) clearInterval(this.timerId);
  }

  // Интенсивность снега по календарю
  public readonly snowIntensity = computed<TSnowIntensity>(() => {
    const date = this.now();
    const month = date.getMonth(); // 0 = Январь, 11 = Декабрь
    const day = date.getDate();

    if (month === 11) {
      return day > 20 ? 'high' : 'medium';
    }
    if (month === 0) {
      return 'low';
    }
    return 'none';
  });

  // Показывать ли плашку отсчёта (весь декабрь)
  public readonly showCountdownBanner = computed<boolean>(() => {
    return this.now().getMonth() === 11;
  });

  // Целевой год (например, 2027, если сейчас декабрь 2026)
  public readonly targetNewYear = computed<number>(() => {
    return this.now().getFullYear() + 1;
  });

  // Обратный отсчёт до 1 января 00:00:00
  public readonly countdown = computed(() => {
    const current = this.now();
    const nextYear = current.getFullYear() + 1;
    const target = new Date(nextYear, 0, 1, 0, 0, 0).getTime();
    const diff = Math.max(0, target - current.getTime());

    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
    const minutes = Math.floor((diff / (1000 * 60)) % 60);
    const seconds = Math.floor((diff / 1000) % 60);

    return {
      days,
      hours: String(hours).padStart(2, '0'),
      minutes: String(minutes).padStart(2, '0'),
      seconds: String(seconds).padStart(2, '0'),
    };
  });
}
