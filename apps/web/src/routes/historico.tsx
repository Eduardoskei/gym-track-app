import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { addDays, format, startOfMonth, startOfWeek } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarDays, Download, Edit3, Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useGym } from "@/features/gymtrack/context";
import { deleteSession, saveSessionDetails } from "@/features/gymtrack/actions";
import { SetRow } from "@/features/gymtrack/set-editor";
import {
  ConfirmAction,
  Empty,
  Loading,
  PageHead,
  pageMeta,
} from "@/features/gymtrack/ui";
import {
  dateLabel,
  downloadCsv,
  exerciseSets,
  number,
  records,
  sessionStats,
} from "@/features/gymtrack/metrics";
import type { Session } from "@/features/gymtrack/types";

export const Route = createFileRoute("/historico")({
  head: () =>
    pageMeta("Histórico", "Consulte, edite e exporte suas sessões de treino."),
  component: History,
});

function History() {
  const gym = useGym();
  const [query, setQuery] = useState("");
  const [planId, setPlanId] = useState("");
  const [month, setMonth] = useState(format(new Date(), "yyyy-MM"));
  const [date, setDate] = useState("");
  const [detail, setDetail] = useState<Session | null>(null);
  const [deleting, setDeleting] = useState<Session | null>(null);
  if (gym.loading) return <Loading />;
  if (!gym.user)
    return (
      <div className="page-body">
        <PageHead
          title="Histórico"
          subtitle="Todas as sessões e séries registradas."
        />
        <Empty
          icon={CalendarDays}
          title="Entre para acessar seu histórico"
          description="Seus registros ficam privados na sua conta."
        />
      </div>
    );

  const all = gym.data.sessions.filter(
    (session) => session.status === "completed",
  );
  const list = all.filter(
    (session) =>
      session.name.toLowerCase().includes(query.toLowerCase()) &&
      (!planId || session.workout_plan_id === planId) &&
      (!date || format(new Date(session.started_at), "yyyy-MM-dd") === date),
  );
  const exportCsv = () =>
    downloadCsv("gymtrack-treinos.csv", [
      [
        "Data",
        "Treino",
        "Exercício",
        "Série",
        "Carga (kg)",
        "Repetições",
        "Duração (s)",
        "Aquecimento",
        "RIR",
        "Observação",
        "Concluída",
      ],
      ...list.flatMap((session) =>
        gym.data.sessionExercises
          .filter((exercise) => exercise.workout_session_id === session.id)
          .flatMap((exercise) =>
            exerciseSets(gym.data, exercise).map((set) => [
              dateLabel(session.started_at),
              session.name,
              exercise.name,
              set.position + 1,
              set.weight_kg,
              set.reps,
              set.duration_seconds,
              set.warmup ? "Sim" : "Não",
              set.rir,
              set.notes,
              set.completed ? "Sim" : "Não",
            ]),
          ),
      ),
    ]);

  return (
    <div className="page-body">
      <PageHead
        title="Histórico"
        subtitle="Revise sessões, corrija séries e exporte seus dados."
      >
        <Button variant="outline" disabled={!list.length} onClick={exportCsv}>
          <Download /> Exportar CSV
        </Button>
      </PageHead>
      <div className="history-layout">
        <aside className="history-calendar">
          <div className="calendar-head">
            <div>
              <h2>Calendário</h2>
              <p>Dias com treino concluído</p>
            </div>
            <input
              className="field"
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
              aria-label="Mês do calendário"
            />
          </div>
          <MonthCalendar
            month={month}
            sessions={all}
            selected={date}
            onSelect={(value) => setDate(value === date ? "" : value)}
          />
          {date && (
            <Button
              className="w-full"
              variant="ghost"
              size="sm"
              onClick={() => setDate("")}
            >
              <X /> Limpar dia selecionado
            </Button>
          )}
        </aside>
        <section className="history-content">
          <div className="toolbar history-toolbar">
            <label className="search-field">
              <Search />
              <span className="sr-only">Pesquisar treino</span>
              <input
                className="field"
                placeholder="Pesquisar treino"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <select
              className="field"
              value={planId}
              onChange={(event) => setPlanId(event.target.value)}
              aria-label="Filtrar por ficha"
            >
              <option value="">Todas as fichas</option>
              {gym.data.plans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.name}
                </option>
              ))}
            </select>
          </div>
          {list.length ? (
            list.map((session) => {
              const stats = sessionStats(gym.data, session);
              const prs = records(gym.data).filter(
                (record) => record.sessionId === session.id,
              ).length;
              return (
                <article className="history-row" key={session.id}>
                  <span className="history-date">
                    <strong>
                      {format(new Date(session.started_at), "dd")}
                    </strong>
                    <small>
                      {format(new Date(session.started_at), "MMM", {
                        locale: ptBR,
                      }).replace(".", "")}
                    </small>
                  </span>
                  <div className="list-info">
                    <h3>{session.name}</h3>
                    <p>
                      {number(stats.minutes)} min · {stats.exercises} exercícios
                      · {stats.sets} séries · {stats.reps} repetições
                    </p>
                    {prs > 0 && (
                      <span className="badge-green">
                        {prs} {prs === 1 ? "recorde" : "recordes"}
                      </span>
                    )}
                  </div>
                  <div className="list-value">
                    {number(stats.volume)} kg<small>volume</small>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Detalhar ${session.name}`}
                    onClick={() => setDetail(session)}
                  >
                    <Edit3 />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Excluir ${session.name}`}
                    onClick={() => setDeleting(session)}
                  >
                    <Trash2 />
                  </Button>
                </article>
              );
            })
          ) : (
            <Empty
              title="Nenhuma sessão"
              description={
                date || query || planId
                  ? "Nenhum treino corresponde aos filtros escolhidos."
                  : "Seus treinos concluídos aparecerão aqui."
              }
            />
          )}
        </section>
      </div>
      {detail && (
        <SessionDetail
          key={detail.id}
          session={detail}
          onClose={() => setDetail(null)}
        />
      )}
      <ConfirmAction
        open={Boolean(deleting)}
        title={`Excluir ${deleting?.name ?? "sessão"}?`}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          const id = deleting?.id;
          setDeleting(null);
          if (id) void gym.run(() => deleteSession(id), "Sessão excluída");
        }}
      />
    </div>
  );
}

function MonthCalendar({
  month,
  sessions,
  selected,
  onSelect,
}: {
  month: string;
  sessions: Session[];
  selected: string;
  onSelect: (value: string) => void;
}) {
  const days = useMemo(() => {
    const first = startOfMonth(new Date(`${month}-01T12:00:00`));
    const start = startOfWeek(first, { weekStartsOn: 1 });
    return Array.from({ length: 42 }, (_, index) => addDays(start, index));
  }, [month]);
  const counts = new Map<string, number>();
  sessions.forEach((session) => {
    const key = format(new Date(session.started_at), "yyyy-MM-dd");
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return (
    <div className="calendar-grid">
      <div className="calendar-weekdays">
        {["S", "T", "Q", "Q", "S", "S", "D"].map((day, index) => (
          <span key={`${day}-${index}`}>{day}</span>
        ))}
      </div>
      <div className="calendar-days">
        {days.map((day) => {
          const key = format(day, "yyyy-MM-dd");
          const inMonth = format(day, "yyyy-MM") === month;
          const count = counts.get(key) ?? 0;
          return (
            <button
              key={key}
              disabled={!inMonth}
              className={`${count ? "trained" : ""} ${selected === key ? "selected" : ""}`}
              onClick={() => onSelect(key)}
            >
              <span>{format(day, "d")}</span>
              {count > 0 && <i>{count}</i>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SessionDetail({
  session,
  onClose,
}: {
  session: Session;
  onClose: () => void;
}) {
  const gym = useGym();
  const [name, setName] = useState(session.name);
  const [notes, setNotes] = useState(session.notes);
  const [busy, setBusy] = useState(false);
  const exercises = gym.data.sessionExercises
    .filter((exercise) => exercise.workout_session_id === session.id)
    .sort((a, b) => a.position - b.position);
  const stats = sessionStats(gym.data, session);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="mobile-dialog max-w-4xl max-h-[92dvh] overflow-y-auto">
        <DialogTitle>Detalhes da sessão</DialogTitle>
        <DialogDescription>
          {dateLabel(session.started_at)} · {number(stats.minutes)} min ·{" "}
          {number(stats.volume)} kg de volume
        </DialogDescription>
        <div className="form-grid">
          <label>
            <span className="field-label">Nome do treino</span>
            <input
              className="field"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            <span className="field-label">Observações gerais</span>
            <input
              className="field"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>
        </div>
        <div className="history-exercises">
          {exercises.map((exercise) => {
            const sets = exerciseSets(gym.data, exercise);
            const unit =
              exercise.recording_type === "duration" ? "Segundos" : "Carga";
            return (
              <section className="session-exercise" key={exercise.id}>
                <div className="exercise-log-head">
                  <div>
                    <span className="badge-muted">
                      {exercise.muscle_group || "Exercício"}
                    </span>
                    <h2>{exercise.name}</h2>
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
                    index={index}
                    unitLabel={unit}
                    sessionId={session.id}
                    exerciseId={exercise.id}
                    readOnly={
                      session.status !== "active" && session.status !== "paused"
                    }
                  />
                ))}
              </section>
            );
          })}
        </div>
        <div className="dialog-actions">
          <Button variant="outline" onClick={onClose}>
            Fechar
          </Button>
          <Button
            disabled={busy || !name.trim()}
            onClick={async () => {
              setBusy(true);
              const ok = await gym.run(
                () => saveSessionDetails(session.id, name, notes),
                "Sessão atualizada",
              );
              setBusy(false);
              if (ok) onClose();
            }}
          >
            {busy ? "Salvando…" : "Salvar alterações"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
