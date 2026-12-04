"use client";

import { createContext, type ReactNode, useContext, useTransition } from "react";
import { useForm, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import type { PersonalTask } from "@/@types/dashboard";
import { updateMeetingTaskAction, updateTaskItemAction } from "@/actions/tasks";
import { type TaskFormData, taskFormSchema, type TaskFormValues } from "@/utils/validations/task-schema";

interface FormTaskContextType {
  form: UseFormReturn<TaskFormValues, unknown, TaskFormData>;
  task: PersonalTask;
  /** Tarefa criada aqui (todos os campos) ou vinda de reunião (só texto e dia). */
  local: boolean;
  saving: boolean;
  submit: (e?: React.BaseSyntheticEvent) => Promise<void>;
  cancel: () => void;
}

const FormTaskContext = createContext<FormTaskContextType | null>(null);

/** Estado e envio do formulário de edição de uma tarefa. */
export function FormTaskProvider({ task, onDone, children }: { task: PersonalTask; onDone: () => void; children: ReactNode }) {
  const local = task.source === "local";
  const [saving, startSave] = useTransition();

  const form = useForm<TaskFormValues, unknown, TaskFormData>({
    resolver: zodResolver(taskFormSchema),
    defaultValues: {
      title: task.title,
      area: task.area ?? "",
      when: (local ? task.when : task.date) ?? "",
      due: (local && task.dueDate) || "",
      priority: task.priority ?? "",
      minutes: task.minutes?.toString() ?? "",
      time: task.time ?? "",
      repeat: task.repeat,
    },
  });

  const save = (data: TaskFormData) =>
    startSave(async () => {
      const result = local
        ? await updateTaskItemAction(task.id, {
            title: data.title,
            area: data.area,
            when: data.when,
            due: data.due,
            priority: data.priority,
            effort: task.effort,
            repeat: data.repeat,
            minutes: data.minutes,
            time: data.time,
          }).catch(() => null)
        : await updateMeetingTaskAction(task.id, { title: data.title, date: data.when }).catch(() => null);

      if (!result?.ok) return void toast.error(result?.error ?? "Não foi possível salvar a tarefa.");
      toast.success("Tarefa atualizada.");
      onDone();
    });

  return (
    <FormTaskContext.Provider value={{ form, task, local, saving, submit: form.handleSubmit(save), cancel: onDone }}>
      {children}
    </FormTaskContext.Provider>
  );
}

export function useFormTask() {
  const context = useContext(FormTaskContext);
  if (!context) throw new Error("useFormTask precisa estar dentro de FormTaskProvider.");
  return context;
}
