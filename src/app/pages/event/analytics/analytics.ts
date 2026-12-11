import { Component, signal, computed, OnInit, input, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IEventTemplate, IEventLog } from '../interfaces';
interface IChartPoint {
  x: number;
  y: number;
  label: string;
  periodStart: string;
}

interface ICycleStat {
  templateId: string;
  name: string;
  color: string;
  averageDays: number;
  minDays: number;
  maxDays: number;
  chart: { // <--- Готовые координаты для SVG
    points: IChartPoint[];
    polylinePoints: string;
    averageY: number;
  };
  history: {
    periodStart: string;
    periodEnd: string;
    durationDays: number;
  }[];
}

@Component({
  selector: 'app-event-analytics',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './analytics.html'
})
export class AnalyticsComponent implements OnInit {
  public readonly tg_chat_id = input.required<string>();
  public readonly project_id = input.required<string>();

  public readonly templates = signal<IEventTemplate[]>([]);
  public readonly logs = signal<IEventLog[]>([]);

  // Порог склейки последовательных отметок (в днях)
  public readonly clusterGapDays = signal<number>(4);

  ngOnInit(): void {
    this.templates.set(JSON.parse(localStorage.getItem(`event_tpls_${this.project_id()}`) || '[]'));
    this.logs.set(JSON.parse(localStorage.getItem(`event_logs_${this.project_id()}`) || '[]'));

    const savedGap = localStorage.getItem(`event_cluster_gap_${this.project_id()}`);
    if (savedGap !== null && !isNaN(Number(savedGap))) {
      this.clusterGapDays.set(Number(savedGap));
    }
  }

  public updateClusterGap(value: number | string): void {
    const num = Math.max(0, Math.min(30, Number(value) || 0));
    this.clusterGapDays.set(num);
  }

  /**
   * КРИТИЧЕСКИЙ РАСЧЕТ: Математический анализ цепочек дат для вычисления средних значений
   */
  public readonly cycleStats = computed<ICycleStat[]>(() => {
    const allTpls = this.templates().filter(t => t.hasCycleCounter);
    const allLogs = this.logs();
    const gapThreshold = this.clusterGapDays(); // <--- Подписываем computed на сигнал порога
    const stats: ICycleStat[] = [];

    allTpls.forEach(tpl => {
      // 1. Извлекаем уникальные даты отметок этого шаблона и сортируем по возрастанию
      const uniqueDates = Array.from(
        new Set(
          allLogs
            .filter(l => l.templateId === tpl.id)
            .map(l => l.dateStr)
        )
      ).sort((a, b) => a.localeCompare(b));

      // Нам нужно минимум 2 уникальные даты, чтобы зафиксировать хотя бы один завершенный цикл
      if (uniqueDates.length < 2) return;

      const history: ICycleStat['history'] = [];
      let totalDays = 0;
      let minDays = Infinity;
      let maxDays = -Infinity;

      const periodStarts: string[] = [];

      for (let i = 0; i < uniqueDates.length; i++) {
        if (i === 0) {
          periodStarts.push(uniqueDates[i]);
          continue;
        }

        const prevTs = new Date(uniqueDates[i - 1]).getTime();
        const currTs = new Date(uniqueDates[i]).getTime();
        const diffDays = Math.round((currTs - prevTs) / (1000 * 60 * 60 * 24));

        if (diffDays > gapThreshold) {
          periodStarts.push(uniqueDates[i]);
        }
      }

      if (periodStarts.length < 2) return;

      for (let j = 0; j < periodStarts.length - 1; j++) {
        const startTs = new Date(periodStarts[j]).getTime();
        const endTs = new Date(periodStarts[j + 1]).getTime();
        const duration = Math.round((endTs - startTs) / (1000 * 60 * 60 * 24));

        history.push({
          periodStart: periodStarts[j],
          periodEnd: periodStarts[j + 1],
          durationDays: duration
        });

        totalDays += duration;
        if (duration < minDays) minDays = duration;
        if (duration > maxDays) maxDays = duration;
      }

      const averageDays = Math.round(totalDays / history.length);

      // --- АВТОМАТИЧЕСКОЕ МАСШТАБИРОВАНИЕ SVG (viewBox: 400 x 120) ---
      const padX = 18;
      const usableWidth = 400 - padX * 2;
      const topY = 24;
      const bottomY = 104;
      const usableHeight = bottomY - topY;

      // Убрали Math.max(0, ...): теперь нижняя граница всегда динамически подстраивается под minDays
      const paddingVal = Math.max(1, Math.round((maxDays - minDays) * 0.15));
      const scaleMin = minDays - paddingVal;
      const scaleMax = maxDays + paddingVal;
      const range = scaleMax - scaleMin || 1;

      const getY = (val: number): number => {
        if (minDays === maxDays) return Math.round((topY + bottomY) / 2);
        const normalized = (val - scaleMin) / range;
        return Math.round(bottomY - normalized * usableHeight);
      };

      const points: IChartPoint[] = history.map((item, idx) => {
        const x = history.length === 1
          ? 200
          : Math.round(padX + idx * (usableWidth / (history.length - 1)));
        return {
          x,
          y: getY(item.durationDays),
          label: `${item.durationDays}д`,
          periodStart: item.periodStart
        };
      });

      const polylinePoints = points.length === 1
        ? `${padX},${points[0].y} ${400 - padX},${points[0].y}`
        : points.map(p => `${p.x},${p.y}`).join(' ');

      stats.push({
        templateId: tpl.id,
        name: tpl.name,
        color: tpl.color,
        averageDays,
        minDays,
        maxDays,
        chart: {
          points,
          polylinePoints,
          averageY: getY(averageDays)
        },
        history: [...history].reverse()
      });
    });

    return stats;
  });
}
