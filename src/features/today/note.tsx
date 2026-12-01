"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { saveNoteAction } from "@/actions/day";
import { Section } from "@/components/section";
import { useDashboard } from "@/features/dashboard/context";

const SAVE_AFTER_MS = 1200;

/** Anotação livre do dia. Salva sozinha, e o Jarvis leva em conta na conversa. */
export function Note() {
  const { data } = useDashboard();
  const [text, setText] = useState(data.note);
  const saved = useRef(data.note);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");

  const save = useCallback(async (value: string) => {
    if (value === saved.current) return;
    const before = saved.current;
    saved.current = value;
    setState("saving");
    try {
      await saveNoteAction(value);
      setState("saved");
    } catch {
      saved.current = before;
      setState("idle");
      toast.error("Não foi possível salvar a anotação.");
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void save(text), SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [save, text]);

  return (
    <Section title="Anotação do dia" aside={state === "saving" ? "salvando" : state === "saved" ? "salva" : null}>
      <textarea
        rows={3}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setState("idle");
        }}
        onBlur={() => void save(text)}
        placeholder="O que o Jarvis deve lembrar hoje"
        aria-label="Anotação do dia"
        maxLength={5000}
        className="field-sizing-content min-h-20 w-full resize-none border-b bg-transparent pb-3 text-[15px] leading-6 text-ink placeholder:text-ink-3 focus:border-arc focus:outline-none"
      />
    </Section>
  );
}
