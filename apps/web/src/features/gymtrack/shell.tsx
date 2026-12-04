import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  LayoutDashboard,
  Dumbbell,
  Plus,
  ChartNoAxesCombined,
  UserRound,
  History,
  Sun,
  Moon,
  ChevronRight,
  ArrowUpRight,
  LogOut,
  Activity,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGym } from "./context";
import { ConfirmAction } from "./ui";
const nav = [
  { to: "/" as const, label: "Visão geral", icon: LayoutDashboard },
  { to: "/treinos" as const, label: "Treinos", icon: Dumbbell },
  { to: "/registrar" as const, label: "Registrar treino", icon: Plus },
  { to: "/evolucao" as const, label: "Evolução", icon: ChartNoAxesCombined },
  { to: "/perfil" as const, label: "Perfil", icon: UserRound },
];
function applyTheme(light: boolean) {
  document.documentElement.dataset["theme"] = light ? "light" : "dark";
  document
    .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
    .forEach((meta) => {
      meta.setAttribute("content", light ? "#fafcfb" : "#171a19");
    });
}
export function Brand() {
  return (
    <Link to="/" className="brand">
      <span className="brand-symbol">
        <Dumbbell size={23} strokeWidth={2.5} />
      </span>
      <span className="brand-word">
        Gym<span>Track</span>
      </span>
    </Link>
  );
}
export function AppShell({ children }: { children: ReactNode }) {
  const path = useLocation({ select: (l) => l.pathname });
  const { user, data, setAuthOpen, signOut } = useGym();
  const [light, setLight] = useState(false);
  const [today, setToday] = useState("");
  const [logoutConfirmationOpen, setLogoutConfirmationOpen] = useState(false);
  useEffect(() => {
    setToday(
      new Date().toLocaleDateString("pt-BR", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    );
    const saved = localStorage.getItem("gymtrack-theme") === "light";
    setLight(saved);
    applyTheme(saved);
  }, []);
  const page =
    nav.find((n) => n.to === path)?.label ??
    (path === "/historico" ? "Histórico" : "Redefinir senha");
  const toggleTheme = () => {
    const value = !light;
    setLight(value);
    applyTheme(value);
    localStorage.setItem("gymtrack-theme", value ? "light" : "dark");
  };
  return (
    <>
      <aside className="app-sidebar">
        <Brand />
        <span className="sidebar-label">Seu desempenho</span>
        <nav aria-label="Navegação principal">
          {nav.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className={`nav-link ${path === n.to ? "active" : ""}`}
            >
              <n.icon />
              {n.label}
            </Link>
          ))}
        </nav>
        <span className="sidebar-label">Acompanhamento</span>
        <Link
          to="/historico"
          className={`nav-link ${path === "/historico" ? "active" : ""}`}
        >
          <History />
          Histórico
        </Link>
        <div className="sidebar-foot">
          <div className="px-3 pb-4">
            <Activity size={19} className="text-primary mb-3" />
            <p className="text-xs font-semibold">Um treino de cada vez.</p>
            <p className="text-[11px] text-muted-foreground mt-2 leading-relaxed">
              Consistência constrói resultados.
            </p>
          </div>
          <div className="side-status">
            <span className="status-dot" />
            GymTrack <span className="ml-auto">v1.0</span>
          </div>
        </div>
      </aside>
      <div className="app-main">
        <header className="app-topbar">
          <div className="mobile-brand hidden">
            <Brand />
          </div>
          <div className="breadcrumb">
            Seu espaço <ChevronRight size={12} />
            <strong>{page}</strong>
          </div>
          <div className="flex items-center gap-3 ml-auto">
            <span className="top-date text-[11px] text-muted-foreground mr-2">
              {today}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label={light ? "Ativar tema escuro" : "Ativar tema claro"}
              title={light ? "Tema escuro" : "Tema claro"}
              onClick={toggleTheme}
            >
              {light ? <Moon /> : <Sun />}
            </Button>
            <span className="h-5 border-l border-border" />
            {user ? (
              <>
                <Link
                  to="/perfil"
                  title="Meu perfil"
                  className="flex items-center gap-2"
                >
                  <span className="h-8 w-8 rounded-full bg-accent text-primary grid place-items-center text-xs font-bold">
                    {(data.profile?.display_name || user.email || "G")
                      .slice(0, 1)
                      .toUpperCase()}
                  </span>
                  <span className="hidden lg:block text-xs">
                    {data.profile?.display_name || "Meu perfil"}
                  </span>
                </Link>
                <Button
                  variant="ghost"
                  size="icon"
                  title="Sair"
                  aria-label="Sair"
                  onClick={() => setLogoutConfirmationOpen(true)}
                >
                  <LogOut />
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setAuthOpen(true)}
              >
                Entrar <ArrowUpRight />
              </Button>
            )}
          </div>
        </header>
        <main className="app-content">
          {children}
          <footer className="app-footer">
            <span>© {new Date().getFullYear()} GymTrack</span>
            <span>Seu esforço. Seus dados. Sua evolução.</span>
          </footer>
        </main>
      </div>
      <nav className="mobile-nav" aria-label="Navegação móvel">
        {nav.map((n) => (
          <Link key={n.to} to={n.to} className={path === n.to ? "active" : ""}>
            <span className={n.to === "/registrar" ? "register-icon" : ""}>
              <n.icon />
            </span>
            {n.to === "/registrar" ? "Registrar" : n.label}
          </Link>
        ))}
      </nav>
      <ConfirmAction
        open={logoutConfirmationOpen}
        onClose={() => setLogoutConfirmationOpen(false)}
        onConfirm={async () => {
          await signOut();
          setLogoutConfirmationOpen(false);
        }}
        title="Sair da sua conta?"
        description="Você precisará entrar novamente para acessar seus treinos e dados."
        confirmLabel="Sair"
        confirmVariant="default"
      />
    </>
  );
}
