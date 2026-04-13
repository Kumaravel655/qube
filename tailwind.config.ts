import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        qube: {
          bg: "var(--qube-bg)",
          surface: "var(--qube-surface)",
          border: "var(--qube-border)",
          text: "var(--qube-text)",
          muted: "var(--qube-muted)",
          accent: "var(--qube-accent)",
          pass: "var(--qube-pass)",
          warn: "var(--qube-warn)",
          block: "var(--qube-block)"
        }
      }
    }
  },
  plugins: []
};

export default config;
