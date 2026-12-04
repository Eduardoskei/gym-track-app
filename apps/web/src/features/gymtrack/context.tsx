import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Toaster } from "@/components/ui/sonner";
import { Dumbbell, Mail, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import {
  api,
  apiErrorMessage,
  login,
  logout,
  refreshAccessToken,
  register,
} from "@/lib/api";
import { catalogOptions, getSnapshot } from "@/lib/gym.functions";
import {
  emptySnapshot,
  type Snapshot,
  type Exercise,
  type MuscleGroup,
  type ExerciseMuscleGroup,
} from "./types";
import type { ApiUser } from "@/lib/api";
interface GymContextValue {
  user: ApiUser | null;
  data: Snapshot;
  exercises: Exercise[];
  muscles: MuscleGroup[];
  exerciseMuscles: ExerciseMuscleGroup[];
  loading: boolean;
  requireAuth: () => boolean;
  refresh: () => Promise<void>;
  run: (action: () => Promise<unknown>, message?: string) => Promise<boolean>;
  authOpen: boolean;
  setAuthOpen: (open: boolean) => void;
  authenticate: (user: ApiUser) => Promise<void>;
  signOut: () => Promise<void>;
}
const GymContext = createContext<GymContextValue | null>(null);
export function useGym() {
  const value = useContext(GymContext);
  if (!value) throw new Error("GymTrack indisponível");
  return value;
}
export function GymProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<ApiUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authOpen, setAuthOpen] = useState(false);
  const qc = useQueryClient();
  const router = useRouter();
  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const token = await refreshAccessToken();
        if (token) {
          const { data } = await api.get<{ id: string; email: string }>(
            "/auth/me",
          );
          if (mounted) setUser({ id: data.id, email: data.email });
        }
      } catch {
        if (mounted) setUser(null);
      } finally {
        if (mounted) setAuthLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);
  const catalog = useQuery(catalogOptions);
  const query = useQuery({
    queryKey: ["gym", user?.id],
    queryFn: () => getSnapshot(),
    enabled: !!user,
    staleTime: 15000,
  });
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["gym"] });
  };
  const authenticate = async (nextUser: ApiUser) => {
    setUser(nextUser);
    setAuthOpen(false);
    await qc.invalidateQueries({ queryKey: ["gym"] });
    await router.invalidate();
  };
  const signOut = async () => {
    try {
      await logout();
    } finally {
      setUser(null);
      qc.removeQueries({ queryKey: ["gym"] });
      await router.invalidate();
    }
  };
  const requireAuth = () => {
    if (!user) {
      setAuthOpen(true);
      return false;
    }
    return true;
  };
  const run = async (action: () => Promise<unknown>, message?: string) => {
    try {
      await action();
      await refresh();
      if (message) toast.success(message);
      return true;
    } catch (error) {
      toast.error(apiErrorMessage(error));
      return false;
    }
  };
  const exerciseMuscles = [
    ...(catalog.data?.exerciseMuscles ?? []),
    ...(query.data?.exerciseMuscles ?? []),
  ].filter(
    (item, index, all) =>
      all.findIndex(
        (other) =>
          other.exercise_id === item.exercise_id &&
          other.muscle_group_id === item.muscle_group_id,
      ) === index,
  );
  return (
    <GymContext.Provider
      value={{
        user,
        data: query.data ?? emptySnapshot,
        exercises: [
          ...(catalog.data?.exercises ?? []),
          ...(query.data?.customExercises.filter((e) => !e.archived) ?? []),
        ],
        muscles: catalog.data?.muscles ?? [],
        exerciseMuscles,
        loading:
          authLoading || catalog.isPending || (!!user && query.isPending),
        requireAuth,
        refresh,
        run,
        authOpen,
        setAuthOpen,
        authenticate,
        signOut,
      }}
    >
      {query.isError && (
        <div role="alert" className="bg-accent p-3 text-center text-sm">
          Não foi possível carregar seus registros.{" "}
          <Button variant="link" onClick={() => query.refetch()}>
            Tentar novamente
          </Button>
        </div>
      )}
      {children}
      <AuthDialog />
      <Toaster position="top-right" />
    </GymContext.Provider>
  );
}
function GoogleLogo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}
function AuthDialog() {
  const { authOpen, setAuthOpen, authenticate } = useGym();
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function enterDemo() {
    setBusy(true);
    setNotice("");
    try {
      const user = await login("demo@gymtrack.app", "GymTrackDemo2026!");
      await authenticate(user);
      toast.success("Bem-vindo à conta de demonstração!");
    } catch (error) {
      setNotice(
        apiErrorMessage(error, "Não foi possível entrar na conta demo."),
      );
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice("");
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email"));
    const password = String(fields.get("password") ?? "");
    try {
      if (mode === "forgot") {
        setNotice("A recuperação por e-mail ainda não está disponível.");
      } else if (mode === "signup") {
        const user = await register(
          String(fields.get("name") ?? ""),
          email,
          password,
        );
        await authenticate(user);
        toast.success("Conta criada. Bem-vindo ao GymTrack!");
      } else {
        const user = await login(email, password);
        await authenticate(user);
        toast.success("Bem-vindo ao GymTrack!");
      }
    } catch (error) {
      setNotice(apiErrorMessage(error, "Não foi possível entrar."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={authOpen} onOpenChange={setAuthOpen}>
      <DialogContent>
        <div className="brand-symbol">
          <Dumbbell size={22} />
        </div>
        <DialogTitle>
          {mode === "signup"
            ? "Crie sua conta"
            : mode === "forgot"
              ? "Recuperar senha"
              : "Entre no GymTrack"}
        </DialogTitle>
        <DialogDescription>
          {mode === "signup"
            ? "Seu desempenho, sua evolução."
            : mode === "forgot"
              ? "Recuperação por e-mail indisponível no momento."
              : "Continue de onde você parou."}
        </DialogDescription>
        <form onSubmit={submit} className="form-stack">
          {mode === "signup" && (
            <label>
              <span className="field-label">Seu nome</span>
              <input
                name="name"
                className="field"
                required
                autoComplete="name"
              />
            </label>
          )}
          <label>
            <span className="field-label">E-mail</span>
            <input
              type="email"
              name="email"
              className="field"
              required
              autoComplete="email"
              placeholder="voce@exemplo.com"
            />
          </label>
          {mode !== "forgot" && (
            <label>
              <span className="field-label">Senha</span>
              <input
                type="password"
                name="password"
                className="field"
                required
                minLength={8}
                autoComplete={
                  mode === "signup" ? "new-password" : "current-password"
                }
                placeholder="Pelo menos 8 caracteres"
              />
            </label>
          )}
          {notice && (
            <p role="status" className="text-sm text-primary leading-relaxed">
              {notice}
            </p>
          )}
          <Button type="submit" size="lg" disabled={busy || mode === "forgot"}>
            {busy ? <LoaderCircle className="animate-spin" /> : <Mail />}
            {mode === "signup"
              ? "Criar conta"
              : mode === "forgot"
                ? "Recuperação indisponível"
                : "Entrar"}
          </Button>
          {mode === "login" && (
            <Button
              type="button"
              variant="link"
              onClick={() => {
                setMode("forgot");
                setNotice(
                  "A recuperação por e-mail ainda não está disponível.",
                );
              }}
            >
              Esqueci minha senha
            </Button>
          )}
        </form>
        {mode === "login" && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={enterDemo}
          >
            Acessar conta de demonstração
          </Button>
        )}
        {mode !== "forgot" && (
          <div className="grid gap-2">
            <div className="text-center text-xs text-muted-foreground my-2">
              ou continue com
            </div>
            <Button
              variant="outline"
              disabled
              title="Login com Google ainda não disponível"
            >
              <GoogleLogo />
              Continuar com Google
            </Button>
          </div>
        )}
        <div className="text-center">
          <Button
            variant="link"
            onClick={() => {
              setMode(mode === "login" ? "signup" : "login");
              setNotice("");
            }}
          >
            {mode === "login"
              ? "Ainda não tem conta? Cadastre-se"
              : mode === "forgot"
                ? "Voltar ao login"
                : "Já tem conta? Entre"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
