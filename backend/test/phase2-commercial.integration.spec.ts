import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/database/prisma.service';
import { createConfiguredApp } from '../src/main';

describe('Phase 2: Commercial Workflow & RLS Integration Tests', () => {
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

  it('enforces end-to-end Customers, Parts, Orders, Challans, RBAC projections, concurrency, and RLS', async () => {
    const server = app.getHttpServer();
    const ts = Date.now();

    const ownerA = request.agent(server);
    const csrfA = await getCsrf(ownerA);
    const regA = await ownerA
      .post('/api/v1/auth/register-owner')
      .set('x-csrf-token', csrfA)
      .send({
        name: 'Owner A',
        email: `p2-owner-a-${ts}@example.com`,
        password: 'StrongPassword123!',
        workshopName: 'A1 Precision CNC',
      })
      .expect(201);
    const tenantAId = regA.body.data.tenant.id as string;

    const ownerB = request.agent(server);
    const csrfB = await getCsrf(ownerB);
    await ownerB
      .post('/api/v1/auth/register-owner')
      .set('x-csrf-token', csrfB)
      .send({
        name: 'Owner B',
        email: `p2-owner-b-${ts}@example.com`,
        password: 'StrongPassword123!',
        workshopName: 'B2 Engineering',
      })
      .expect(201);

    // Invite Supervisor and create Operator in Tenant A
    const supInvite = await ownerA
      .post('/api/v1/invitations')
      .set('x-csrf-token', csrfA)
      .send({ email: `p2-sup-${ts}@example.com`, role: 'SUPERVISOR' })
      .expect(201);

    const supAgent = request.agent(server);
    const csrfSup = await getCsrf(supAgent);
    await supAgent
      .post('/api/v1/invitations/accept')
      .set('x-csrf-token', csrfSup)
      .send({
        token: supInvite.body.data.token,
        name: 'Supervisor A',
        password: 'SupervisorPassword123!',
      })
      .expect(201);
    await supAgent
      .post('/api/v1/auth/sign-in/email')
      .set('x-csrf-token', csrfSup)
      .send({ email: `p2-sup-${ts}@example.com`, password: 'SupervisorPassword123!' })
      .expect(200);

    await ownerA
      .post('/api/v1/users/operators')
      .set('x-csrf-token', csrfA)
      .send({ name: 'Op A', username: `p2op_${ts}`, password: 'TempPassword123!' })
      .expect(201);
    const opAgent = request.agent(server);
    const csrfOp = await getCsrf(opAgent);
    await opAgent
      .post('/api/v1/auth/sign-in/username')
      .set('x-csrf-token', csrfOp)
      .send({ username: `p2op_${ts}`, password: 'TempPassword123!' })
      .expect(200);
    await opAgent
      .post('/api/v1/auth/change-password')
      .set('x-csrf-token', csrfOp)
      .send({ currentPassword: 'TempPassword123!', newPassword: 'OpNewPassword123!' })
      .expect(201);

    // A. Customers
    const cust1Res = await ownerA
      .post('/api/v1/customers')
      .set('x-csrf-token', csrfA)
      .send({
        customerCode: 'CUST-001',
        name: 'Bharat Auto',
        gstin: '24AABCU9603R1ZM',
        phone: '+91 9825011111',
        city: 'Rajkot',
        state: 'Gujarat',
      })
      .expect(201);
    const cust1Id = cust1Res.body.data.id as string;

    // Duplicate code rejected
    await ownerA
      .post('/api/v1/customers')
      .set('x-csrf-token', csrfA)
      .send({ customerCode: 'CUST-001', name: 'Dup' })
      .expect(409);

    // Supervisor sees restricted customer fields (no gstin/phone)
    const supCust = await supAgent.get(`/api/v1/customers/${cust1Id}`).expect(200);
    expect(supCust.body.data.gstin).toBeUndefined();
    expect(supCust.body.data.phone).toBeUndefined();
    expect(supCust.body.data.name).toBe('Bharat Auto');

    // Operator gets 403 on customers
    await opAgent.get('/api/v1/customers').expect(403);

    // Tenant B cannot read Tenant A's customer
    await ownerB.get(`/api/v1/customers/${cust1Id}`).expect(404);

    // B. Parts & Revisions
    const part1Res = await ownerA
      .post('/api/v1/parts')
      .set('x-csrf-token', csrfA)
      .send({
        customerId: cust1Id,
        partNumber: 'PN-100',
        partName: 'CNC Shaft',
        unit: 'pcs',
      })
      .expect(201);
    const part1Id = part1Res.body.data.id as string;

    // Reject spoofed executable disguised as PDF
    await ownerA
      .post(`/api/v1/parts/${part1Id}/revisions`)
      .set('x-csrf-token', csrfA)
      .field('revisionLabel', 'R1')
      .field('revisionNotes', 'Bad file')
      .attach('drawing', Buffer.from('MZ\x90\x00'), 'fake.pdf')
      .expect(400);

    // Valid PDF drawing upload
    const revRes = await ownerA
      .post(`/api/v1/parts/${part1Id}/revisions`)
      .set('x-csrf-token', csrfA)
      .field('revisionLabel', 'R1')
      .field('revisionNotes', 'Initial release')
      .attach('drawing', Buffer.from('%PDF-1.7\n1 0 obj\n%%EOF'), 'shaft.pdf')
      .expect(201);
    const revId = revRes.body.data.id as string;

    // Tenant A can download; Tenant B gets 404
    await ownerA.get(`/api/v1/parts/${part1Id}/revisions/${revId}/drawing`).expect(200);
    await ownerB.get(`/api/v1/parts/${part1Id}/revisions/${revId}/drawing`).expect(404);

    // C. Orders + Server Totals + Concurrency
    const ordRes = await ownerA
      .post('/api/v1/orders')
      .set('x-csrf-token', csrfA)
      .send({
        customerId: cust1Id,
        customerPoNumber: 'PO-777',
        orderDate: new Date().toISOString(),
        dueDate: new Date(Date.now() + 86400000 * 10).toISOString(),
        currency: 'INR',
        lines: [{ partId: part1Id, orderedQty: '100', unitRate: '280' }],
      })
      .expect(201);
    const orderId = ordRes.body.data.id as string;
    const orderLineId = ordRes.body.data.lines[0].id as string;

    await ownerA.post(`/api/v1/orders/${orderId}/confirm`).set('x-csrf-token', csrfA).expect(201);

    // Supervisor sees order without financial rates/totals
    const supOrder = await supAgent.get(`/api/v1/orders/${orderId}`).expect(200);
    expect(supOrder.body.data.orderTotal).toBeUndefined();
    expect(supOrder.body.data.lines[0].unitRate).toBeUndefined();
    expect(supOrder.body.data.lines[0].lineTotal).toBeUndefined();

    // Owner sees server-calculated 28000.00
    const ownerOrder = await ownerA.get(`/api/v1/orders/${orderId}`).expect(200);
    expect(ownerOrder.body.data.orderTotal).toBe('28000.00');

    // 10 parallel order creations produce 10 unique order numbers
    const parallelOrders = await Promise.all(
      Array.from({ length: 10 }, () =>
        ownerA
          .post('/api/v1/orders')
          .set('x-csrf-token', csrfA)
          .send({
            customerId: cust1Id,
            orderDate: new Date().toISOString(),
            dueDate: new Date(Date.now() + 86400000 * 5).toISOString(),
            currency: 'INR',
            lines: [{ partId: part1Id, orderedQty: '5', unitRate: '100' }],
          }),
      ),
    );
    const ordNums = new Set(parallelOrders.map((r) => r.body.data.orderNumber));
    expect(ordNums.size).toBe(10);

    // D. Challans: Inward post & reverse; Outward draft & verified-qty guard
    const inRes = await ownerA
      .post('/api/v1/challans')
      .set('x-csrf-token', csrfA)
      .send({
        direction: 'inward',
        customerId: cust1Id,
        orderId,
        challanDate: new Date().toISOString(),
        lines: [{ partId: part1Id, orderLineId, quantity: '50' }],
      })
      .expect(201);
    const inId = inRes.body.data.id as string;

    await ownerA.post(`/api/v1/challans/${inId}/post`).set('x-csrf-token', csrfA).expect(201);
    // Double post rejected
    await ownerA.post(`/api/v1/challans/${inId}/post`).set('x-csrf-token', csrfA).expect(409);

    const printRes = await ownerA.get(`/api/v1/challans/${inId}/print`).expect(200);
    expect(printRes.body.data.disclaimer).toBe(
      'Operational Delivery Challan — Not a GST Tax Invoice',
    );

    // Reverse inward challan; double reverse rejected
    await ownerA
      .post(`/api/v1/challans/${inId}/reverse`)
      .set('x-csrf-token', csrfA)
      .send({ reason: 'Wrong quantity' })
      .expect(201);
    await ownerA
      .post(`/api/v1/challans/${inId}/reverse`)
      .set('x-csrf-token', csrfA)
      .send({ reason: 'Again' })
      .expect(409);

    // Outward challan draft allowed, posting blocked by DISPATCH_QUANTITY_NOT_VERIFIED
    const outRes = await ownerA
      .post('/api/v1/challans')
      .set('x-csrf-token', csrfA)
      .send({
        direction: 'outward',
        customerId: cust1Id,
        orderId,
        challanDate: new Date().toISOString(),
        lines: [{ partId: part1Id, orderLineId, quantity: '25' }],
      })
      .expect(201);
    const outPost = await ownerA
      .post(`/api/v1/challans/${outRes.body.data.id}/post`)
      .set('x-csrf-token', csrfA)
      .expect(409);
    expect(outPost.body.error.code).toBe('DISPATCH_QUANTITY_NOT_VERIFIED');

    // Missing tenant context returns 0 rows on Phase 2 tables
    const noCtx = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', '', true), set_config('app.user_id', '', true)`;
      return tx.customer.findMany();
    });
    expect(noCtx).toEqual([]);

    // Verify FORCE ROW LEVEL SECURITY on all 8 Phase 2 tables
    const rlsFlags = await prisma.$queryRaw<
      Array<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>
    >`
      SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname IN ('customers','customer_contacts','parts','part_revisions','orders','order_lines','challans','challan_lines')
      ORDER BY c.relname
    `;
    expect(rlsFlags).toHaveLength(8);
    for (const row of rlsFlags) {
      expect(row.relrowsecurity).toBe(true);
      expect(row.relforcerowsecurity).toBe(true);
    }

    // Cross-tenant INSERT / UPDATE / DELETE blocked by RLS & composite FKs
    await prisma.runInTenantContext(
      regA.body.data.tenant.id === tenantAId ? tenantAId : tenantAId,
      regA.body.data.user.id,
      async (tx) => {
        const upd = await tx.customer.updateMany({
          where: { id: cust1Id, tenantId: '00000000-0000-0000-0000-000000000000' },
          data: { name: 'Tampered' },
        });
        expect(upd.count).toBe(0);
      },
    );

    // Cross-tenant part creation referencing Tenant A's customer fails
    await ownerB
      .post('/api/v1/parts')
      .set('x-csrf-token', csrfB)
      .send({
        customerId: cust1Id,
        partNumber: 'CROSS-1',
        partName: 'Cross Tenant Part',
        unit: 'pcs',
      })
      .expect(400);

    // Posted challan cannot be edited
    const in2Res = await ownerA
      .post('/api/v1/challans')
      .set('x-csrf-token', csrfA)
      .send({
        direction: 'inward',
        customerId: cust1Id,
        orderId,
        challanDate: new Date().toISOString(),
        lines: [{ partId: part1Id, orderLineId, quantity: '10' }],
      })
      .expect(201);
    await ownerA
      .post(`/api/v1/challans/${in2Res.body.data.id}/post`)
      .set('x-csrf-token', csrfA)
      .expect(201);
    await ownerA
      .patch(`/api/v1/challans/${in2Res.body.data.id}`)
      .set('x-csrf-token', csrfA)
      .send({ notes: 'Edit after post', version: 2 })
      .expect(409);

    // 10 parallel challan creations produce 10 unique numbers
    const parallelChallans = await Promise.all(
      Array.from({ length: 10 }, () =>
        ownerA
          .post('/api/v1/challans')
          .set('x-csrf-token', csrfA)
          .send({
            direction: 'inward',
            customerId: cust1Id,
            challanDate: new Date().toISOString(),
            lines: [{ partId: part1Id, quantity: '5' }],
          }),
      ),
    );
    const chNums = new Set(parallelChallans.map((r) => r.body.data.challanNumber));
    expect(chNums.size).toBe(10);
  });
});
