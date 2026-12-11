import { Component, signal, computed, inject, OnInit, input } from '@angular/core';
import { CommonModule } from '@angular/common';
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

  ngOnInit(): void {
    this.templates.set(JSON.parse(localStorage.getItem(`event_tpls_${this.project_id()}`) || '[]'));
    this.logs.set(JSON.parse(localStorage.getItem(`event_logs_${this.project_id()}`) || '[]'));
  }

  /**
   * КРИТИЧЕСКИЙ РАСЧЕТ: Математический анализ цепочек дат для вычисления средних значений
   */
    public readonly cycleStats = computed<ICycleStat[]>(() => {
    const allTpls = this.templates().filter(t => t.hasCycleCounter);
    const allLogs = this.logs();
    const stats: ICycleStat[] = [];

    allTpls.forEach(tpl => {
      const tplLogs = allLogs
        .filter(l => l.templateId === tpl.id)
        .sort((a, b) => a.dateStr.localeCompare(b.dateStr));

      if (tplLogs.length < 2) return;

      const history: ICycleStat['history'] = [];
      let totalDays = 0;
      let minDays = Infinity;
      let maxDays = -Infinity;

      const periodStarts: string[] = [];

      for (let i = 0; i < tplLogs.length; i++) {
        if (i === 0) {
          periodStarts.push(tplLogs[i].dateStr);
          continue;
        }

        const prevTs = new Date(tplLogs[i - 1].dateStr).getTime();
        const currTs = new Date(tplLogs[i].dateStr).getTime();
        const diffDays = Math.round((currTs - prevTs) / (1000 * 60 * 60 * 24));

        if (diffDays > 4) {
          periodStarts.push(tplLogs[i].dateStr);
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
      const padX = 16; // Небольшой отступ по бокам, чтобы крайние подписи не обрезались
      const usableWidth = 400 - padX * 2;
      const topY = 24;    // Верхняя граница (с запасом под текст "XXд")
      const bottomY = 106; // Нижняя граница
      const usableHeight = bottomY - topY;

      // Добавляем небольшой визуальный буфер сверху и снизу шкалы
      const scaleMin = Math.max(0, minDays - 3);
      const scaleMax = maxDays + 3;
      const range = scaleMax - scaleMin || 1;

      const getY = (val: number): number => {
        if (minDays === maxDays) return (topY + bottomY) / 2; // Если все циклы одинаковые — рисуем строго по центру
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
