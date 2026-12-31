import { z } from 'zod';

const normalizedEmail = z
  .string()
  .trim()
  .toLowerCase()
  .email('Format email tidak valid.')
  .max(255, 'Email maksimal 255 karakter.');

const strongPassword = z
  .string()
  .min(10, 'Password minimal 10 karakter.')
  .max(128, 'Password maksimal 128 karakter.')
  .refine((v) => /[a-zA-Z]/.test(v) && /\d/.test(v), {
    message: 'Password wajib mengandung huruf dan angka.',
  });

export const registerSchema = z
  .object({
    email: normalizedEmail,
    password: strongPassword,
    fullName: z
      .string()
      .trim()
      .min(2, 'Nama lengkap minimal 2 karakter.')
      .max(150, 'Nama lengkap maksimal 150 karakter.'),
  })
  .strict();

export const loginSchema = z
  .object({
    email: normalizedEmail,
    password: z.string().min(1, 'Password wajib diisi.').max(128),
  })
  .strict();

export const verifyEmailSchema = z
  .object({
    token: z.string().trim().min(20, 'Token tidak valid.').max(256),
  })
  .strict();

export const forgotPasswordSchema = z
  .object({
    email: normalizedEmail,
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(20, 'Token tidak valid.').max(256),
    newPassword: strongPassword,
  })
  .strict();

export const sessionIdParamSchema = z.object({
  sessionId: z.coerce.number().int().positive(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
