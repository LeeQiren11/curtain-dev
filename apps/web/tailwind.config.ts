import type { Config } from "tailwindcss";

/**
 * 设计系统：黑白灰，点线面（手册第 10 章）。
 * 颜色只引用 globals.css 中的 CSS 变量，组件里不写死色值。
 * 字号只允许 12 / 14 / 16 / 20 / 28 / 40（10.3），因此整体覆盖 fontSize。
 */
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    colors: {
      transparent: "transparent",
      current: "currentColor",
      ink: "var(--ink)",
      paper: "var(--paper)",
      gray: {
        50: "var(--gray-50)",
        100: "var(--gray-100)",
        300: "var(--gray-300)",
        500: "var(--gray-500)",
        700: "var(--gray-700)",
      },
    },
    fontSize: {
      xs: ["12px", { lineHeight: "1.6" }],
      sm: ["14px", { lineHeight: "1.6" }],
      base: ["16px", { lineHeight: "1.6" }],
      lg: ["20px", { lineHeight: "1.5" }],
      xl: ["28px", { lineHeight: "1.4" }],
      "2xl": ["40px", { lineHeight: "1.3" }],
    },
    borderRadius: {
      none: "0px",
      DEFAULT: "var(--radius)",
      field: "2px", // 仅输入框和标签
      full: "9999px", // 仅用于“点”
    },
    screens: {
      tablet: "640px",
      desktop: "1025px",
    },
    extend: {
      fontFamily: {
        sans: [
          "'Inter Variable'",
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "'PingFang SC'",
          "'Microsoft YaHei'",
          "'Noto Sans SC'",
          "sans-serif",
        ],
      },
      minHeight: { touch: "44px" },
      minWidth: { touch: "44px" },
      backgroundImage: { dots: "var(--dot-grid)" },
      backgroundSize: { dotgrid: "var(--dot-size)" },
    },
  },
  plugins: [],
};

export default config;
