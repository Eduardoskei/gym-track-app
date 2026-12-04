import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Copy,
  Dumbbell,
  Edit3,
  ListPlus,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useGym } from "@/features/gymtrack/context";
import {
  archiveExercise,
  archivePlan,
  saveExercise,
  savePlan,
  type ExerciseInput,
  type PlannedExercise,
} from "@/features/gymtrack/actions";
import type { Exercise, Plan } from "@/features/gymtrack/types";
import {
  ConfirmAction,
  Empty,
  Loading,
  PageHead,
  pageMeta,
} from "@/features/gymtrack/ui";

export const Route = createFileRoute("/treinos")({
  head: () =>
    pageMeta("Treinos", "Crie fichas e gerencie seu catálogo de exercícios."),
  component: Workouts,
});

const weekDays = [
  [1, "Seg"],
  [2, "Ter"],
  [3, "Qua"],
  [4, "Qui"],
  [5, "Sex"],
  [6, "Sáb"],
  [0, "Dom"],
] as const;

function Workouts() {
  const gym = useGym();
  const [tab, setTab] = useState<"plans" | "exercises">("plans");
  const [query, setQuery] = useState("");
  const [editingPlan, setEditingPlan] = useState<Plan | "new" | null>(null);
  const [editingExercise, setEditingExercise] = useState<
    Exercise | "new" | null
  >(null);
  const [confirmation, setConfirmation] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    confirmVariant: "default" | "destructive";
    onConfirm: () => Promise<void>;
  } | null>(null);

  if (gym.loading) return <Loading />;
  if (!gym.user) {
    return (
      <div className="page-body">
        <PageHead
          title="Treinos"
          subtitle="Monte fichas e personalize seus exercícios."
        />
        <Empty
          icon={Dumbbell}
          title="Entre para criar seus treinos"
          description="Suas fichas e exercícios ficam protegidos na sua conta."
        >
          <Button onClick={() => gym.setAuthOpen(true)}>
            Entrar no GymTrack
          </Button>
        </Empty>
      </div>
    );
  }

  const plans = gym.data.plans.filter((plan) => !plan.archived);
  const exercises = gym.exercises.filter((exercise) =>
    `${exercise.name} ${exercise.equipment}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );

  return (
    <div className="page-body">
      <PageHead
        title="Treinos"
        subtitle="Planeje suas fichas e mantenha um catálogo que combina com sua rotina."
      >
        <Button
          onClick={() =>
            tab === "plans" ? setEditingPlan("new") : setEditingExercise("new")
          }
        >
          <Plus /> {tab === "plans" ? "Nova ficha" : "Novo exercício"}
        </Button>
      </PageHead>

      <div className="tabs-bar" role="tablist" aria-label="Conteúdo de treinos">
        <button
          className={`tab ${tab === "plans" ? "selected" : ""}`}
          role="tab"
          aria-selected={tab === "plans"}
          onClick={() => setTab("plans")}
        >
          Fichas
        </button>
        <button
          className={`tab ${tab === "exercises" ? "selected" : ""}`}
          role="tab"
          aria-selected={tab === "exercises"}
          onClick={() => setTab("exercises")}
        >
          Exercícios
        </button>
      </div>

      {tab === "plans" ? (
        plans.length ? (
          <div className="plan-grid">
            {plans.map((plan) => {
              const planned = gym.data.planExercises
                .filter((exercise) => exercise.workout_plan_id === plan.id)
                .sort((a, b) => a.position - b.position);
              return (
                <article className="plan-card" key={plan.id}>
                  <div className="flex items-start justify-between gap-3">
                    <span className="list-icon">
                      <Dumbbell />
                    </span>
                    <span className="badge-muted">
                      {planned.length} exercícios
                    </span>
                  </div>
                  <h2>{plan.name}</h2>
                  <p>{plan.description || "Sem descrição."}</p>
                  <div className="plan-exercises">
                    {planned.slice(0, 4).map((item) => (
                      <p key={item.id}>
                        {gym.exercises.find(
                          (exercise) => exercise.id === item.exercise_id,
                        )?.name ?? "Exercício arquivado"}
                        <span className="float-right">
                          {item.planned_sets}×{item.planned_reps}
                        </span>
                      </p>
                    ))}
                    {planned.length > 4 && (
                      <p>+ {planned.length - 4} exercícios</p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => setEditingPlan(plan)}>
                      <Edit3 /> Editar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void gym.run(
                          () =>
                            savePlan({
                              name: `${plan.name} — cópia`,
                              description: plan.description,
                              days: plan.days,
                              notes: plan.notes,
                              exercises: planned.map((item) => ({
                                exercise_id: item.exercise_id,
                                planned_sets: item.planned_sets,
                                planned_reps: item.planned_reps,
                                planned_weight: item.planned_weight,
                                rest_seconds: item.rest_seconds,
                              })),
                            }),
                          "Ficha duplicada",
                        )
                      }
                    >
                      <Copy /> Duplicar
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Arquivar ${plan.name}`}
                      onClick={() =>
                        setConfirmation({
                          title: `Arquivar “${plan.name}”?`,
                          description:
                            "A ficha sai da sua lista de treinos. As sessões já realizadas continuam no histórico.",
                          confirmLabel: "Arquivar ficha",
                          confirmVariant: "default",
                          onConfirm: async () => {
                            await gym.run(
                              () => archivePlan(plan.id, gym.user!.id),
                              "Ficha arquivada",
                            );
                          },
                        })
                      }
                    >
                      <Archive />
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <Empty
            icon={ListPlus}
            title="Crie sua primeira ficha"
            description="Organize exercícios, séries, repetições e descanso antes de começar."
          >
            <Button onClick={() => setEditingPlan("new")}>
              <Plus /> Nova ficha
            </Button>
          </Empty>
        )
      ) : (
        <section>
          <div className="toolbar">
            <label className="search-field">
              <Search />
              <span className="sr-only">Pesquisar exercícios</span>
              <input
                className="field"
                placeholder="Nome ou equipamento"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <span className="badge-muted">{exercises.length} encontrados</span>
          </div>
          {exercises.length ? (
            <div className="exercise-list">
              {exercises.map((exercise) => {
                const muscle = gym.muscles.find(
                  (item) => item.id === exercise.muscle_group_id,
                )?.name;
                return (
                  <article className="list-row" key={exercise.id}>
                    <span className="list-icon">
                      <SlidersHorizontal />
                    </span>
                    <div className="list-info">
                      <h3>{exercise.name}</h3>
                      <p>
                        {muscle || "Sem grupo"} · {exercise.equipment} ·{" "}
                        {recordingLabel(exercise.recording_type)}
                      </p>
                    </div>
                    {exercise.user_id ? (
                      <div className="flex gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Editar ${exercise.name}`}
                          onClick={() => setEditingExercise(exercise)}
                        >
                          <Edit3 />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Arquivar ${exercise.name}`}
                          onClick={() =>
                            setConfirmation({
                              title: `Arquivar “${exercise.name}”?`,
                              description:
                                "O exercício personalizado será removido do catálogo. Seus registros anteriores permanecem no histórico.",
                              confirmLabel: "Arquivar exercício",
                              confirmVariant: "default",
                              onConfirm: async () => {
                                await gym.run(
                                  () =>
                                    archiveExercise(exercise.id, gym.user!.id),
                                  "Exercício arquivado",
                                );
                              },
                            })
                          }
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    ) : (
                      <span className="badge-green">Catálogo</span>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <Empty
              title="Nada encontrado"
              description="Tente buscar por outro nome ou equipamento."
            />
          )}
        </section>
      )}

      {editingPlan && (
        <PlanDialog
          key={editingPlan === "new" ? "new" : editingPlan.id}
          plan={editingPlan === "new" ? undefined : editingPlan}
          onClose={() => setEditingPlan(null)}
        />
      )}
      {editingExercise && (
        <ExerciseDialog
          key={editingExercise === "new" ? "new" : editingExercise.id}
          exercise={editingExercise === "new" ? undefined : editingExercise}
          onClose={() => setEditingExercise(null)}
        />
      )}
      <ConfirmAction
        open={Boolean(confirmation)}
        title={confirmation?.title ?? "Confirmar ação"}
        description={confirmation?.description ?? ""}
        confirmLabel={confirmation?.confirmLabel ?? "Confirmar"}
        confirmVariant={confirmation?.confirmVariant ?? "destructive"}
        onClose={() => setConfirmation(null)}
        onConfirm={async () => {
          if (!confirmation) return;
          await confirmation.onConfirm();
          setConfirmation(null);
        }}
      />
    </div>
  );
}

function PlanDialog({
  plan,
  onClose,
}: {
  plan: Plan | undefined;
  onClose: () => void;
}) {
  const gym = useGym();
  const initial = useMemo<PlannedExercise[]>(
    () =>
      plan
        ? gym.data.planExercises
            .filter((exercise) => exercise.workout_plan_id === plan.id)
            .sort((a, b) => a.position - b.position)
            .map((exercise) => ({
              exercise_id: exercise.exercise_id,
              planned_sets: exercise.planned_sets,
              planned_reps: exercise.planned_reps,
              planned_weight: exercise.planned_weight,
              rest_seconds: exercise.rest_seconds,
            }))
        : [],
    [gym.data.planExercises, plan],
  );
  const [items, setItems] = useState(initial);
  const [selected, setSelected] = useState(gym.exercises[0]?.id ?? "");
  const [busy, setBusy] = useState(false);

  const update = (index: number, patch: Partial<PlannedExercise>) =>
    setItems((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    );
  const move = (index: number, direction: -1 | 1) =>
    setItems((current) => {
      const next = [...current];
      const destination = index + direction;
      if (!next[destination]) return current;
      const currentItem = next[index]!;
      next[index] = next[destination]!;
      next[destination] = currentItem;
      return next;
    });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="mobile-dialog max-w-3xl max-h-[90dvh] overflow-y-auto">
        <DialogTitle>{plan ? "Editar ficha" : "Nova ficha"}</DialogTitle>
        <DialogDescription>
          Defina o plano. Sessões antigas não serão alteradas.
        </DialogDescription>
        <form
          className="form-stack"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            const form = new FormData(event.currentTarget);
            const ok = await gym.run(
              () =>
                savePlan(
                  {
                    name: String(form.get("name")),
                    description: String(form.get("description") ?? ""),
                    notes: String(form.get("notes") ?? ""),
                    days: weekDays
                      .filter(([value]) => form.has(`day-${value}`))
                      .map(([value]) => value),
                    exercises: items,
                  },
                  plan?.id,
                ),
              plan ? "Ficha atualizada" : "Ficha criada",
            );
            setBusy(false);
            if (ok) onClose();
          }}
        >
          <div className="form-grid">
            <label>
              <span className="field-label">Nome da ficha</span>
              <input
                className="field"
                name="name"
                required
                maxLength={120}
                defaultValue={plan?.name}
                placeholder="Ex.: Treino A — Peito e tríceps"
              />
            </label>
            <label>
              <span className="field-label">Descrição</span>
              <input
                className="field"
                name="description"
                defaultValue={plan?.description}
                placeholder="Foco ou objetivo do treino"
              />
            </label>
            <fieldset className="full-field">
              <legend className="field-label">Dias associados</legend>
              <div className="day-picker">
                {weekDays.map(([value, label]) => (
                  <label key={value} className="day-chip">
                    <input
                      type="checkbox"
                      name={`day-${value}`}
                      defaultChecked={plan?.days.includes(value)}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <div className="plan-builder">
            <div className="panel-head">
              <div>
                <h3 className="panel-title">Exercícios</h3>
                <p className="panel-subtitle">
                  A ordem abaixo será usada durante o treino.
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <select
                className="field"
                value={selected}
                onChange={(event) => setSelected(event.target.value)}
                aria-label="Exercício para adicionar"
              >
                {gym.exercises.map((exercise) => (
                  <option key={exercise.id} value={exercise.id}>
                    {exercise.name}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  selected &&
                  setItems((current) => [
                    ...current,
                    {
                      exercise_id: selected,
                      planned_sets: 3,
                      planned_reps: 10,
                      planned_weight: null,
                      rest_seconds: 60,
                    },
                  ])
                }
              >
                <Plus /> Adicionar
              </Button>
            </div>
            {items.map((item, index) => (
              <div className="planned-row" key={`${item.exercise_id}-${index}`}>
                <div className="planned-name">
                  <strong>
                    {gym.exercises.find(
                      (exercise) => exercise.id === item.exercise_id,
                    )?.name ?? "Exercício"}
                  </strong>
                  <span>#{index + 1}</span>
                </div>
                <label>
                  <span>Séries</span>
                  <input
                    className="field"
                    inputMode="numeric"
                    type="number"
                    min={1}
                    max={20}
                    value={item.planned_sets}
                    onChange={(event) =>
                      update(index, {
                        planned_sets: Number(event.target.value),
                      })
                    }
                  />
                </label>
                <label>
                  <span>Reps</span>
                  <input
                    className="field"
                    inputMode="numeric"
                    type="number"
                    min={1}
                    max={100}
                    value={item.planned_reps}
                    onChange={(event) =>
                      update(index, {
                        planned_reps: Number(event.target.value),
                      })
                    }
                  />
                </label>
                <label>
                  <span>Carga kg</span>
                  <input
                    className="field"
                    inputMode="decimal"
                    type="number"
                    min={0}
                    step="0.5"
                    value={item.planned_weight ?? ""}
                    onChange={(event) =>
                      update(index, {
                        planned_weight:
                          event.target.value === ""
                            ? null
                            : Number(event.target.value),
                      })
                    }
                  />
                </label>
                <label>
                  <span>Descanso</span>
                  <input
                    className="field"
                    inputMode="numeric"
                    type="number"
                    min={0}
                    max={600}
                    value={item.rest_seconds}
                    onChange={(event) =>
                      update(index, {
                        rest_seconds: Number(event.target.value),
                      })
                    }
                  />
                </label>
                <div className="planned-actions">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={index === 0}
                    aria-label="Mover exercício para cima"
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={index === items.length - 1}
                    aria-label="Mover exercício para baixo"
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Remover exercício"
                    onClick={() =>
                      setItems((current) =>
                        current.filter((_, itemIndex) => itemIndex !== index),
                      )
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
            ))}
            {!items.length && (
              <div className="builder-empty">
                Adicione pelo menos um exercício.
              </div>
            )}
          </div>
          <label>
            <span className="field-label">Observações</span>
            <textarea
              className="field"
              name="notes"
              defaultValue={plan?.notes}
              placeholder="Ajustes, técnicas ou lembretes"
            />
          </label>
          <div className="dialog-actions">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy || !items.length}>
              {busy ? "Salvando…" : "Salvar ficha"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ExerciseDialog({
  exercise,
  onClose,
}: {
  exercise: Exercise | undefined;
  onClose: () => void;
}) {
  const gym = useGym();
  const linked = gym.exerciseMuscles
    .filter((item) => item.exercise_id === exercise?.id)
    .map((item) => item.muscle_group_id);
  const [primary, setPrimary] = useState(
    exercise?.muscle_group_id ?? gym.muscles[0]?.id ?? "",
  );
  const [secondary, setSecondary] = useState(
    linked.filter((id) => id !== primary),
  );
  const [busy, setBusy] = useState(false);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="mobile-dialog max-w-xl max-h-[90dvh] overflow-y-auto">
        <DialogTitle>
          {exercise ? "Editar exercício" : "Novo exercício"}
        </DialogTitle>
        <DialogDescription>
          Exercícios personalizados ficam disponíveis apenas para você.
        </DialogDescription>
        <form
          className="form-stack"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            const form = new FormData(event.currentTarget);
            const input: ExerciseInput = {
              name: String(form.get("name")),
              description: String(form.get("description") ?? ""),
              muscle_group_id: primary || null,
              secondary_muscle_ids: secondary,
              equipment: String(form.get("equipment")),
              exercise_type: String(form.get("exercise_type")),
              recording_type: String(
                form.get("recording_type"),
              ) as ExerciseInput["recording_type"],
            };
            const ok = await gym.run(
              () => saveExercise(gym.user!.id, input, exercise?.id),
              exercise ? "Exercício atualizado" : "Exercício criado",
            );
            setBusy(false);
            if (ok) onClose();
          }}
        >
          <div className="form-grid">
            <label className="full-field">
              <span className="field-label">Nome</span>
              <input
                className="field"
                name="name"
                required
                maxLength={120}
                defaultValue={exercise?.name}
              />
            </label>
            <label>
              <span className="field-label">Grupo principal</span>
              <select
                className="field"
                value={primary}
                onChange={(event) => {
                  setPrimary(event.target.value);
                  setSecondary((current) =>
                    current.filter((id) => id !== event.target.value),
                  );
                }}
              >
                {gym.muscles.map((muscle) => (
                  <option key={muscle.id} value={muscle.id}>
                    {muscle.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="field-label">Tipo de registro</span>
              <select
                className="field"
                name="recording_type"
                defaultValue={exercise?.recording_type ?? "load"}
              >
                <option value="load">Carga e repetições</option>
                <option value="bodyweight">Peso corporal</option>
                <option value="duration">Duração</option>
              </select>
            </label>
            <label>
              <span className="field-label">Equipamento</span>
              <input
                className="field"
                name="equipment"
                required
                defaultValue={exercise?.equipment ?? "Halteres"}
              />
            </label>
            <label>
              <span className="field-label">Tipo</span>
              <input
                className="field"
                name="exercise_type"
                required
                defaultValue={exercise?.exercise_type ?? "Composto"}
              />
            </label>
            <fieldset className="full-field">
              <legend className="field-label">Grupos secundários</legend>
              <div className="muscle-picker">
                {gym.muscles
                  .filter((muscle) => muscle.id !== primary)
                  .map((muscle) => (
                    <label key={muscle.id}>
                      <input
                        type="checkbox"
                        checked={secondary.includes(muscle.id)}
                        onChange={(event) =>
                          setSecondary((current) =>
                            event.target.checked
                              ? [...current, muscle.id]
                              : current.filter((id) => id !== muscle.id),
                          )
                        }
                      />{" "}
                      {muscle.name}
                    </label>
                  ))}
              </div>
            </fieldset>
            <label className="full-field">
              <span className="field-label">Descrição opcional</span>
              <textarea
                className="field"
                name="description"
                defaultValue={exercise?.description ?? ""}
              />
            </label>
          </div>
          <div className="dialog-actions">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Salvando…" : "Salvar exercício"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function recordingLabel(value: string) {
  if (value === "duration") return "Duração";
  if (value === "bodyweight") return "Peso corporal";
  return "Carga e repetições";
}
