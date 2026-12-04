import { createFileRoute, Link } from "@tanstack/react-router";
import {
  CalendarCheck,
  Clock3,
  Weight,
  Trophy,
  Scale,
  Gauge,
  TrendingUp,
  Lightbulb,
  Play,
} from "lucide-react";
import { addDays, format, startOfWeek } from "date-fns";
import { Button } from "@/components/ui/button";
import photo from "@/assets/gym-equipment.jpg";
import { useGym } from "@/features/gymtrack/context";
import { Chart } from "@/features/gymtrack/charts";
import { Empty, Loading, PageHead, pageMeta } from "@/features/gymtrack/ui";
import {
  bmi,
  dateLabel,
  number,
  records,
  sessionStats,
  variation,
  weekStats,
} from "@/features/gymtrack/metrics";
export const Route = createFileRoute("/")({
  head: () =>
    pageMeta("Visão geral", "Seus indicadores reais de treino da semana."),
  component: Dashboard,
});
function Delta({
  current,
  previous,
  unit,
  hasHistory,
}: {
  current: number;
  previous: number;
  unit: string;
  hasHistory: boolean;
}) {
  if (!hasHistory)
    return <span className="metric-note">Sem histórico comparável</span>;
  const diff = current - previous;
  const pct = variation(current, previous);
  return (
    <span className={`metric-note ${diff > 0 ? "positive" : ""}`}>
      {diff > 0 ? "+" : ""}
      {number(diff, 1)} {unit}
      {pct !== null ? ` (${diff > 0 ? "+" : ""}${number(pct, 1)}%)` : ""} vs.
      mesmo ponto da semana anterior
    </span>
  );
}
function Dashboard() {
  const { data, user, loading, requireAuth } = useGym();
  if (loading) return <Loading />;
  const week = weekStats(data);
  const done = data.sessions.filter((s) => s.status === "completed");
  const hasHistory = done.some((s) => new Date(s.started_at) < week.start);
  const latest = data.measurements.find((m) => m.weight_kg);
  const prevWeight = data.measurements.filter((m) => m.weight_kg)[1];
  const currentBmi = bmi(latest?.weight_kg, data.profile?.height_cm);
  const goal = data.profile?.weekly_goal ?? 4;
  const pct = Math.min(100, (week.current.count / goal) * 100);
  const weekRecords = records(data).filter((r) =>
    week.current.sessions.some((s) => s.id === r.sessionId),
  );
  const chart = [...done]
    .reverse()
    .slice(-10)
    .map((s) => ({
      label: dateLabel(s.started_at).slice(0, 5),
      value: sessionStats(data, s).volume,
    }));
  const days = Array.from({ length: 7 }, (_, i) =>
    addDays(startOfWeek(new Date(), { weekStartsOn: 1 }), i),
  );
  const insights: string[] = [];
  if (weekRecords.length)
    insights.push(
      `Você conquistou ${weekRecords.length} ${weekRecords.length === 1 ? "recorde pessoal" : "recordes pessoais"} nesta semana.`,
    );
  if (week.current.count >= goal)
    insights.push("Você atingiu sua meta de frequência semanal.");
  if (hasHistory && week.previous.volume > 0) {
    const v = variation(week.current.volume, week.previous.volume) ?? 0;
    insights.push(
      `Seu volume ${v >= 0 ? "aumentou" : "diminuiu"} ${number(Math.abs(v), 1)}% em relação ao mesmo ponto da semana anterior.`,
    );
  }
  const avg = (n: number, c: number) => (c ? n / c : 0);
  return (
    <div className="page-body">
      <PageHead
        title={
          user
            ? `Olá, ${data.profile?.display_name || "atleta"}`
            : "Seu desempenho, medido de verdade"
        }
        subtitle={`Semana em andamento: ${dateLabel(week.start)} a ${dateLabel(week.end)}. Indicadores calculados a partir dos seus registros.`}
      />
      {!user && (
        <div className="cta-photo">
          <img
            src={photo}
            alt="Barra com anilhas em uma academia"
            width={1536}
            height={512}
            fetchPriority="high"
          />
          <div className="cta-photo-content">
            <span className="eyebrow">GymTrack</span>
            <h2>Registre treinos. Veja sua evolução real.</h2>
            <p>
              Cargas, volume, frequência, recordes e medidas em um só lugar.
            </p>
          </div>
          <Button className="cta-action" onClick={requireAuth}>
            Começar agora
          </Button>
        </div>
      )}
      <div className="metrics-grid">
        <Metric
          icon={CalendarCheck}
          label="Treinos na semana"
          value={number(week.current.count)}
          unit={`de ${goal}`}
          note={
            <Delta
              current={week.current.count}
              previous={week.previous.count}
              unit="treinos"
              hasHistory={hasHistory}
            />
          }
        />
        <Metric
          icon={Clock3}
          label="Tempo total"
          value={number(week.current.minutes)}
          unit="min"
          note={
            <span className="metric-note">
              Média de {number(avg(week.current.minutes, week.current.count))}{" "}
              min por sessão
            </span>
          }
        />
        <Metric
          icon={Weight}
          label="Volume total"
          value={number(week.current.volume)}
          unit="kg"
          note={
            <Delta
              current={week.current.volume}
              previous={week.previous.volume}
              unit="kg"
              hasHistory={hasHistory}
            />
          }
        />
        <Metric
          icon={Trophy}
          label="Recordes na semana"
          value={number(weekRecords.length)}
          unit=""
          note={
            <span className="metric-note">
              {weekRecords[0]
                ? `${weekRecords[0].type}: ${weekRecords[0].name}`
                : "Detectados automaticamente"}
            </span>
          }
        />
        <Metric
          icon={Scale}
          label="Peso corporal"
          value={latest?.weight_kg ? number(latest.weight_kg, 1) : "—"}
          unit="kg"
          note={
            <span className="metric-note">
              {latest
                ? prevWeight?.weight_kg
                  ? `${(latest.weight_kg ?? 0) - prevWeight.weight_kg > 0 ? "+" : ""}${number((latest.weight_kg ?? 0) - prevWeight.weight_kg, 1)} kg desde ${dateLabel(prevWeight.measured_at)}`
                  : `Registrado em ${dateLabel(latest.measured_at)}`
                : "Registre no seu perfil"}
            </span>
          }
        />
        <Metric
          icon={Gauge}
          label="IMC atual"
          value={currentBmi ? number(currentBmi, 1) : "—"}
          unit=""
          note={
            <span className="metric-note">
              {currentBmi
                ? "Indicador limitado para quem treina"
                : "Informe altura e peso"}
            </span>
          }
        />
        <Metric
          icon={TrendingUp}
          label="Média semanal"
          value={number(
            avg(
              done.length,
              Math.max(
                1,
                new Set(
                  done.map((s) =>
                    format(
                      startOfWeek(new Date(s.started_at), { weekStartsOn: 1 }),
                      "yyyy-MM-dd",
                    ),
                  ),
                ).size,
              ),
            ),
            1,
          )}
          unit="treinos"
          note={
            <span className="metric-note">Semanas com treinos registrados</span>
          }
        />
        <Metric
          icon={CalendarCheck}
          label="Meta semanal"
          value={number(pct)}
          unit="%"
          note={
            <span className="metric-note">
              {week.current.count} de {goal} treinos concluídos
            </span>
          }
        />
      </div>
      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2 className="panel-title">Volume por sessão</h2>
              <p className="panel-subtitle">
                Últimas 10 sessões concluídas · séries efetivas com carga
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to="/evolucao">Ver evolução</Link>
            </Button>
          </div>
          <Chart
            data={chart}
            unit="kg"
            kind="bar"
            empty="Conclua sua primeira sessão para ver o volume."
          />
          <div className="panel mt-6">
            <h2 className="panel-title mb-3">
              <Lightbulb size={17} />
              Insights
            </h2>
            {insights.length ? (
              insights.map((i) => (
                <div className="insight" key={i}>
                  <TrendingUp />
                  <strong>{i}</strong>
                </div>
              ))
            ) : (
              <Empty
                title="Ainda sem insights"
                description="Os insights aparecem quando houver registros suficientes para comparar períodos."
              />
            )}
          </div>
        </section>
        <aside className="dashboard-aside">
          <section className="panel">
            <h2 className="panel-title">Meta da semana</h2>
            <div className="goal-ring">
              <svg viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="42" />
                <circle
                  className="progress"
                  cx="50"
                  cy="50"
                  r="42"
                  strokeDasharray={`${pct * 2.639} 264`}
                />
              </svg>
              <div className="ring-label">
                <strong>
                  {week.current.count}/{goal}
                </strong>
                <span>treinos</span>
              </div>
            </div>
            <div className="week-days">
              {days.map((d) => {
                const doneDay = week.current.sessions.some(
                  (s) =>
                    format(new Date(s.started_at), "yyyy-MM-dd") ===
                    format(d, "yyyy-MM-dd"),
                );
                return (
                  <span
                    key={d.toISOString()}
                    className={`week-day ${doneDay ? "done" : ""} ${format(d, "yyyy-MM-dd") === format(new Date(), "yyyy-MM-dd") ? "today" : ""}`}
                  >
                    {["S", "T", "Q", "Q", "S", "S", "D"][(d.getDay() + 6) % 7]}
                    <b>{format(d, "d")}</b>
                  </span>
                );
              })}
            </div>
          </section>
          <section className="panel mt-6">
            <h2 className="panel-title">Pronto para treinar?</h2>
            <p className="panel-subtitle mb-4">
              Escolha uma ficha ou comece livre.
            </p>
            <Button asChild className="w-full">
              <Link to="/registrar">
                <Play />
                Registrar treino
              </Link>
            </Button>
          </section>
        </aside>
      </div>
    </div>
  );
}
function Metric({
  icon: Icon,
  label,
  value,
  unit,
  note,
}: {
  icon: typeof Trophy;
  label: string;
  value: string;
  unit: string;
  note: React.ReactNode;
}) {
  return (
    <div className="metric">
      <div className="metric-top">
        {label}
        <Icon className="metric-icon" />
      </div>
      <div className="metric-value">
        {value}
        {unit && <small>{unit}</small>}
      </div>
      {note}
    </div>
  );
}
