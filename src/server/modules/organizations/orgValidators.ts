import { z } from 'zod';

export const RESERVED_ORG_SLUGS = new Set([
  'api',
  'admin',
  'platform',
  'auth',
  'login',
  'logout',
  'register',
  'settings',
  'workspaces',
  'organizations',
  'audit-logs',
  'health',
  'static',
  'assets',
]);

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const createOrganizationSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Nama organisasi minimal 2 karakter.')
      .max(150, 'Nama organisasi maksimal 150 karakter.'),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(2, 'Slug organisasi minimal 2 karakter.')
      .max(100, 'Slug organisasi maksimal 100 karakter.')
      .regex(SLUG_REGEX, 'Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung.')
      .refine((val) => !RESERVED_ORG_SLUGS.has(val), {
        message: 'Slug tersebut dicadangkan oleh sistem. Gunakan slug lain.',
      }),
    description: z
      .string()
      .trim()
      .max(1000, 'Deskripsi maksimal 1000 karakter.')
      .optional()
      .nullable(),
    primaryBusinessTypeCode: z
      .string()
      .trim()
      .toUpperCase()
      .min(2, 'Jenis usaha wajib dipilih.')
      .max(50, 'Kode jenis usaha tidak valid.'),
    businessScale: z
      .enum(['micro', 'small', 'medium', 'enterprise'])
      .optional()
      .default('small'),
    countryCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/, 'Kode negara harus 2 huruf ISO (mis. ID).')
      .optional()
      .default('ID'),
    currencyCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, 'Kode mata uang harus 3 huruf ISO (mis. IDR).')
      .optional()
      .default('IDR'),
    defaultTaxRate: z
      .number()
      .finite('Tarif pajak harus berupa angka valid.')
      .min(0, 'Tarif pajak minimal 0%.')
      .max(100, 'Tarif pajak maksimal 100%.')
      .optional()
      .default(0)
      .transform((n) => n.toFixed(2)),
    timezone: z
      .string()
      .trim()
      .min(2, 'Zona waktu wajib diisi.')
      .max(64, 'Zona waktu maksimal 64 karakter.')
      .refine(isValidIanaTimezone, {
        message: 'Zona waktu IANA tidak valid (mis. Asia/Jakarta).',
      })
      .optional()
      .default('Asia/Jakarta'),
  })
  .strict();

export const switchWorkspaceSchema = z
  .object({
    organizationId: z
      .number()
      .int('organizationId harus berupa bilangan bulat.')
      .positive('organizationId harus positif.'),
  })
  .strict();

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
export type SwitchWorkspaceInput = z.infer<typeof switchWorkspaceSchema>;
