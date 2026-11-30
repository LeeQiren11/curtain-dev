import "server-only";

export function isVelunoStaging() {
  return process.env.APP_BASE_URL?.replace(/\/$/, "") === "https://veluno-staging.reassuringboar64.chatgpt.site";
}
