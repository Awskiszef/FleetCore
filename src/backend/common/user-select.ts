export const USER_SAFE_SELECT = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  mustChangePassword: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const USER_PUBLIC_SELECT = {
  id: true,
  fullName: true,
  email: true,
  role: true,
} as const;
