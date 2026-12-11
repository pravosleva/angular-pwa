import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { io, Socket } from 'socket.io-client';
import { firstValueFrom, timeout } from 'rxjs';
import { API_BASE_URL } from '../core/config/api.token';
import {
  TAudit,
  IJob,
  EJobStatus,
  ESubjobStatus,
  EAuditSocketIncoming,
  EAuditSocketOutgoing,
  TAuditTemplateVariant,
} from '../pages/audit-list/audit.types';

@Injectable({
  providedIn: 'root',
})
export class AuditSocketService {
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly http = inject(HttpClient);
  private socket: Socket | null = null;
  private currentRoom: number | null = null;

  public readonly isConnected = signal<boolean>(false);
  public readonly isLoading = signal<boolean>(false);
  public readonly isInitialized = signal<boolean>(false); // <--- НОВОЕ
  public readonly audits = signal<TAudit[]>([]);
  public readonly errorMessage = signal<string | null>(null);

  public readonly completedAuditsCount = computed(() => {
    return this.audits().filter((audit) => this.getAuditProgress(audit) === 100).length;
  });

  private extractErrorMessage(err: any, fallback: string): string {
    return (
      err?.error?.message ||
      err?.message ||
      (typeof err === 'string' ? err : null) ||
      fallback
    );
  }

  public connectToRoom(tgChatId: string): void {
    const room = Number(tgChatId);
    if (!room || Number.isNaN(room)) {
      this.errorMessage.set('Некорректный ID комнаты');
      return;
    }

    if (this.socket?.connected && this.currentRoom === room) {
      return;
    }

    this.disconnect();
    this.currentRoom = room;
    this.isLoading.set(true);
    this.isInitialized.set(false); // <--- Сброс перед подключением
    this.errorMessage.set(null);

    this.socket = io(this.baseUrl, {
      reconnection: true,
      transports: ['websocket', 'polling'],
    });

    this.socket.on('connect', () => {
      this.isConnected.set(true);
      this.errorMessage.set(null); // <--- Сбрасываем ошибку при успешном реконнекте
      this.socket?.emit(
        EAuditSocketIncoming.CLIENT_CONNECT_TO_ROOM,
        { room },
        (res: { ok: boolean; message?: string; data?: { audits?: TAudit[] } }) => {
          this.isLoading.set(false);
          this.isInitialized.set(true); // <--- Данные получены
          if (res?.ok && res.data) {
            this.audits.set(res.data.audits || []);
          } else {
            this.errorMessage.set(res?.message || 'Ошибка инициализации комнаты');
          }
        }
      );
    });

    this.socket.on('disconnect', () => {
      this.isConnected.set(false);
    });

    // Не пугаем пользователя при сворачивании вкладки или первой попытке реконнекта
    this.socket.io.on('reconnect_attempt', (attempt: number) => {
      if (!document.hidden && attempt >= 3) {
        this.errorMessage.set(`Потеряна связь. Попытка переподключения (${attempt})...`);
      }
    });

    this.socket.on('connect_error', () => {
      this.isConnected.set(false);
      this.isLoading.set(false);
      this.isInitialized.set(true);
      // Показываем ошибку только если вкладка активна и сокет не в процессе тихого реконнекта
      if (!document.hidden && !this.socket?.active) {
        this.errorMessage.set('Ошибка подключения к сокет-серверу');
      }
    });

    this.socket.on(EAuditSocketOutgoing.AUDITLIST_REPLACE, (data: { audits?: TAudit[] }) => {
      if (Array.isArray(data?.audits)) {
        this.audits.set(data.audits);
      }
    });

    this.socket.on(
      EAuditSocketOutgoing.AUDITLIST_REPLACE_ITEM,
      (data: { isOk: boolean; audit?: TAudit; message?: string }) => {
        if (!data?.isOk) {
          this.errorMessage.set(data?.message || 'Ошибка обновления аудита');
          return;
        }
        if (data.audit) {
          const updatedAudit = data.audit;
          this.audits.update((prev) => {
            const idx = prev.findIndex((a) => a.id === updatedAudit.id);
            if (idx !== -1) {
              const copy = [...prev];
              copy[idx] = updatedAudit;
              return copy;
            }
            return [updatedAudit, ...prev];
          });
        }
      }
    );

    this.socket.on(EAuditSocketOutgoing.ERR_MESSAGE, (data: { message?: string }) => {
      if (data?.message) {
        this.errorMessage.set(data.message);
      }
    });
  }

  public disconnect(): void {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.currentRoom = null;
    this.isConnected.set(false);
    this.isInitialized.set(false);
    this.audits.set([]);
  }

  public getAuditProgress(audit: TAudit): number {
    if (!audit.jobs || audit.jobs.length === 0) return 0;
    const done = audit.jobs.filter((j) => j.status === EJobStatus.IS_DONE).length;
    return Math.round((done / audit.jobs.length) * 100);
  }

  // --- МЕТОДЫ РЕДАКТИРОВАНИЯ ---

  public async createAudit(
    name: string,
    description: string,
    templateVariant: TAuditTemplateVariant = '1'
  ): Promise<boolean> {
    if (!this.socket || !this.currentRoom) return false;

    let jobs: IJob[] = [];
    if (templateVariant !== 'none') {
      try {
        const url = `${this.baseUrl}/express-helper/subprojects/gapi/todo-2023/jobs?variant=${templateVariant}`;
        const res = await firstValueFrom(
          this.http.post<{ ok: boolean; message?: string; jobs?: IJob[] }>(url, {})
        );

        if (!res?.ok || !Array.isArray(res.jobs)) {
          this.errorMessage.set(res?.message || 'Сервер не смог загрузить шаблон задач');
          return false; // Прерываем создание, чтобы не создать пустой аудит вместо шаблона
        }

        jobs = res.jobs;
      } catch (err: any) {
        this.errorMessage.set(
          this.extractErrorMessage(err, 'Ошибка сети при загрузке шаблона задач')
        );
        return false;
      }
    }

    this.errorMessage.set(null);
    this.socket.emit(EAuditSocketIncoming.AUDIT_ADD, {
      room: this.currentRoom,
      name: name.trim(),
      description: description.trim(),
      jobs,
    });

    return true;
  }

  public updateAudit(auditId: string, name: string, description?: string): void {
    if (!this.socket || !this.currentRoom) return;
    const newAuditData: { name: string; description?: string } = { name: name.trim() };
    if (description !== undefined) {
      newAuditData.description = description.trim();
    }
    this.socket.emit(EAuditSocketIncoming.AUDIT_UPDATE, {
      room: this.currentRoom,
      auditId,
      newAuditData,
    });
  }

  public removeAudit(auditId: string): void {
    if (!this.socket || !this.currentRoom) return;
    this.socket.emit(EAuditSocketIncoming.AUDIT_REMOVE, {
      room: this.currentRoom,
      auditId,
    });
  }

  public updateAuditComment(auditId: string, comment: string): void {
    if (!this.socket || !this.currentRoom) return;
    this.socket.emit(EAuditSocketIncoming.AUDIT_UPDATE_COMMENT, {
      room: this.currentRoom,
      auditId,
      comment,
    });
  }

  public addJob(auditId: string, name: string): void {
    const trimmed = name.trim();
    if (!this.socket || !this.currentRoom || !trimmed) return;

    const now = Date.now();
    const tempJob: IJob = {
      id: `temp_job_${now}`,
      status: EJobStatus.IN_PROGRESS,
      name: trimmed,
      subjobs: [],
      tsCreate: now,
      tsUpdate: now,
    };

    // 1. Optimistic Update: мгновенно ставим новую задачу первой в списке
    this.audits.update((prev) =>
      prev.map((audit) => {
        if (audit.id !== auditId) return audit;
        return {
          ...audit,
          jobs: [tempJob, ...audit.jobs],
          tsUpdate: now,
        };
      })
    );

    // 2. Запускаем плавную зелёную подсветку
    this.markAsRecentlyAdded(auditId, trimmed);

    // 3. Отправляем команду на сервер
    this.socket.emit(EAuditSocketIncoming.JOB_ADD, {
      room: this.currentRoom,
      auditId,
      name: trimmed,
      subjobs: [],
    });
  }

  public toggleJobDone(auditId: string, jobId: string): void {
    if (!this.socket || !this.currentRoom) return;

    // 1. Optimistic Update: переключаем статус задачи и синхронно обновляем её subjobs
    this.audits.update((prev) =>
      prev.map((audit) => {
        if (audit.id !== auditId) return audit;
        return {
          ...audit,
          jobs: audit.jobs.map((job) => {
            if (job.id !== jobId) return job;
            const nextStatus =
              job.status === EJobStatus.IS_DONE
                ? EJobStatus.IN_PROGRESS
                : EJobStatus.IS_DONE;

            const nextSubStatus =
              nextStatus === EJobStatus.IS_DONE
                ? ESubjobStatus.IS_DONE
                : ESubjobStatus.IN_PROGRESS;

            return {
              ...job,
              status: nextStatus,
              subjobs: (job.subjobs || []).map((sub) => ({
                ...sub,
                status: nextSubStatus,
              })),
            };
          }),
        };
      })
    );

    // 2. Отправляем команду на сервер
    this.socket.emit(EAuditSocketIncoming.JOB_TOGGLE_DONE, {
      room: this.currentRoom,
      auditId,
      jobId,
    });
  }

  public removeJob(auditId: string, jobId: string): void {
    if (!this.socket || !this.currentRoom) return;
    this.socket.emit(EAuditSocketIncoming.JOB_REMOVE, {
      room: this.currentRoom,
      auditId,
      jobId,
    });
  }

  public addSubjob(auditId: string, jobId: string, name: string): void {
    const trimmed = name.trim();
    if (!this.socket || !this.currentRoom || !trimmed) return;

    const now = Date.now();

    // 1. Optimistic Update: мгновенно ставим новую подзадачу первой внутри job.subjobs
    this.audits.update((prev) =>
      prev.map((audit) => {
        if (audit.id !== auditId) return audit;
        return {
          ...audit,
          jobs: audit.jobs.map((job) => {
            if (job.id !== jobId) return job;
            return {
              ...job,
              status: EJobStatus.IN_PROGRESS,
              subjobs: [
                {
                  id: `temp_sub_${now}`,
                  status: ESubjobStatus.IN_PROGRESS,
                  name: trimmed,
                  tsCreate: now,
                  tsUpdate: now,
                },
                ...(job.subjobs || []),
              ],
              tsUpdate: now,
            };
          }),
          tsUpdate: now,
        };
      })
    );

    // 2. Запускаем плавную зелёную подсветку
    this.markAsRecentlyAdded(auditId, trimmed);

    // 3. Отправляем команду на сервер
    this.socket.emit(EAuditSocketIncoming.SUBJOB_ADD, {
      room: this.currentRoom,
      auditId,
      jobId,
      name: trimmed,
    });
  }

  public toggleSubjobDone(auditId: string, jobId: string, subjobId: string): void {
    if (!this.socket || !this.currentRoom) return;

    // 1. Optimistic Update: мгновенно переключаем статус подзадачи в сигнале
    this.audits.update((prev) =>
      prev.map((audit) => {
        if (audit.id !== auditId) return audit;
        return {
          ...audit,
          jobs: audit.jobs.map((job) => {
            if (job.id !== jobId) return job;
            return {
              ...job,
              subjobs: job.subjobs.map((sub) => {
                if (sub.id !== subjobId) return sub;
                const nextStatus =
                  sub.status === ESubjobStatus.IS_DONE
                    ? ESubjobStatus.IN_PROGRESS
                    : ESubjobStatus.IS_DONE;
                return { ...sub, status: nextStatus };
              }),
            };
          }),
        };
      })
    );

    // 2. Отправляем событие на сервер (ответ перезапишет аудит актуальным стейтом)
    this.socket.emit(EAuditSocketIncoming.SUBJOB_TOGGLE_DONE, {
      room: this.currentRoom,
      auditId,
      jobId,
      subjobId,
    });
  }

  public async syncTemplateJobs(
    audit: TAudit,
    variant: '1' | '2'
  ): Promise<{ addedCount: number }> {
    if (!this.socket || !this.currentRoom) return { addedCount: 0 };

    try {
      const url = `${this.baseUrl}/express-helper/subprojects/gapi/todo-2023/jobs?variant=${variant}`;
      console.log(`📡 [Sync Template]: Отправка запроса на ${url}`);

      const res = await firstValueFrom(
        this.http
          .post<{ ok: boolean; message?: string; jobs?: IJob[] }>(url, {})
          .pipe(timeout(15000)) // <--- Защита от бесконечного зависания
      );

      console.log(`✅ [Sync Template]: Ответ получен:`, res);

      if (!res?.ok || !Array.isArray(res.jobs)) {
        throw new Error(res?.message || 'Не удалось получить шаблон задач с сервера');
      }

      const existingNames = new Set(
        audit.jobs.map((j) => j.name.trim().toLowerCase())
      );
      const existingIds = new Set(audit.jobs.map((j) => j.id));

      const missingJobs = res.jobs.filter(
        (tplJob) =>
          !existingIds.has(tplJob.id) &&
          !existingNames.has(tplJob.name.trim().toLowerCase())
      );

      for (const job of missingJobs) {
        this.socket.emit(EAuditSocketIncoming.JOB_ADD, {
          room: this.currentRoom,
          auditId: audit.id,
          name: job.name.trim(),
          description: job.description || '',
          subjobs: Array.isArray(job.subjobs) ? job.subjobs : [],
        });
      }

      this.errorMessage.set(null);
      return { addedCount: missingJobs.length };
    } catch (err: any) {
      console.error('🚨 [Sync Template Error]:', err);
      throw new Error(
        this.extractErrorMessage(err, 'Ошибка синхронизации шаблона с сервером')
      );
    }
  }

  // Множество ключей недавно добавленных задач/подзадач для плавной зелёной подсветки
  public readonly recentlyAddedKeys = signal<Set<string>>(new Set());

  public isRecentlyAdded(auditId: string, name: string): boolean {
    const key = `${auditId}::${name.trim().toLowerCase()}`;
    return this.recentlyAddedKeys().has(key);
  }

  private markAsRecentlyAdded(auditId: string, name: string): void {
    const key = `${auditId}::${name.trim().toLowerCase()}`;
    this.recentlyAddedKeys.update((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });

    setTimeout(() => {
      this.recentlyAddedKeys.update((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }, 2500);
  }

}
