import type { Config } from "tailwindcss";

/**
 * 设计系统：点线面（手册第 10 章），2026-12-02 按负责人要求改为“高端窗帘面料 / 酒店工程”风格：
 * 暖白底、深炭色文字、香槟铜点缀色（accent）、衬线标题字体（display）。
 * 字号在 10.3 的六级之外新增 3xl（56px）只用于首页轮播大标题。
 * 颜色只引用 globals.css 中的 CSS 变量，组件里不写死色值。
 * 字号只允许 12 / 14 / 16 / 20 / 28 / 40（10.3），因此整体覆盖 fontSize。
 */
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    colors: {
      transparent: "transparent",
      current: "currentColor",
      black: "#000000",
      white: "#ffffff",
      ink: "var(--ink)",
      paper: "var(--paper)",
      sand: "var(--sand)",
      accent: { DEFAULT: "var(--accent)", deep: "var(--accent-deep)", soft: "var(--accent-soft)" },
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
      "3xl": ["56px", { lineHeight: "1.15" }],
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
        display: ["'Cormorant Garamond'", "'Songti SC'", "'Noto Serif SC'", "STSong", "serif"],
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
