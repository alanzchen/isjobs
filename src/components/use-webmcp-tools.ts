"use client";

import { useEffect } from "react";

import {
  getWebMcpModelContext,
  registerWebMcpTools,
  type WebMcpTool,
} from "@/lib/webmcp";

export function useWebMcpTools(tools: readonly WebMcpTool[]): void {
  useEffect(() => {
    const context = getWebMcpModelContext();
    if (!context) {
      return;
    }
    return registerWebMcpTools(context, tools);
  }, [tools]);
}
