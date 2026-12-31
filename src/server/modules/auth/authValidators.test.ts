import test from 'node:test';
import assert from 'node:assert/strict';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from './authValidators';

test('registerSchema normalizes email and rejects unknown fields or weak passwords', () => {
  const ok = registerSchema.safeParse({
    email: '  OWNER@BizFlow.Test ',
    password: 'StrongPassword1',
    fullName: 'Owner Satu',
  });
  assert.equal(ok.success, true);
  if (ok.success) {
    assert.equal(ok.data.email, 'owner@bizflow.test');
  }

  // Rejects mass-assignment fields like role / status / organization_id
  const injected = registerSchema.safeParse({
    email: 'owner@bizflow.test',
    password: 'StrongPassword1',
    fullName: 'Owner',
    role: 'OWNER',
    status: 'active',
  });
  assert.equal(injected.success, false);

  // Rejects weak password (no digit or too short)
  assert.equal(
    registerSchema.safeParse({
      email: 'a@b.co',
      password: 'onlyletterslongpassword',
      fullName: 'User',
    }).success,
    false
  );
  assert.equal(
    registerSchema.safeParse({
      email: 'a@b.co',
      password: 'Short1',
      fullName: 'User',
    }).success,
    false
  );
});

test('loginSchema, forgotPasswordSchema, and resetPasswordSchema reject unexpected keys', () => {
  assert.equal(
    loginSchema.safeParse({ email: 'u@test.co', password: 'x', activeOrgId: 99 }).success,
    false
  );
  assert.equal(forgotPasswordSchema.safeParse({ email: 'not-an-email' }).success, false);
  assert.equal(
    resetPasswordSchema.safeParse({ token: 'short', newPassword: 'StrongPassword1' }).success,
    false
  );
});
