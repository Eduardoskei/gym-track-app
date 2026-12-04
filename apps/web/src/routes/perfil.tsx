import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  Download,
  Edit3,
  Plus,
  Ruler,
  Scale,
  Trash2,
  UserRound,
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
  deleteMeasurement,
  saveMeasurement,
  saveProfile,
} from "@/features/gymtrack/actions";
import {
  ConfirmAction,
  Empty,
  Loading,
  PageHead,
  pageMeta,
} from "@/features/gymtrack/ui";
import {
  bmi,
  dateLabel,
  downloadCsv,
  number,
} from "@/features/gymtrack/metrics";
import type { Measurement } from "@/features/gymtrack/types";

export const Route = createFileRoute("/perfil")({
  head: () => pageMeta("Perfil", "Informações pessoais e histórico corporal."),
  component: Profile,
});

const measurementFields = [
  ["weight_kg", "Peso", "kg"],
  ["body_fat_percent", "Gordura corporal", "%"],
  ["waist_cm", "Cintura", "cm"],
  ["abdomen_cm", "Abdômen", "cm"],
  ["chest_cm", "Peitoral", "cm"],
  ["left_arm_cm", "Braço esquerdo", "cm"],
  ["right_arm_cm", "Braço direito", "cm"],
  ["left_thigh_cm", "Coxa esquerda", "cm"],
  ["right_thigh_cm", "Coxa direita", "cm"],
  ["calf_cm", "Panturrilha", "cm"],
] as const;

function Profile() {
  const gym = useGym();
  const [editing, setEditing] = useState<Measurement | "new" | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);
  const [deleting, setDeleting] = useState<Measurement | null>(null);
  if (gym.loading) return <Loading />;
  if (!gym.user) {
    return (
      <div className="page-body">
        <PageHead
          title="Perfil"
          subtitle="Seus dados pessoais e medidas corporais."
        />
        <Empty
          icon={UserRound}
          title="Entre para acessar seu perfil"
          description="Medidas e objetivos ficam privados na sua conta."
        >
          <Button onClick={() => gym.setAuthOpen(true)}>
            Entrar no GymTrack
          </Button>
        </Empty>
      </div>
    );
  }

  const profile = gym.data.profile;
  const latest = gym.data.measurements.find(
    (measurement) => measurement.weight_kg,
  );
  const currentBmi = bmi(latest?.weight_kg, profile?.height_cm);
  const exportMeasurements = () =>
    downloadCsv("gymtrack-medidas.csv", [
      [
        "Data",
        ...measurementFields.map(([, label, unit]) => `${label} (${unit})`),
        "IMC",
      ],
      ...gym.data.measurements.map((measurement) => [
        dateLabel(measurement.measured_at),
        ...measurementFields.map(([key]) => measurement[key]),
        bmi(measurement.weight_kg, profile?.height_cm),
      ]),
    ]);

  return (
    <div className="page-body">
      <PageHead
        title="Perfil"
        subtitle="Informações pessoais, objetivos e evolução corporal."
      />
      <div className="profile-summary">
        <span className="avatar-mark">
          {(profile?.display_name || gym.user.email || "G")
            .slice(0, 1)
            .toUpperCase()}
        </span>
        <div>
          <h2>{profile?.display_name || "Atleta"}</h2>
          <p className="panel-subtitle">{gym.user.email}</p>
        </div>
        <div className="profile-kpis">
          <span>
            <Scale />{" "}
            <strong>
              {latest?.weight_kg ? `${number(latest.weight_kg, 1)} kg` : "—"}
            </strong>
            <small>Peso atual</small>
          </span>
          <span>
            <Ruler />{" "}
            <strong>{currentBmi ? number(currentBmi, 1) : "—"}</strong>
            <small>IMC atual</small>
          </span>
        </div>
      </div>

      <div className="measurement-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2 className="panel-title">Informações pessoais</h2>
              <p className="panel-subtitle">
                Usadas somente para seus indicadores.
              </p>
            </div>
          </div>
          <form
            className="form-grid"
            onSubmit={async (event) => {
              event.preventDefault();
              setProfileBusy(true);
              const form = new FormData(event.currentTarget);
              const n = (name: string) => numberOrNull(form.get(name));
              await gym.run(
                () =>
                  saveProfile({
                    id: gym.user!.id,
                    created_at: profile?.created_at ?? new Date().toISOString(),
                    display_name: String(form.get("display_name")),
                    birth_date: String(form.get("birth_date") || "") || null,
                    height_cm: n("height_cm"),
                    objective: String(form.get("objective") || "") || null,
                    weekly_goal: Number(form.get("weekly_goal")),
                    target_weight: n("target_weight"),
                  }),
                "Perfil atualizado",
              );
              setProfileBusy(false);
            }}
          >
            <label>
              <span className="field-label">Nome</span>
              <input
                className="field"
                name="display_name"
                required
                defaultValue={profile?.display_name}
                autoComplete="name"
              />
            </label>
            <label>
              <span className="field-label">Data de nascimento</span>
              <input
                className="field"
                type="date"
                name="birth_date"
                defaultValue={profile?.birth_date ?? ""}
              />
            </label>
            <label>
              <span className="field-label">Altura (cm)</span>
              <input
                className="field"
                type="number"
                inputMode="decimal"
                min={50}
                max={299}
                step="0.1"
                name="height_cm"
                defaultValue={profile?.height_cm ?? ""}
              />
            </label>
            <label>
              <span className="field-label">Meta semanal</span>
              <input
                className="field"
                type="number"
                inputMode="numeric"
                min={1}
                max={7}
                name="weekly_goal"
                required
                defaultValue={profile?.weekly_goal ?? 4}
              />
            </label>
            <label>
              <span className="field-label">Objetivo pessoal</span>
              <input
                className="field"
                name="objective"
                defaultValue={profile?.objective ?? ""}
                placeholder="Ex.: ganhar força"
              />
            </label>
            <label>
              <span className="field-label">Meta de peso (kg)</span>
              <input
                className="field"
                type="number"
                inputMode="decimal"
                min={1}
                max={599}
                step="0.1"
                name="target_weight"
                defaultValue={profile?.target_weight ?? ""}
              />
            </label>
            <div className="full-field">
              <Button disabled={profileBusy}>
                {profileBusy ? "Salvando…" : "Salvar informações"}
              </Button>
            </div>
          </form>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2 className="panel-title">Medidas corporais</h2>
              <p className="panel-subtitle">
                Registre apenas o que você acompanha.
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                size="icon"
                variant="outline"
                aria-label="Exportar medidas em CSV"
                disabled={!gym.data.measurements.length}
                onClick={exportMeasurements}
              >
                <Download />
              </Button>
              <Button size="sm" onClick={() => setEditing("new")}>
                <Plus /> Registrar
              </Button>
            </div>
          </div>
          {gym.data.measurements.length ? (
            <div className="measurement-list">
              {gym.data.measurements.map((measurement) => {
                const filled = measurementFields.filter(
                  ([key]) => measurement[key] !== null,
                );
                return (
                  <article className="list-row" key={measurement.id}>
                    <div className="list-info">
                      <h3>{dateLabel(measurement.measured_at)}</h3>
                      <p>
                        {filled
                          .slice(0, 3)
                          .map(
                            ([key, label, unit]) =>
                              `${label}: ${number(measurement[key] ?? 0, 1)} ${unit}`,
                          )
                          .join(" · ")}
                        {filled.length > 3 ? ` · +${filled.length - 3}` : ""}
                      </p>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Editar medida"
                      onClick={() => setEditing(measurement)}
                    >
                      <Edit3 />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Excluir medida"
                      onClick={() => setDeleting(measurement)}
                    >
                      <Trash2 />
                    </Button>
                  </article>
                );
              })}
            </div>
          ) : (
            <Empty
              icon={Scale}
              title="Nenhuma medida registrada"
              description="O peso é usado no dashboard; as demais medidas são opcionais."
            >
              <Button onClick={() => setEditing("new")}>
                <Plus /> Primeira medida
              </Button>
            </Empty>
          )}
        </section>
      </div>
      <div className="bmi-note">
        <strong>Sobre o IMC</strong>
        <p>
          É um indicador limitado para quem pratica musculação, pois não
          diferencia massa muscular de gordura corporal. O GymTrack não estima
          gordura corporal a partir do IMC.
        </p>
      </div>
      {editing && (
        <MeasurementDialog
          key={editing === "new" ? "new" : editing.id}
          measurement={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmAction
        open={Boolean(deleting)}
        title={`Excluir medidas de ${deleting ? dateLabel(deleting.measured_at) : ""}?`}
        description="Este registro corporal será removido do seu histórico. Os indicadores serão recalculados."
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          await gym.run(
            () => deleteMeasurement(deleting.id),
            "Medida excluída",
          );
          setDeleting(null);
        }}
      />
    </div>
  );
}

function MeasurementDialog({
  measurement,
  onClose,
}: {
  measurement: Measurement | undefined;
  onClose: () => void;
}) {
  const gym = useGym();
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="mobile-dialog max-w-2xl max-h-[90dvh] overflow-y-auto">
        <DialogTitle>
          {measurement ? "Editar medidas" : "Registrar medidas"}
        </DialogTitle>
        <DialogDescription>
          Preencha somente os campos medidos nesta data.
        </DialogDescription>
        <form
          className="form-grid"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            const form = new FormData(event.currentTarget);
            const values = Object.fromEntries(
              measurementFields.map(([key]) => [
                key,
                numberOrNull(form.get(key)),
              ]),
            );
            const ok = await gym.run(
              () =>
                saveMeasurement(
                  {
                    id: measurement?.id ?? crypto.randomUUID(),
                    measured_at: String(form.get("measured_at")),
                    ...values,
                  },
                  Boolean(measurement),
                ),
              measurement ? "Medidas atualizadas" : "Medidas registradas",
            );
            setBusy(false);
            if (ok) onClose();
          }}
        >
          <label className="full-field">
            <span className="field-label">Data</span>
            <input
              className="field"
              type="date"
              name="measured_at"
              required
              defaultValue={measurement?.measured_at ?? localDate()}
            />
          </label>
          {measurementFields.map(([key, label, unit]) => (
            <label key={key}>
              <span className="field-label">
                {label} ({unit})
              </span>
              <input
                className="field"
                type="number"
                inputMode="decimal"
                min="0.1"
                step="0.1"
                name={key}
                defaultValue={measurement?.[key] ?? ""}
              />
            </label>
          ))}
          <div className="dialog-actions full-field">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button disabled={busy}>
              {busy ? "Salvando…" : "Salvar medidas"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function numberOrNull(value: FormDataEntryValue | null) {
  const parsed = Number(String(value ?? "").replace(",", "."));
  return String(value ?? "").trim() && Number.isFinite(parsed) ? parsed : null;
}

function localDate() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
}
