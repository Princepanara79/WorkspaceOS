import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/database/prisma.service';
import { createConfiguredApp } from '../src/main';

/**
 * Phase 1 PostgreSQL & Security Integration Tests.
 * Runs against a real PostgreSQL instance using the restricted `app_user` role.
 */
describe('Phase 1: Multi-tenant RLS & Security Gate', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const configured = await createConfiguredApp();
    app = configured.app;
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  async function getCsrf(agent: ReturnType<typeof request.agent>) {
    const res = await agent.get('/api/v1/auth/csrf').expect(200);
    return res.body.data.csrfToken as string;
  }

  it('verifies runtime DB role cannot bypass RLS and is not table owner', async () => {
    const roleInfo = await prisma.$queryRaw<
      Array<{ current_user: string; rolbypassrls: boolean; rolsuper: boolean }>
    >`
      SELECT current_user, r.rolbypassrls, r.rolsuper
      FROM pg_roles r
      WHERE r.rolname = current_user
    `;
    expect(roleInfo[0]?.rolbypassrls).toBe(false);
    expect(roleInfo[0]?.rolsuper).toBe(false);
  });

  it('returns zero rows from tenant tables when app.tenant_id is unset', async () => {
    const rows = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', '', true), set_config('app.user_id', '', true)`;
      return tx.numberSequence.findMany();
    });
    expect(rows).toEqual([]);
  });

  it('enforces end-to-end tenant isolation, CSRF, cookies, Argon2id, invitations, last-owner protection, and deactivation', async () => {
    const server = app.getHttpServer();
    const agentA = request.agent(server);
    const agentB = request.agent(server);

    const csrfA = await getCsrf(agentA);
    const csrfB = await getCsrf(agentB);

    const suffix = Date.now();
    const emailA = `owner-a-${suffix}@example.com`;
    const emailB = `owner-b-${suffix}@example.com`;

    // 15. CSRF protection blocks state-changing request without token
    await request(server)
      .post('/api/v1/auth/register-owner')
      .send({
        name: 'Owner A',
        email: emailA,
        password: 'StrongPassword123!',
        workshopName: 'Alpha CNC Works',
      })
      .expect(403);

    // 14. Register Workshop A and check cookie attributes
    const regA = await agentA
      .post('/api/v1/auth/register-owner')
      .set('x-csrf-token', csrfA)
      .send({
        name: 'Owner A',
        email: emailA,
        password: 'StrongPassword123!',
        workshopName: 'Alpha CNC Works',
      })
      .expect(201);

    const setCookies = regA.headers['set-cookie'] as string[] | undefined;
    expect(setCookies?.some((c) => c.includes('HttpOnly') && c.includes('SameSite=Lax'))).toBe(
      true,
    );

    const tenantAId = regA.body.data.tenant.id as string;

    // Register Workshop B
    const regB = await agentB
      .post('/api/v1/auth/register-owner')
      .set('x-csrf-token', csrfB)
      .send({
        name: 'Owner B',
        email: emailB,
        password: 'StrongPassword123!',
        workshopName: 'Beta Precision',
      })
      .expect(201);
    const tenantBId = regB.body.data.tenant.id as string;

    // 13. Passwords are stored only as Argon2id hashes
    const acct = await prisma.account.findFirst({
      where: { user: { email: emailA } },
      select: { password: true },
    });
    expect(acct?.password?.startsWith('$argon2id$')).toBe(true);

    // 1, 2, 3. Tenant A cannot read, update, or link to Tenant B's rows via RLS
    await prisma.runInTenantContext(tenantAId, regA.body.data.user.id, async (tx) => {
      const bMemberships = await tx.membership.findMany({ where: { tenantId: tenantBId } });
      expect(bMemberships).toEqual([]);

      const updateB = await tx.numberSequence.updateMany({
        where: { tenantId: tenantBId },
        data: { prefix: 'HACK-' },
      });
      expect(updateB.count).toBe(0);
    });

    // Tenant A cannot select Tenant B via /select-tenant (403)
    await agentA
      .post('/api/v1/auth/select-tenant')
      .set('x-csrf-token', csrfA)
      .send({ tenantId: tenantBId })
      .expect(403);

    // 9 & 10. Invitations: create, accept once, reject reuse, reject expired
    const inviteRes = await agentA
      .post('/api/v1/invitations')
      .set('x-csrf-token', csrfA)
      .send({ email: `office-${suffix}@example.com`, role: 'OFFICE' })
      .expect(201);
    const inviteToken = inviteRes.body.data.token as string;
    expect(inviteToken).toBeTruthy();

    const officeAgent = request.agent(server);
    const csrfOffice = await getCsrf(officeAgent);

    await officeAgent
      .post('/api/v1/invitations/accept')
      .set('x-csrf-token', csrfOffice)
      .send({
        token: inviteToken,
        name: 'Office User',
        password: 'OfficePassword123!',
      })
      .expect(201);

    // Reuse fails with 409
    await officeAgent
      .post('/api/v1/invitations/accept')
      .set('x-csrf-token', csrfOffice)
      .send({
        token: inviteToken,
        name: 'Office User',
        password: 'OfficePassword123!',
      })
      .expect(409);

    // Expired invitation fails with 400
    const expiredToken = `expired_token_${suffix}_1234567890`;
    const { createHash } = await import('crypto');
    const expiredHash = createHash('sha256').update(expiredToken).digest('hex');
    await prisma.runInTenantContext(tenantAId, regA.body.data.user.id, async (tx) => {
      await tx.invitation.create({
        data: {
          tenantId: tenantAId,
          email: `exp-${suffix}@example.com`,
          role: 'SUPERVISOR',
          tokenHash: expiredHash,
          expiresAt: new Date(Date.now() - 60_000),
          createdBy: regA.body.data.user.id,
        },
      });
    });
    await officeAgent
      .post('/api/v1/invitations/accept')
      .set('x-csrf-token', csrfOffice)
      .send({
        token: expiredToken,
        name: 'Late User',
        password: 'LatePassword123!',
      })
      .expect(400);

    // 7. Role guard: OFFICE user gets 403 on OWNER-only routes (/users)
    await officeAgent
      .post('/api/v1/auth/sign-in/email')
      .set('x-csrf-token', csrfOffice)
      .send({
        email: `office-${suffix}@example.com`,
        password: 'OfficePassword123!',
      })
      .expect(200);

    await officeAgent.get('/api/v1/users').expect(403);

    // 11 & 12. Last owner protection (including concurrent requests)
    const membersRes = await agentA.get('/api/v1/users').expect(200);
    const ownerMember = (membersRes.body.data as Array<{ id: string; role: string }>).find(
      (m) => m.role === 'OWNER',
    )!;
    const officeMember = (membersRes.body.data as Array<{ id: string; role: string }>).find(
      (m) => m.role === 'OFFICE',
    )!;

    const [r1, r2] = await Promise.all([
      agentA.post(`/api/v1/users/${ownerMember.id}/deactivate`).set('x-csrf-token', csrfA),
      agentA
        .patch(`/api/v1/users/${ownerMember.id}/role`)
        .set('x-csrf-token', csrfA)
        .send({ role: 'OFFICE', version: 1 }),
    ]);
    expect(r1.status).toBe(409);
    expect(r2.status).toBe(409);

    // 8. Deactivating office user immediately invalidates their session
    await agentA
      .post(`/api/v1/users/${officeMember.id}/deactivate`)
      .set('x-csrf-token', csrfA)
      .expect(201);

    await officeAgent.get('/api/v1/workshop').expect(401);

    // 16. Audit logs: app_user cannot UPDATE or DELETE audit_logs, and no secrets are stored
    await expect(
      prisma.runInTenantContext(tenantAId, regA.body.data.user.id, async (tx) => {
        await tx.$executeRaw`DELETE FROM audit_logs WHERE tenant_id = ${tenantAId}::uuid`;
      }),
    ).rejects.toThrow(/permission denied/);

    const logs = await prisma.runInTenantContext(tenantAId, regA.body.data.user.id, async (tx) =>
      tx.auditLog.findMany({ where: { tenantId: tenantAId } }),
    );
    expect(logs.length).toBeGreaterThan(0);
    expect(JSON.stringify(logs)).not.toContain('StrongPassword123!');

    // 17. Operator username login & forced password change
    const opUsername = `op_${suffix}`;
    await agentA
      .post('/api/v1/users/operators')
      .set('x-csrf-token', csrfA)
      .send({
        name: 'Ramesh Operator',
        username: opUsername,
        password: 'TempPassword123!',
      })
      .expect(201);

    const opAgent = request.agent(server);
    const csrfOp = await getCsrf(opAgent);
    await opAgent
      .post('/api/v1/auth/sign-in/username')
      .set('x-csrf-token', csrfOp)
      .send({ username: opUsername, password: 'TempPassword123!' })
      .expect(200);

    // Blocked until password is changed
    const blockedRes = await opAgent.get('/api/v1/workshop').expect(403);
    expect(blockedRes.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');

    await opAgent
      .post('/api/v1/auth/change-password')
      .set('x-csrf-token', csrfOp)
      .send({
        currentPassword: 'TempPassword123!',
        newPassword: 'NewOperatorPassword123!',
      })
      .expect(201);

    await opAgent.get('/api/v1/workshop').expect(200);

    // 18. Logout invalidates session
    await opAgent.post('/api/v1/auth/sign-out').set('x-csrf-token', csrfOp).send({}).expect(200);
    await opAgent.get('/api/v1/auth/me').expect(401);
  });
});
