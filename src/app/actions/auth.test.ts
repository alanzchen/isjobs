import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  signInWithPasswordAction,
  signUpWithPasswordAction,
} from "@/app/actions/auth";
import { initialPasswordAuthActionState } from "@/lib/auth-validation";
import {
  authenticatePasswordAccount,
  PasswordAuthError,
  registerPasswordAccount,
} from "@/lib/password-auth";

vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth", () => ({ signOut: vi.fn() }));
vi.mock("@/lib/password-auth", () => {
  class MockPasswordAuthError extends Error {
    constructor(
      readonly code: "invalid-credentials" | "rate-limited" | "username-unavailable",
      message: string,
    ) {
      super(message);
      this.name = "PasswordAuthError";
    }
  }
  return {
    authenticatePasswordAccount: vi.fn(),
    PasswordAuthError: MockPasswordAuthError,
    registerPasswordAccount: vi.fn(),
  };
});

describe("username and password auth actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(headers).mockResolvedValue({
      get: vi.fn((name: string) =>
        name === "x-forwarded-for" ? "203.0.113.10" : null,
      ),
    } as never);
    vi.mocked(registerPasswordAccount).mockResolvedValue({} as never);
    vi.mocked(authenticatePasswordAccount).mockResolvedValue({} as never);
  });

  it("returns field errors without preserving rejected passwords", async () => {
    const state = await signUpWithPasswordAction(
      initialPasswordAuthActionState,
      makeFormData({
        name: "M",
        username: "_bad_",
        password: "short",
        confirmPassword: "different",
      }),
    );

    expect(state.status).toBe("error");
    expect(state.fieldErrors).toMatchObject({
      name: expect.any(String),
      username: expect.any(String),
      password: expect.any(String),
      confirmPassword: expect.any(String),
    });
    expect(state.values).toEqual({ name: "M", username: "_bad_" });
    expect(state).not.toHaveProperty("password");
    expect(registerPasswordAccount).not.toHaveBeenCalled();
  });

  it("passes normalized signup data and the forwarded client address to the service", async () => {
    await signUpWithPasswordAction(
      initialPasswordAuthActionState,
      makeFormData({
        name: "  Maya Chen  ",
        username: "  Maya.Chen  ",
        password: "correct horse battery staple",
        confirmPassword: "correct horse battery staple",
        returnTo: "/jobs/example",
      }),
    );

    expect(registerPasswordAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Maya Chen",
        username: "maya.chen",
        password: "correct horse battery staple",
      }),
      "203.0.113.10",
    );
    expect(redirect).toHaveBeenCalledWith("/jobs/example");
  });

  it("returns a generic duplicate-username response without logging it", async () => {
    vi.mocked(registerPasswordAccount).mockRejectedValue(
      new PasswordAuthError(
        "username-unavailable",
        "Unable to create an account with those details",
      ),
    );
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const state = await signUpWithPasswordAction(
      initialPasswordAuthActionState,
      makeFormData({
        name: "Maya Chen",
        username: "maya.chen",
        password: "correct horse battery staple",
        confirmPassword: "correct horse battery staple",
      }),
    );

    expect(state.message).toBe("Unable to create an account with those details");
    expect(state.values).toEqual({ name: "Maya Chen", username: "maya.chen" });
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("uses the same generic response for an unknown username or wrong password", async () => {
    vi.mocked(authenticatePasswordAccount).mockRejectedValue(
      new PasswordAuthError("invalid-credentials", "Invalid username or password"),
    );

    const state = await signInWithPasswordAction(
      initialPasswordAuthActionState,
      makeFormData({
        username: "missing-user",
        password: "candidate password value",
      }),
    );

    expect(state).toMatchObject({
      status: "error",
      message: "Invalid username or password",
      values: { username: "missing-user" },
    });
  });

  it("fails closed with an operator reference when authentication storage is unavailable", async () => {
    vi.mocked(authenticatePasswordAccount).mockRejectedValue(new Error("database host detail"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const state = await signInWithPasswordAction(
      initialPasswordAuthActionState,
      makeFormData({
        username: "maya.chen",
        password: "correct horse battery staple",
      }),
    );

    expect(state.message).toMatch(/^Unable to sign in\. Reference: [0-9a-f-]+$/);
    expect(state.message).not.toContain("database");
    expect(consoleError).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });

  it("sanitizes an unsafe sign-in return path", async () => {
    await signInWithPasswordAction(
      initialPasswordAuthActionState,
      makeFormData({
        username: "maya.chen",
        password: "correct horse battery staple",
        returnTo: "//evil.example",
      }),
    );

    expect(redirect).toHaveBeenCalledWith("/dashboard");
  });
});

function makeFormData(values: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) {
    formData.set(key, value);
  }
  return formData;
}
