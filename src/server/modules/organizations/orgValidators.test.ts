import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrganizationSchema, switchWorkspaceSchema } from './orgValidators';

test('createOrganizationSchema accepts valid input and normalizes slug/codes/tax', () => {
  const parsed = createOrganizationSchema.parse({
    name: '  Toko Maju Jaya  ',
    slug: '  Toko-Maju-01 ',
    primaryBusinessTypeCode: 'retail',
    countryCode: 'id',
    currencyCode: 'idr',
    defaultTaxRate: 11,
    timezone: 'Asia/Jakarta',
  });
  assert.equal(parsed.name, 'Toko Maju Jaya');
  assert.equal(parsed.slug, 'toko-maju-01');
  assert.equal(parsed.primaryBusinessTypeCode, 'RETAIL');
  assert.equal(parsed.countryCode, 'ID');
  assert.equal(parsed.currencyCode, 'IDR');
  assert.equal(parsed.defaultTaxRate, '11.00');
  assert.equal(parsed.businessScale, 'small');
});

test('createOrganizationSchema rejects reserved or malformed slugs and invalid timezones', () => {
  assert.equal(
    createOrganizationSchema.safeParse({
      name: 'Admin Org',
      slug: 'admin',
      primaryBusinessTypeCode: 'RETAIL',
    }).success,
    false
  );
  assert.equal(
    createOrganizationSchema.safeParse({
      name: 'Bad Slug',
      slug: 'toko maju!',
      primaryBusinessTypeCode: 'RETAIL',
    }).success,
    false
  );
  assert.equal(
    createOrganizationSchema.safeParse({
      name: 'Bad TZ',
      slug: 'bad-tz-org',
      primaryBusinessTypeCode: 'RETAIL',
      timezone: 'Mars/Olympus',
    }).success,
    false
  );
  assert.equal(
    createOrganizationSchema.safeParse({
      name: 'Bad Tax',
      slug: 'bad-tax-org',
      primaryBusinessTypeCode: 'RETAIL',
      defaultTaxRate: 120,
    }).success,
    false
  );
});

test('createOrganizationSchema blocks mass-assignment of role, OWNER, status, or organizationId', () => {
  for (const extra of [
    { role: 'OWNER' },
    { roleCode: 'OWNER' },
    { status: 'active' },
    { organizationId: 1 },
    { onboardingStep: 'completed' },
  ]) {
    const result = createOrganizationSchema.safeParse({
      name: 'Valid Org',
      slug: 'valid-org',
      primaryBusinessTypeCode: 'RETAIL',
      ...extra,
    });
    assert.equal(result.success, false, `Harus menolak field tambahan ${Object.keys(extra)[0]}`);
  }
});

test('switchWorkspaceSchema validates positive integer organizationId and rejects extra keys', () => {
  assert.equal(switchWorkspaceSchema.safeParse({ organizationId: 42 }).success, true);
  assert.equal(switchWorkspaceSchema.safeParse({ organizationId: 0 }).success, false);
  assert.equal(switchWorkspaceSchema.safeParse({ organizationId: -5 }).success, false);
  assert.equal(switchWorkspaceSchema.safeParse({ organizationId: 1.5 }).success, false);
  assert.equal(switchWorkspaceSchema.safeParse({ organizationId: 1, role: 'OWNER' }).success, false);
});
