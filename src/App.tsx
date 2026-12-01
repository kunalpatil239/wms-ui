import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { lazy, type ReactNode, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";

import { Layout } from "./components/Layout";
import { AuthProvider, useAuth } from "./features/auth/AuthContext";
import { LoginPage } from "./features/auth/LoginPage";
import { WarehouseMapPage } from "./features/map/WarehouseMapPage";
import { ShuttlePage } from "./features/shuttle/ShuttlePage";
import { UsersPage } from "./features/users/UsersPage";
import type { Role } from "./lib/types";

const DashboardPage = lazy(() =>
  import("./features/dashboard/DashboardPage").then((mod) => ({ default: mod.DashboardPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 1000,
    },
  },
});

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, isRestoring } = useAuth();

  if (isRestoring) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div role="status" className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>Restoring session...</span>
        </div>
      </main>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role)) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800"
      >
        <h1 className="text-base font-semibold">Access Restricted</h1>
        <p className="mt-1">
          Your role ({user?.role ?? "guest"}) does not have permission for this page.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              element={
                <RequireAuth>
                  <Layout />
                </RequireAuth>
              }
            >
              <Route path="/" element={<WarehouseMapPage />} />
              <Route path="/shuttle" element={<ShuttlePage />} />
              <Route
                path="/dashboard"
                element={
                  <RequireRole roles={["admin", "auditor"]}>
                    <Suspense
                      fallback={
                        <div
                          role="status"
                          className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600"
                        >
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          <span>Loading auditor dashboard...</span>
                        </div>
                      }
                    >
                      <DashboardPage />
                    </Suspense>
                  </RequireRole>
                }
              />
              <Route
                path="/users"
                element={
                  <RequireRole roles={["admin"]}>
                    <UsersPage />
                  </RequireRole>
                }
              />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
