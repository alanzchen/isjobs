// Keep this module dependency-free because client components import these values.
export type AdminUserActionState = {
  status: "idle" | "error" | "success";
  message: string;
  fieldErrors: Partial<Record<"name" | "role", string>>;
};

export const initialAdminUserActionState: AdminUserActionState = {
  status: "idle",
  message: "",
  fieldErrors: {},
};
