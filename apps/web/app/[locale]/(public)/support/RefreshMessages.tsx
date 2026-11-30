"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function RefreshMessages() {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && !document.querySelector("form :focus")) router.refresh();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [router]);
  return null;
}
