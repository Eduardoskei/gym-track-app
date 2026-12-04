import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { PageHead, pageMeta } from "@/features/gymtrack/ui";

export const Route = createFileRoute("/reset-password")({
  head: () =>
    pageMeta("Redefinir senha", "Redefinição de senha da conta GymTrack."),
  component: ResetPassword,
});

function ResetPassword() {
  return (
    <div className="page-body max-w-md">
      <PageHead
        title="Nova senha"
        subtitle="A redefinição de senha por e-mail ainda não está disponível."
      />
      <Button type="button" disabled>
        Salvar nova senha
      </Button>
    </div>
  );
}
