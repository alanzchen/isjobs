// Keep this module dependency-free because client components import these values.
export type DisplayNameActionState = {
  status: "idle" | "error";
  message: string;
  fieldError: string;
  value: string;
};

export const initialDisplayNameActionState: DisplayNameActionState = {
  status: "idle",
  message: "",
  fieldError: "",
  value: "",
};

export type PasswordAuthFieldErrors = Partial<
  Record<"confirmPassword" | "currentPassword" | "name" | "password" | "username", string>
>;

export type PasswordAuthActionState = {
  status: "idle" | "error";
  message: string;
  fieldErrors: PasswordAuthFieldErrors;
  values: { name?: string; username?: string };
};

export const initialPasswordAuthActionState: PasswordAuthActionState = {
  status: "idle",
  message: "",
  fieldErrors: {},
  values: {},
};
