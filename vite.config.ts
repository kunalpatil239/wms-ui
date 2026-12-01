import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const fileEnv = loadEnv(mode, process.cwd(), "");

  const rawApiBaseUrl =
    process.env.VITE_API_BASE_URL?.trim() ||
    process.env.REACT_APP_API_BASE_URL?.trim() ||
    process.env.API_BASE_URL?.trim() ||
    fileEnv.VITE_API_BASE_URL?.trim() ||
    fileEnv.REACT_APP_API_BASE_URL?.trim() ||
    fileEnv.API_BASE_URL?.trim() ||
    "http://127.0.0.1:8000";

  const normalizedApiBaseUrl = rawApiBaseUrl.replace(/\/+$/, "");

  const host = process.env.HOST?.trim() || "127.0.0.1";
  const parsedPort = Number(process.env.PORT);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 5173;

  return {
    plugins: [react(), tailwindcss()],
    define: {
      __API_BASE_URL__: JSON.stringify(normalizedApiBaseUrl),
    },
    server: {
      host,
      port,
      strictPort: true,
    },
    preview: {
      host,
      port,
      strictPort: true,
    },
    optimizeDeps: {
      include: [
        "react",
        "react-dom",
        "react-router",
        "@tanstack/react-query",
        "recharts",
        "zod",
        "lucide-react",
      ],
    },
  };
});
