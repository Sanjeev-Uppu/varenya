const c = (name) => `rgb(var(--color-${name}) / <alpha-value>)`;
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: c("primary"), hover: c("primary-hover"), soft: c("primary-soft") },
        secondary: c("secondary"), bg: c("bg"), surface: c("surface"), line: c("border"),
        ink: { DEFAULT: c("text"), muted: c("text-muted") }, onprimary: c("on-primary"),
        danger: c("danger"), success: c("success"),
      },
      fontFamily: { display: "var(--font-display)", sans: "var(--font-body)" },
      borderRadius: { sm: "var(--radius-sm)", md: "var(--radius-md)", lg: "var(--radius-lg)" },
    },
  },
};
