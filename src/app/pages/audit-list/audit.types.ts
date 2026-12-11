export enum ESubjobStatus {
  IN_PROGRESS = 'inProgress',
  IS_DONE = 'isDone',
}

export interface TSubJob {
  id: string;
  status: ESubjobStatus;
  name: string;
  description?: string;
  tsCreate: number;
  tsUpdate: number;
}

export enum EJobStatus {
  IN_PROGRESS = 'inProgress',
  IS_DONE = 'isDone',
  IS_NOT_AVAILABLE = 'isNotAvailable',
}

export interface IJob {
  id: string;
  status: EJobStatus;
  name: string;
  description?: string;
  subjobs: TSubJob[];
  tsCreate: number;
  tsUpdate: number;
}

export interface TAudit {
  id: string;
  name: string;
  description?: string;
  jobs: IJob[];
  comment?: string;
  tsCreate: number;
  tsUpdate: number;
}

export enum EAuditSocketOutgoing {
  AUDITLIST_REPLACE = 's:auditlist.replace',
  AUDITLIST_REPLACE_ITEM = 's:auditlist.replace:item',
  ERR_MESSAGE = 's:err-message:common',
}

export enum EAuditSocketIncoming {
  CLIENT_CONNECT_TO_ROOM = 'c:gonna-be-connected-to-room',
  AUDIT_ADD = 'c:audit.add',
  AUDIT_REMOVE = 'c:audit.remove',
  AUDIT_UPDATE = 'c:audit.update',
  AUDIT_UPDATE_COMMENT = 'c:audit.update-comment',
  JOB_ADD = 'c:job.add',
  JOB_REMOVE = 'c:job.remove',
  JOB_TOGGLE_DONE = 'c:job.toggle-done',
  SUBJOB_ADD = 'c:subjob.add',
  SUBJOB_TOGGLE_DONE = 'c:subjob.toggle-done',
}

// Избранная страница (контур пользователя)
export interface IAuditRoomBookmark {
  tg_chat_id: string;
  label: string;
}

// Избранный конкретный аудит
export interface IAuditItemBookmark {
  tg_chat_id: string;
  auditId: string;
  auditName: string;
}

export type TAuditTemplateVariant = 'none' | '1' | '2';

export interface IAuditTemplateOption {
  value: TAuditTemplateVariant;
  label: string;
  description?: string;
}

export const AUDIT_TEMPLATE_OPTIONS: IAuditTemplateOption[] = [
  {
    value: 'none',
    label: 'Пустой аудит',
    description: 'Создать без предустановленных задач',
  },
  {
    value: '1',
    label: 'Стандартный шаблон №1',
    description: 'Базовый чек-лист (variant=1)',
  },
  {
    value: '2',
    label: 'Расширенный шаблон №2',
    description: 'Альтернативный чек-лист (variant=2)',
  },
];
