import { useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGym } from "./context";
import { deleteSet, saveSet } from "./actions";
import type { SetRecord } from "./types";

export function SetRow({
  set,
  sessionId,
  exerciseId,
  index,
  previous,
  unitLabel,
  onCompleted,
  readOnly = false,
}: {
  set: SetRecord;
  sessionId: string;
  exerciseId: string;
  index: number;
  previous?: SetRecord | undefined;
  unitLabel: string;
  onCompleted?: () => void;
  readOnly?: boolean;
}) {
  const { run } = useGym();
  const [draft, setDraft] = useState(set);
  const save = (next: SetRecord) => {
    setDraft(next);
    void run(() => saveSet(next, sessionId, exerciseId));
  };
  const num = (value: string) =>
    Math.max(0, Number(value.replace(",", ".")) || 0);
  const previousLabel = previous
    ? unitLabel === "Segundos"
      ? `${previous.duration_seconds}s`
      : `${previous.weight_kg} × ${previous.reps}`
    : "—";

  return (
    <div className={`set-row ${draft.completed ? "completed" : ""}`}>
      <div className="set-grid">
        <span className="set-index">{index + 1}</span>
        <span className="text-center text-xs text-muted-foreground">
          {previousLabel}
        </span>
        <input
          aria-label={`${unitLabel} da série ${index + 1}`}
          inputMode="decimal"
          className="field"
          disabled={readOnly}
          value={
            unitLabel === "Segundos" ? draft.duration_seconds : draft.weight_kg
          }
          onChange={(event) =>
            setDraft(
              unitLabel === "Segundos"
                ? { ...draft, duration_seconds: num(event.target.value) }
                : { ...draft, weight_kg: num(event.target.value) },
            )
          }
          onBlur={() => save(draft)}
        />
        <input
          aria-label={`Repetições da série ${index + 1}`}
          inputMode="numeric"
          className="field"
          value={draft.reps}
          disabled={readOnly || unitLabel === "Segundos"}
          onChange={(event) =>
            setDraft({ ...draft, reps: Math.round(num(event.target.value)) })
          }
          onBlur={() => save(draft)}
        />
        <Button
          type="button"
          size="icon"
          variant={draft.completed ? "default" : "outline"}
          aria-label={`Concluir série ${index + 1}`}
          aria-pressed={draft.completed}
          disabled={readOnly}
          onClick={() => {
            const next = { ...draft, completed: !draft.completed };
            save(next);
            if (next.completed) onCompleted?.();
          }}
        >
          <Check />
        </Button>
        {readOnly ? (
          <span />
        ) : (
          <button
            type="button"
            aria-label={`Remover série ${index + 1}`}
            className="set-remove"
            onClick={() => run(() => deleteSet(sessionId, exerciseId, set.id))}
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>
      <div className="set-options">
        <label>
          <input
            type="checkbox"
            disabled={readOnly}
            checked={draft.warmup}
            onChange={(event) =>
              save({ ...draft, warmup: event.target.checked })
            }
          />{" "}
          Aquecimento
        </label>
        <label>
          RIR{" "}
          <input
            aria-label={`RIR da série ${index + 1}`}
            className="field"
            inputMode="numeric"
            disabled={readOnly}
            value={draft.rir ?? ""}
            onChange={(event) =>
              setDraft({
                ...draft,
                rir:
                  event.target.value === ""
                    ? null
                    : Math.min(10, Math.round(num(event.target.value))),
              })
            }
            onBlur={() => save(draft)}
          />
        </label>
      </div>
      <input
        className="set-note"
        disabled={readOnly}
        aria-label={`Observação da série ${index + 1}`}
        placeholder="Observação opcional"
        value={draft.notes}
        onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
        onBlur={() => save(draft)}
      />
    </div>
  );
}
