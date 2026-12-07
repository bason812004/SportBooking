import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
    plugins: [react()],
    server: {
        port: 5173
    },
    build: {
        rollupOptions: {
            output: {
                manualChunks: {
                    "react-vendor": ["react", "react-dom", "react-router-dom"],
                    "charts-vendor": ["chart.js", "react-chartjs-2"],
                    "query-vendor": ["@tanstack/react-query"],
                    "form-vendor": ["react-hook-form", "@hookform/resolvers", "zod"],
                    "motion-vendor": ["framer-motion"],
                    "i18n-vendor": ["i18next", "react-i18next"],
                    "realtime-vendor": ["socket.io-client"]
                }
            }
        }
    }
});
