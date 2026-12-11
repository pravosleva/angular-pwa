export enum ETodoStatus {
  NO_STATUS = 'no_status',
  INFO = 'info',
  WARNING = 'warning',
  DANGER = 'danger',
  SUCCESS = 'success',
  IS_DONE = 'is_done',
}

export interface ITodoItem {
  label: string;
  description?: string;
  descr?: string;
  status: ETodoStatus;
  priority: number;
}

export interface ITodo extends ITodoItem {
  id: number;
  tg_chat_id: number;
  namespace: string;
  createdAt: string;
  updatedAt: string;
}

export interface ITodoPaginationMeta {
  pagination: {
    page: number;
    pageSize: number;
    pageCount: number;
    total: number;
  };
}

export const TODO_STATUS_LABELS: Record<ETodoStatus, string> = {
  [ETodoStatus.NO_STATUS]: 'Без статуса',
  [ETodoStatus.INFO]: 'К сведению',
  [ETodoStatus.DANGER]: 'В процессе',
  [ETodoStatus.WARNING]: 'Отложено',
  [ETodoStatus.SUCCESS]: 'Готово',
  [ETodoStatus.IS_DONE]: 'Завершено',
};

export enum ETodoSocketOutgoing {
  REPLACE_ALL = 's:todo-2023:replace-all',
  ITEM_ADDED = 's:todo-2023:todo-item-added',
  ITEM_REMOVED = 's:todo-2023:todo-item-removed',
  ITEM_UPDATED = 's:todo-2023:todo-item-updated',
  ERR_MESSAGE = 's:err-message:common',
}

export enum ETodoSocketIncoming {
  CLIENT_CONNECT_TO_ROOM = 'c:gonna-be-connected-to-room',
  REQUEST_PAGE = 'c:todo-2023:request-page',
  ADD_TODO_ITEM = 'c:todo-2023:add-todo-item',
  REMOVE_TODO_ITEM = 'c:todo-2023:remove-todo-item',
  UPDATE_TODO_ITEM = 'c:todo-2023:update-todo-item',
}
