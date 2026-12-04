import axios, { type InternalAxiosRequestConfig } from "axios";

export interface ApiUser {
  id: string;
  email: string;
}

interface AuthResponse {
  accessToken: string;
  user?: ApiUser;
}

const apiBaseUrl = (
  import.meta.env["VITE_API_URL"] || "http://localhost:3001"
).replace(/\/+$/, "");

export const api = axios.create({
  baseURL: apiBaseUrl,
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

let accessToken: string | null = null;
let refreshRequest: Promise<string | null> | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export async function refreshAccessToken(): Promise<string | null> {
  if (!refreshRequest) {
    refreshRequest = axios
      .post<AuthResponse>(`${apiBaseUrl}/auth/refresh`, undefined, {
        withCredentials: true,
      })
      .then(({ data }) => {
        setAccessToken(data.accessToken);
        return data.accessToken;
      })
      .catch(() => {
        setAccessToken(null);
        return null;
      })
      .finally(() => {
        refreshRequest = null;
      });
  }
  return refreshRequest;
}

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (!axios.isAxiosError(error) || error.response?.status !== 401)
      throw error;

    const request = error.config as
      | (InternalAxiosRequestConfig & { _retried?: boolean })
      | undefined;
    const url = request?.url ?? "";
    if (
      !request ||
      request._retried ||
      /\/auth\/(login|register|refresh|logout)$/.test(url)
    ) {
      throw error;
    }

    request._retried = true;
    const token = await refreshAccessToken();
    if (!token) throw error;
    request.headers.Authorization = `Bearer ${token}`;
    return api(request);
  },
);

export async function login(email: string, password: string) {
  const { data } = await api.post<AuthResponse>("/auth/login", {
    email,
    password,
  });
  setAccessToken(data.accessToken);
  return data.user!;
}

export async function register(
  displayName: string,
  email: string,
  password: string,
) {
  const { data } = await api.post<AuthResponse>("/auth/register", {
    displayName,
    email,
    password,
  });
  setAccessToken(data.accessToken);
  return data.user!;
}

export async function logout() {
  try {
    await api.post("/auth/logout");
  } finally {
    setAccessToken(null);
  }
}

export function apiErrorMessage(
  error: unknown,
  fallback = "Não foi possível salvar. Tente novamente.",
) {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message ?? fallback;
  }
  return error instanceof Error ? error.message : fallback;
}
