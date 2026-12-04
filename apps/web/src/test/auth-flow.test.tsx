import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GymProvider, useGym } from "@/features/gymtrack/context";

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  register: vi.fn(),
  refreshAccessToken: vi.fn(),
  catalog: vi.fn(),
  getSnapshot: vi.fn(),
  invalidate: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  api: { get: mocks.apiGet },
  apiErrorMessage: (error: unknown, fallback = "Falha") =>
    error instanceof Error ? error.message : fallback,
  login: mocks.login,
  logout: mocks.logout,
  register: mocks.register,
  refreshAccessToken: mocks.refreshAccessToken,
}));

vi.mock("@/lib/gym.functions", () => ({
  catalogOptions: {
    queryKey: ["catalog"],
    queryFn: mocks.catalog,
    enabled: true,
  },
  getSnapshot: mocks.getSnapshot,
}));

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ invalidate: mocks.invalidate }),
}));

function AuthControl() {
  const gym = useGym();
  return (
    <>
      <button type="button" onClick={() => gym.setAuthOpen(true)}>
        Abrir autenticação
      </button>
      <output>{gym.user?.email ?? "desconectado"}</output>
    </>
  );
}

function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <GymProvider>
        <AuthControl />
      </GymProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.refreshAccessToken.mockResolvedValue(null);
  mocks.catalog.mockResolvedValue({
    exercises: [],
    muscles: [],
    exerciseMuscles: [],
  });
  mocks.getSnapshot.mockResolvedValue({
    profile: null,
    plans: [],
    planExercises: [],
    exerciseMuscles: [],
    sessions: [],
    sessionExercises: [],
    sets: [],
    measurements: [],
    customExercises: [],
  });
});

afterEach(() => cleanup());

describe("GymTrack authentication flow", () => {
  it("creates an account through the API and updates the application session", async () => {
    mocks.register.mockResolvedValue({
      id: "user-1",
      email: "edu@example.com",
    });
    renderApp();

    fireEvent.click(screen.getByRole("button", { name: "Abrir autenticação" }));
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Ainda não tem conta? Cadastre-se",
      }),
    );
    fireEvent.change(screen.getByLabelText("Seu nome"), {
      target: { value: "Edu" },
    });
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "edu@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "senha-segura-123" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Criar conta" }).closest("form")!,
    );

    await waitFor(() =>
      expect(mocks.register).toHaveBeenCalledWith(
        "Edu",
        "edu@example.com",
        "senha-segura-123",
      ),
    );
    expect(await screen.findByText("edu@example.com")).toBeInTheDocument();
    expect(mocks.invalidate).toHaveBeenCalled();
  });

  it("logs in through the API and leaves recovery and Google controls unavailable", async () => {
    mocks.login.mockResolvedValue({ id: "user-1", email: "edu@example.com" });
    renderApp();

    fireEvent.click(screen.getByRole("button", { name: "Abrir autenticação" }));
    fireEvent.change(await screen.findByLabelText("E-mail"), {
      target: { value: "edu@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "senha-segura-123" },
    });
    expect(
      screen.getByRole("button", { name: "Continuar com Google" }),
    ).toBeDisabled();
    fireEvent.click(
      screen.getByRole("button", { name: "Esqueci minha senha" }),
    );
    expect(
      screen.getByRole("button", { name: "Recuperação indisponível" }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao login" }));
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "senha-segura-123" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Entrar" }).closest("form")!,
    );

    await waitFor(() =>
      expect(mocks.login).toHaveBeenCalledWith(
        "edu@example.com",
        "senha-segura-123",
      ),
    );
    expect(await screen.findByText("edu@example.com")).toBeInTheDocument();
  });
});
