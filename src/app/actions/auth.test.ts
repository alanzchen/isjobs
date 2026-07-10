import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { signInAction, signUpAction } from "@/app/actions/auth";
import { initialAuthActionState } from "@/lib/auth-validation";
import { registerWithPassword, signInWithPassword } from "@/lib/auth";
import { consumeAuthRateLimit } from "@/lib/db/queries";

vi.mock("next/headers", () => ({
  headers: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  registerWithPassword: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("@/lib/db/queries", () => ({
  consumeAuthRateLimit: vi.fn(),
}));

describe("auth actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(signInWithPassword).mockReset().mockResolvedValue({} as never);
    vi.mocked(registerWithPassword).mockReset().mockResolvedValue({} as never);
    vi.mocked(headers).mockResolvedValue({
      get: vi.fn((name: string) => (name === "x-forwarded-for" ? "203.0.113.10, 10.0.0.1" : null)),
    } as never);
    vi.mocked(consumeAuthRateLimit).mockResolvedValue(true);
  });

  it("returns field errors without preserving a rejected password", async () => {
    const formData = makeFormData({ email: "not-an-email", password: "short" });

    const state = await signInAction(initialAuthActionState, formData);

    expect(state.status).toBe("error");
    expect(state.fieldErrors.email).toBeTruthy();
    expect(state.fieldErrors.password).toBeTruthy();
    expect(state.values).toEqual({ email: "not-an-email" });
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("rate limits normalized account and client-address keys", async () => {
    vi.mocked(consumeAuthRateLimit).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const formData = makeFormData({
      email: "MAYA@example.com",
      password: "correct-password",
    });

    const state = await signInAction(initialAuthActionState, formData);

    expect(state).toMatchObject({
      status: "error",
      message: "Too many attempts. Please wait 15 minutes and try again.",
    });
    expect(consumeAuthRateLimit).toHaveBeenCalledTimes(2);
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("fails closed with an operator reference when rate-limit storage is unavailable", async () => {
    vi.mocked(consumeAuthRateLimit).mockRejectedValue(new Error("database host detail"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const state = await signInAction(
      initialAuthActionState,
      makeFormData({ email: "maya@example.com", password: "correct-password" }),
    );

    expect(state.message).toMatch(/^Unable to verify this request\. Reference: [0-9a-f-]+$/);
    expect(state.message).not.toContain("database");
    expect(signInWithPassword).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });

  it("uses a generic response for expected invalid credentials", async () => {
    vi.mocked(signInWithPassword).mockRejectedValue(new Error("Invalid email or password"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const state = await signInAction(
      initialAuthActionState,
      makeFormData({ email: "maya@example.com", password: "correct-password" }),
    );

    expect(state.message).toBe("Invalid email or password");
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("adds an operator reference for unexpected sign-in failures", async () => {
    vi.mocked(signInWithPassword).mockRejectedValue(new Error("database host detail"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const state = await signInAction(
      initialAuthActionState,
      makeFormData({ email: "maya@example.com", password: "correct-password" }),
    );

    expect(state.message).toMatch(/^Unable to sign in\. Reference: [0-9a-f-]+$/);
    expect(state.message).not.toContain("database");
    expect(consoleError).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });

  it("redirects successful sign-in to a validated return path", async () => {
    await signInAction(
      initialAuthActionState,
      makeFormData({
        email: "maya@example.com",
        password: "correct-password",
        returnTo: "/jobs/example?tracked=1",
      }),
    );

    expect(redirect).toHaveBeenCalledWith("/jobs/example?tracked=1");
  });

  it("uses a generic unavailable-account response during sign-up", async () => {
    vi.mocked(registerWithPassword).mockRejectedValue(
      new Error("An account with that email already exists"),
    );
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const state = await signUpAction(
      initialAuthActionState,
      makeFormData({
        name: "Maya Chen",
        email: "maya@example.com",
        password: "correct-password",
      }),
    );

    expect(state.message).toBe("Unable to create an account with those details");
    expect(state.values).toEqual({ name: "Maya Chen", email: "maya@example.com" });
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("adds an operator reference for unexpected sign-up failures", async () => {
    vi.mocked(registerWithPassword).mockRejectedValue(new Error("database host detail"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const state = await signUpAction(
      initialAuthActionState,
      makeFormData({
        name: "Maya Chen",
        email: "maya@example.com",
        password: "correct-password",
      }),
    );

    expect(state.message).toMatch(/^Unable to create an account\. Reference: [0-9a-f-]+$/);
    expect(state.message).not.toContain("database");
    expect(consoleError).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });
});

function makeFormData(values: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) {
    formData.set(key, value);
  }
  return formData;
}
