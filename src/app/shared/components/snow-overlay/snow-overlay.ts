import {
  Component,
  ElementRef,
  ViewChild,
  AfterViewInit,
  OnDestroy,
  inject,
  effect,
  HostListener,
} from '@angular/core';
import { SeasonalService, TSnowIntensity } from '../../../services/seasonal.service';

interface ISnowflake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  speedX: number;
  opacity: number;
  swayOffset: number;
}

@Component({
  selector: 'app-snow-overlay',
  standalone: true,
  template: `
    @if (seasonal.snowIntensity() !== 'none') {
      <canvas
        #snowCanvas
        class="fixed inset-0 w-full h-full pointer-events-none z-50"
        aria-hidden="true">
      </canvas>
    }
  `,
})
export class SnowOverlayComponent implements AfterViewInit, OnDestroy {
  public readonly seasonal = inject(SeasonalService);

  @ViewChild('snowCanvas') private canvasRef?: ElementRef<HTMLCanvasElement>;

  private flakes: ISnowflake[] = [];
  private animationFrameId: number | null = null;
  private width = 0;
  private height = 0;

  constructor() {
    effect(() => {
      const intensity = this.seasonal.snowIntensity();
      // Перестраиваем частицы при смене интенсивности
      setTimeout(() => this.setupSnow(intensity), 0);
    });
  }

  ngAfterViewInit(): void {
    this.setupSnow(this.seasonal.snowIntensity());
  }

  ngOnDestroy(): void {
    this.stopAnimation();
  }

  @HostListener('window:resize')
  public onResize(): void {
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return;
    this.width = canvas.width = window.innerWidth;
    this.height = canvas.height = window.innerHeight;
  }

  @HostListener('document:visibilitychange')
  public onVisibilityChange(): void {
    if (document.hidden) {
      this.stopAnimation();
    } else if (this.seasonal.snowIntensity() !== 'none') {
      this.startAnimation();
    }
  }

  private setupSnow(intensity: TSnowIntensity): void {
    this.stopAnimation();
    if (intensity === 'none') {
      this.flakes = [];
      return;
    }

    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return;

    this.width = canvas.width = window.innerWidth;
    this.height = canvas.height = window.innerHeight;

    // Адаптируем плотность под ширину экрана (на мобилках чуть меньше, чтобы не перекрывать текст)
    const isMobile = this.width < 768;
    const counts: Record<Exclude<TSnowIntensity, 'none'>, number> = {
      low: isMobile ? 16 : 28,
      medium: isMobile ? 35 : 65,
      high: isMobile ? 75 : 140,
    };

    const speedMultiplier = intensity === 'high' ? 1.35 : intensity === 'medium' ? 1.0 : 0.75;
    const count = counts[intensity];

    this.flakes = Array.from({ length: count }, () => ({
      x: Math.random() * this.width,
      y: Math.random() * this.height,
      radius: Math.random() * (intensity === 'high' ? 2.6 : 2.1) + 0.9,
      speedY: (Math.random() * 0.9 + 0.45) * speedMultiplier,
      speedX: (Math.random() - 0.5) * 0.4,
      opacity: Math.random() * 0.45 + 0.25,
      swayOffset: Math.random() * Math.PI * 2,
    }));

    this.startAnimation();
  }

  private startAnimation(): void {
    if (this.animationFrameId !== null) return;
    const canvas = this.canvasRef?.nativeElement;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    let tick = 0;
    const render = () => {
      tick += 0.015;
      ctx.clearRect(0, 0, this.width, this.height);

      for (const f of this.flakes) {
        f.y += f.speedY;
        f.x += f.speedX + Math.sin(tick + f.swayOffset) * 0.25;

        if (f.y > this.height + 5) {
          f.y = -5;
          f.x = Math.random() * this.width;
        }
        if (f.x > this.width + 5) f.x = -5;
        if (f.x < -5) f.x = this.width + 5;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${f.opacity})`;
        ctx.fill();
      }

      this.animationFrameId = requestAnimationFrame(render);
    };

    this.animationFrameId = requestAnimationFrame(render);
  }

  private stopAnimation(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }
}
