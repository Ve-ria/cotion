export type User = { id: string; name: string; role: "admin" | "member" };

export function canDeploy(user: User): boolean {
  return user.role === "admin";
}
