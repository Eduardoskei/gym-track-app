import type { ReactNode } from "react";
import { Activity, LoaderCircle, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
export function PageHead({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {children}
    </div>
  );
}
export function Empty({
  icon: Icon = Activity,
  title,
  description,
  children,
}: {
  icon?: LucideIcon;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-symbol">
        <Icon size={22} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {children}
    </div>
  );
}
export function Loading() {
  return (
    <div
      className="flex justify-center p-12 text-muted-foreground"
      role="status"
    >
      <LoaderCircle className="animate-spin" />
      <span className="sr-only">Carregando registros</span>
    </div>
  );
}
export function FormField({
  label,
  name,
  type = "text",
  defaultValue,
  required = false,
  min,
  max,
  step,
  children,
}: {
  label: string;
  name?: string;
  type?: string;
  defaultValue?: string | number;
  required?: boolean;
  min?: number;
  max?: number;
  step?: number | string;
  children?: ReactNode;
}) {
  return (
    <label>
      <span className="field-label">{label}</span>
      {children ?? (
        <input
          name={name}
          type={type}
          defaultValue={defaultValue}
          required={required}
          min={min}
          max={max}
          step={step}
          className="field"
        />
      )}
    </label>
  );
}
export function ConfirmDelete({
  open,
  onClose,
  onConfirm,
  title = "Excluir registro?",
  busy = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title?: string;
  busy?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          Essa ação não pode ser desfeita. Os indicadores serão recalculados.
        </DialogDescription>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="destructive" disabled={busy} onClick={onConfirm}>
            Excluir
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
export function pageMeta(title: string, description: string) {
  return {
    meta: [
      { title: `${title} · GymTrack` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} · GymTrack` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  };
}
