import { Component, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IAuditRoomBookmark, IAuditItemBookmark } from '../audit-list/audit.types';

@Component({
  selector: 'app-main-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './main-dashboard.html',
})
export class MainDashboardComponent implements OnInit {
  public readonly savedChatId = signal<string | null>(null);
  public readonly hasSavedId = signal<boolean>(false);

  public readonly favoriteRooms = signal<IAuditRoomBookmark[]>([]);
  public readonly favoriteAudits = signal<IAuditItemBookmark[]>([]);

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
}
