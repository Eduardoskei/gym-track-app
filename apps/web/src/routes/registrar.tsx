import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  CircleStop,
  Clock3,
  Dumbbell,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  TimerReset,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGym } from "@/features/gymtrack/context";
import {
  addSessionExercise,
  createSet,
  removeSessionExercise,
  startSession,
  updateSession,
} from "@/features/gymtrack/actions";
import { SetRow } from "@/features/gymtrack/set-editor";
import {
  ConfirmAction,
  Empty,
  Loading,
  PageHead,
  pageMeta,
} from "@/features/gymtrack/ui";
import {
  clock,
  dateLabel,
  elapsed,
  exerciseSets,
  number,
  records,
  sessionStats,
} from "@/features/gymtrack/metrics";
import type {
  Session,
  SessionExercise,
  SetRecord,
} from "@/features/gymtrack/types";

export const Route = createFileRoute("/registrar")({
  head: () =>
    pageMeta("Registrar treino", "Registre cada série com poucos toques."),
  component: RegisterWorkout,
});

function RegisterWorkout() {
  const gym = useGym();
  const [busy, setBusy] = useState(false);
  const [finishedId, setFinishedId] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [rest, setRest] = useState<{ remaining: number; total: number } | null>(
    null,
  );

  const active = gym.data.sessions.find(
    (session) => session.status === "active" || session.status === "paused",
  );
  useEffect(() => {
    if (!active || active.status !== "active") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  useEffect(() => {
    if (!rest?.remaining) return;
    const timer = window.setInterval(
      () =>
        setRest(
          (current) =>
            current &&
            (current.remaining > 1
              ? { ...current, remaining: current.remaining - 1 }
              : null),
        ),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [rest?.remaining]);

  if (gym.loading) return <Loading />;
  if (!gym.user) {
    return (
      <div className="page-body">
        <PageHead
          title="Registrar treino"
          subtitle="Seu treino salvo série por série."
        />
        <Empty
          icon={Play}
          title="Entre antes de começar"
          description="Assim seu progresso fica salvo mesmo se você atualizar ou fechar a página."
        >
          <Button onClick={() => gym.setAuthOpen(true)}>
            Entrar no GymTrack
          </Button>
        </Empty>
      </div>
    );
  }

  const finished = finishedId
    ? gym.data.sessions.find((session) => session.id === finishedId)
    : null;
  if (finished)
    return (
      <WorkoutSummary session={finished} onClose={() => setFinishedId(null)} />
    );
  if (!active) {
    const plans = gym.data.plans.filter((plan) => !plan.archived);
    const begin = async (planId?: string) => {
      setBusy(true);
      const plan = plans.find((item) => item.id === planId);
      await gym.run(
        () =>
          startSession(
            gym.user!.id,
            gym.data,
            gym.exercises,
            gym.muscles,
            plan,
          ),
        plan ? `${plan.name} iniciado` : "Treino livre iniciado",
      );
      setBusy(false);
    };
    return (
      <div className="page-body">
        <PageHead
          title="Começar treino"
          subtitle="Escolha uma ficha ou monte um treino livre durante a sessão."
        >
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void begin()}
          >
            <Plus /> Treino livre
          </Button>
        </PageHead>
        {plans.length ? (
          <div className="start-grid">
            {plans.map((plan) => {
              const items = gym.data.planExercises.filter(
                (exercise) => exercise.workout_plan_id === plan.id,
              );
              return (
                <button
                  className="start-card"
                  key={plan.id}
                  disabled={busy}
                  onClick={() => void begin(plan.id)}
                >
                  <span className="list-icon">
                    <Dumbbell />
                  </span>
                  <span>
                    <strong>{plan.name}</strong>
                    <small>
                      {items.length} exercícios ·{" "}
                      {items.reduce((sum, item) => sum + item.planned_sets, 0)}{" "}
                      séries planejadas
                    </small>
                  </span>
                  <Play />
                </button>
              );
            })}
          </div>
        ) : (
          <Empty
            icon={Dumbbell}
            title="Nenhuma ficha criada"
            description="Você pode começar livre agora ou preparar uma ficha primeiro."
          >
            <div className="flex flex-wrap justify-center gap-2">
              <Button disabled={busy} onClick={() => void begin()}>
                <Play /> Começar livre
              </Button>
              <Button asChild variant="outline">
                <Link to="/treinos">Criar ficha</Link>
              </Button>
            </div>
          </Empty>
        )}
      </div>
    );
  }

  return (
    <ActiveWorkout
      session={active}
      now={now}
      rest={rest}
      setRest={setRest}
      busy={busy}
      setBusy={setBusy}
      onFinished={setFinishedId}
    />
  );
}

function ActiveWorkout({
  session,
  now,
  rest,
  setRest,
  busy,
  setBusy,
  onFinished,
}: {
  session: Session;
  now: number;
  rest: { remaining: number; total: number } | null;
  setRest: (value: { remaining: number; total: number } | null) => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
  onFinished: (id: string) => void;
}) {
  const gym = useGym();
  const [exerciseId, setExerciseId] = useState(gym.exercises[0]?.id ?? "");
  const sessionExercises = gym.data.sessionExercises
    .filter((exercise) => exercise.workout_session_id === session.id)
    .sort((a, b) => a.position - b.position);
  const completedSets = sessionExercises
    .flatMap((exercise) => exerciseSets(gym.data, exercise))
    .filter((set) => set.completed).length;
  const available = gym.exercises.filter(
    (exercise) =>
      !sessionExercises.some((item) => item.exercise_id === exercise.id),
  );
  const [confirmation, setConfirmation] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    confirmVariant: "default" | "destructive";
    onConfirm: () => Promise<void>;
  } | null>(null);

  const commitStatus = async (
    status: "active" | "paused" | "completed" | "cancelled",
  ) => {
    setBusy(true);
    const ok = await gym.run(
      () => updateSession(session, status),
      status === "completed" ? "Treino finalizado" : undefined,
    );
    setBusy(false);
    if (ok && status === "completed") onFinished(session.id);
  };
  const changeStatus = (
    status: "active" | "paused" | "completed" | "cancelled",
  ) => {
    if (status === "cancelled" || status === "completed") {
      setConfirmation(
        status === "cancelled"
          ? {
              title: "Cancelar este treino?",
              description:
                "As séries registradas serão mantidas como sessão cancelada e não entrarão nos indicadores de treinos concluídos.",
              confirmLabel: "Cancelar treino",
              confirmVariant: "destructive",
              onConfirm: () => commitStatus(status),
            }
          : {
              title: "Finalizar este treino?",
              description: `Você registrou ${completedSets} ${completedSets === 1 ? "série concluída" : "séries concluídas"}. A sessão será salva no seu histórico.`,
              confirmLabel: "Finalizar treino",
              confirmVariant: "default",
              onConfirm: () => commitStatus(status),
            },
      );
      return;
    }
    void commitStatus(status);
  };

  return (
    <div className="page-body workout-mode">
      <div className="workout-header">
        <div>
          <span className="eyebrow">Treino em andamento</span>
          <h1>{session.name}</h1>
          <p>
            {dateLabel(session.started_at)} · {completedSets} séries concluídas
          </p>
        </div>
        <div
          className="session-clock"
          aria-label={`Duração ${clock(elapsed(session, now))}`}
        >
          <Clock3 /> {clock(elapsed(session, now))}
        </div>
      </div>

      <div className="workout-actions">
        {session.status === "active" ? (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void changeStatus("paused")}
          >
            <Pause /> Pausar
          </Button>
        ) : (
          <Button disabled={busy} onClick={() => void changeStatus("active")}>
            <Play /> Retomar
          </Button>
        )}
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => void changeStatus("cancelled")}
        >
          <CircleStop /> Cancelar
        </Button>
        <Button
          disabled={busy || !completedSets}
          onClick={() => void changeStatus("completed")}
        >
          <Square /> Finalizar
        </Button>
      </div>

      {rest && (
        <div className="timer-strip" role="timer">
          <div>
            <TimerReset />
            <span>
              <strong>Descanso</strong>
              <small>Próxima série quando estiver pronto</small>
            </span>
          </div>
          <strong>{clock(rest.remaining).slice(3)}</strong>
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                setRest({
                  remaining: rest.remaining + 30,
                  total: rest.total + 30,
                })
              }
            >
              +30s
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setRest(null)}>
              Pular
            </Button>
          </div>
        </div>
      )}

      {session.status === "paused" && (
        <div className="paused-banner">
          <Pause /> Treino pausado. O cronômetro está parado.
        </div>
      )}

      <div className="session-list">
        {sessionExercises.map((exercise) => (
          <ExerciseLogger
            key={exercise.id}
            exercise={exercise}
            onRequestRemove={() =>
              setConfirmation({
                title: `Remover “${exercise.name}” desta sessão?`,
                description:
                  "O exercício e suas séries serão removidos desta sessão em andamento.",
                confirmLabel: "Remover exercício",
                confirmVariant: "destructive",
                onConfirm: async () => {
                  await gym.run(() =>
                    removeSessionExercise(
                      exercise.workout_session_id,
                      exercise.id,
                    ),
                  );
                },
              })
            }
            onRest={() =>
              exercise.rest_seconds > 0 &&
              setRest({
                remaining: exercise.rest_seconds,
                total: exercise.rest_seconds,
              })
            }
          />
        ))}
      </div>

      <section className="add-exercise-bar">
        <div>
          <h2>Adicionar exercício</h2>
          <p>Útil para ajustes durante o treino ou para uma sessão livre.</p>
        </div>
        <div className="flex gap-2 min-w-0">
          <select
            className="field"
            value={exerciseId}
            onChange={(event) => setExerciseId(event.target.value)}
            aria-label="Exercício para adicionar"
          >
            {available.map((exercise) => (
              <option key={exercise.id} value={exercise.id}>
                {exercise.name}
              </option>
            ))}
          </select>
          <Button
            type="button"
            variant="outline"
            disabled={!available.length}
            onClick={() => {
              const exercise =
                gym.exercises.find((item) => item.id === exerciseId) ??
                available[0];
              if (!exercise) return;
              const muscle =
                gym.muscles.find((item) => item.id === exercise.muscle_group_id)
                  ?.name ?? "";
              void gym.run(
                () =>
                  addSessionExercise(
                    gym.user!.id,
                    session,
                    exercise,
                    muscle,
                    sessionExercises.length,
                  ),
                "Exercício adicionado",
              );
            }}
          >
            <Plus /> Adicionar
          </Button>
        </div>
      </section>
      <ConfirmAction
        open={Boolean(confirmation)}
        title={confirmation?.title ?? "Confirmar ação"}
        description={confirmation?.description ?? ""}
        confirmLabel={confirmation?.confirmLabel ?? "Confirmar"}
        confirmVariant={confirmation?.confirmVariant ?? "destructive"}
        busy={busy}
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

function ExerciseLogger({
  exercise,
  onRest,
  onRequestRemove,
}: {
  exercise: SessionExercise;
  onRest: () => void;
  onRequestRemove: () => void;
}) {
  const gym = useGym();
  const sets = exerciseSets(gym.data, exercise);
  const previous = previousSets(
    gym.data.sessions,
    gym.data.sessionExercises,
    gym.data.sets,
    exercise,
  );
  const unit = exercise.recording_type === "duration" ? "Segundos" : "Carga";
  return (
    <section className="session-exercise">
      <div className="exercise-log-head">
        <div>
          <span className="badge-muted">
            {exercise.muscle_group || "Exercício"}
          </span>
          <h2>{exercise.name}</h2>
          <p>
            {exercise.rest_seconds
              ? `${exercise.rest_seconds}s de descanso`
              : "Sem descanso automático"}
          </p>
        </div>
        <div className="flex gap-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              void gym.run(() =>
                createSet(
                  exercise.workout_session_id,
                  exercise.id,
                  sets.length,
                ),
              )
            }
          >
            <Plus /> Série
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={`Remover ${exercise.name}`}
            onClick={onRequestRemove}
          >
            <Trash2 />
          </Button>
        </div>
      </div>
      <div className="set-grid headers">
        <span>#</span>
        <span>Anterior</span>
        <span>{unit}</span>
        <span>Reps</span>
        <span>Feita</span>
        <span />
      </div>
      {sets.map((set, index) => (
        <SetRow
          key={set.id}
          set={set}
          sessionId={exercise.workout_session_id}
          exerciseId={exercise.id}
          index={index}
          previous={previous[index]}
          unitLabel={unit}
          onCompleted={onRest}
        />
      ))}
    </section>
  );
}

function previousSets(
  sessions: Session[],
  exercises: SessionExercise[],
  sets: SetRecord[],
  current: SessionExercise,
) {
  const sessionIds = sessions
    .filter((session) => session.status === "completed")
    .sort((a, b) => b.started_at.localeCompare(a.started_at))
    .map((session) => session.id);
  const previousExercise = sessionIds
    .flatMap((sessionId) =>
      exercises.filter((exercise) => exercise.workout_session_id === sessionId),
    )
    .find((exercise) =>
      current.exercise_id
        ? exercise.exercise_id === current.exercise_id
        : exercise.name === current.name,
    );
  return previousExercise
    ? sets
        .filter(
          (set) => set.workout_session_exercise_id === previousExercise.id,
        )
        .sort((a, b) => a.position - b.position)
    : [];
}

function WorkoutSummary({
  session,
  onClose,
}: {
  session: Session;
  onClose: () => void;
}) {
  const gym = useGym();
  const stats = sessionStats(gym.data, session);
  const sessionRecords = records(gym.data).filter(
    (record) => record.sessionId === session.id,
  );
  return (
    <div className="page-body summary-page">
      <span className="summary-icon">
        <CheckCircle2 />
      </span>
      <span className="eyebrow">Treino concluído</span>
      <h1>{session.name}</h1>
      <p>{dateLabel(session.started_at)}</p>
      <div className="summary-metrics">
        <div>
          <strong>{number(stats.minutes)}</strong>
          <span>minutos</span>
        </div>
        <div>
          <strong>{stats.exercises}</strong>
          <span>exercícios</span>
        </div>
        <div>
          <strong>{stats.sets}</strong>
          <span>séries</span>
        </div>
        <div>
          <strong>{number(stats.volume)}</strong>
          <span>kg de volume</span>
        </div>
        <div>
          <strong>{stats.reps}</strong>
          <span>repetições</span>
        </div>
        <div>
          <strong>{sessionRecords.length}</strong>
          <span>recordes</span>
        </div>
      </div>
      {sessionRecords.length > 0 && (
        <div className="record-callout">
          <RotateCcw />
          <div>
            <strong>
              {sessionRecords.length === 1
                ? "Novo recorde pessoal"
                : `${sessionRecords.length} novos recordes`}
            </strong>
            <p>
              {sessionRecords
                .map((record) => `${record.type}: ${record.name}`)
                .join(" · ")}
            </p>
          </div>
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={onClose}>Voltar ao início</Button>
        <Button asChild variant="outline">
          <Link to="/historico">Ver histórico</Link>
        </Button>
      </div>
    </div>
  );
}
