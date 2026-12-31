import { z } from 'zod';

const BRANCH_CODE_REGEX = /^[A-Z0-9_-]{2,40}$/;

export const ROLE_CODES = [
  'OWNER',
  'ADMIN',
  'MANAGER',
  'SUPERVISOR',
  'STAFF',
  'ACCOUNTANT',
  'AUDITOR',
  'VIEWER',
] as const;

export const positiveIntParamSchema = (label: string) =>
  z.coerce
    .number()
    .int(`${label} harus berupa bilangan bulat.`)
    .positive(`${label} harus positif.`);

export const branchIdParamSchema = z.object({
  branchId: positiveIntParamSchema('branchId'),
});

export const memberIdParamSchema = z.object({
  memberId: positiveIntParamSchema('memberId'),
});

export const createBranchSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(
        BRANCH_CODE_REGEX,
        'Kode cabang hanya boleh berisi huruf besar, angka, underscore, atau tanda hubung (2–40 karakter).'
      ),
    name: z
      .string()
      .trim()
      .min(2, 'Nama cabang minimal 2 karakter.')
      .max(150, 'Nama cabang maksimal 150 karakter.'),
    address: z
      .string()
      .trim()
      .max(1000, 'Alamat maksimal 1000 karakter.')
      .optional()
      .nullable(),
  })
  .strict();

export const updateBranchSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Nama cabang minimal 2 karakter.')
      .max(150, 'Nama cabang maksimal 150 karakter.')
      .optional(),
    address: z
      .string()
      .trim()
      .max(1000, 'Alamat maksimal 1000 karakter.')
      .optional()
      .nullable(),
    status: z.enum(['active', 'inactive', 'archived']).optional(),
  })
  .strict()
  .refine((val) => val.name !== undefined || val.address !== undefined || val.status !== undefined, {
    message: 'Minimal satu field pembaruan cabang wajib diisi.',
  });

export const updateMemberRoleSchema = z
  .object({
    roleCode: z.enum(ROLE_CODES),
  })
  .strict();

export const updateMemberBranchesSchema = z
  .object({
    accessScope: z.enum(['all_branches', 'assigned_branches']),
    branchIds: z
      .array(z.number().int().positive('branchId harus positif.'))
      .max(100, 'Maksimal 100 cabang per penugasan.')
      .transform((ids) => [...new Set(ids)]),
  })
  .strict();

export const auditLogQuerySchema = z
  .object({
    branchId: positiveIntParamSchema('branchId').optional(),
    limit: z.coerce.number().int().min(1).max(100).optional().default(50),
  })
  .strict();

export type CreateBranchInput = z.infer<typeof createBranchSchema>;
export type UpdateBranchInput = z.infer<typeof updateBranchSchema>;
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;
export type UpdateMemberBranchesInput = z.infer<typeof updateMemberBranchesSchema>;
