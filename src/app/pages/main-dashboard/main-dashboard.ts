import { Component, signal, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IAuditRoomBookmark, IAuditItemBookmark } from '../audit-list/audit.types';
import { IReportBookmark } from '../autopark/report/report';
import { SeasonalService } from '../../services/seasonal.service';

@Component({
  selector: 'app-main-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './main-dashboard.html',
})
export class MainDashboardComponent implements OnInit {
  public readonly seasonal = inject(SeasonalService);
  public readonly savedChatId = signal<string | null>(null);
  public readonly hasSavedId = signal<boolean>(false);

  public readonly favoriteRooms = signal<IAuditRoomBookmark[]>([]);
  public readonly favoriteAudits = signal<IAuditItemBookmark[]>([]);
  public readonly favoriteReports = signal<IReportBookmark[]>([]);

  ngOnInit(): void {
    const id = localStorage.getItem('last_detected_chat_id');
    if (id) {
      this.savedChatId.set(id);
      this.hasSavedId.set(true);
    }

    try {
      const rooms = localStorage.getItem('audit_list_room_bookmarks_v1');
      if (rooms) this.favoriteRooms.set(JSON.parse(rooms));

      const items = localStorage.getItem('audit_list_item_bookmarks_v1');
      if (items) this.favoriteAudits.set(JSON.parse(items));

      const reports = localStorage.getItem('autopark_report_bookmarks');
      if (reports) this.favoriteReports.set(JSON.parse(reports));
    } catch {
      // Игнорируем поврежденный JSON
    }
  }

  public getProjectRoute(basePath: string): string[] {
    const currentId = this.savedChatId();
    const cleanPath = basePath.replace(/^\//, '');

    if (currentId) {
      return [cleanPath, currentId];
    }

    return ['auth', 'detect-user'];
  }

  // --- Управление избранными машинами (AutoPark) ---
  public editReportBookmark(bm: IReportBookmark, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    const newName = prompt('Новое название закладки:', bm.carName);
    if (newName === null || !newName.trim()) return;

    const updated = this.favoriteReports().map((item) =>
      item.id === bm.id ? { ...item, carName: newName.trim() } : item
    );
    this.favoriteReports.set(updated);
    localStorage.setItem('autopark_report_bookmarks', JSON.stringify(updated));
  }

  public removeReportBookmark(id: string, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    const updated = this.favoriteReports().filter((b) => b.id !== id);
    this.favoriteReports.set(updated);
    localStorage.setItem('autopark_report_bookmarks', JSON.stringify(updated));
  }

  // --- Управление избранными комнатами (AuditList) ---
  public editRoomBookmark(room: IAuditRoomBookmark, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    const newLabel = prompt('Новое название комнаты:', room.label);
    if (newLabel === null || !newLabel.trim()) return;

    const updated = this.favoriteRooms().map((item) =>
      item.tg_chat_id === room.tg_chat_id ? { ...item, label: newLabel.trim() } : item
    );
    this.favoriteRooms.set(updated);
    localStorage.setItem('audit_list_room_bookmarks_v1', JSON.stringify(updated));
  }

  public removeRoomBookmark(tgChatId: string, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    const updated = this.favoriteRooms().filter((r) => r.tg_chat_id !== tgChatId);
    this.favoriteRooms.set(updated);
    localStorage.setItem('audit_list_room_bookmarks_v1', JSON.stringify(updated));
  }

  // --- Управление закреплёнными чек-листами (AuditList) ---
  public removeAuditBookmark(item: IAuditItemBookmark, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    const updated = this.favoriteAudits().filter(
      (b) => !(b.tg_chat_id === item.tg_chat_id && b.auditId === item.auditId)
    );
    this.favoriteAudits.set(updated);
    localStorage.setItem('audit_list_item_bookmarks_v1', JSON.stringify(updated));
  }
}
