const VIEWS = ["semana", "areas", "sem-data", "recorrentes", "concluidas"] as const;
export type TasksViewId = (typeof VIEWS)[number];

export const isTasksView = (value: unknown): value is TasksViewId => VIEWS.includes(value as TasksViewId);
