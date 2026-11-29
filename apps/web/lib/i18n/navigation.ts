import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

/** 站内跳转一律用这里导出的 Link / redirect / useRouter，自动带上语言前缀。 */
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
