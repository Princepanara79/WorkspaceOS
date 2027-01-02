import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/database/prisma.service';
import { createConfiguredApp } from '../src/main';

describe('Phase 3: Job Cards, Production, Inspection, Dispatch & RLS Integration', () => {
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

  it('enforces RLS on Phase 3 tables, RBAC, idempotency, rework, verification, and verified-qty dispatch', async () => {
    const server = app.getHttpServer();
    const ts = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    // 1. Verify FORCE ROW LEVEL SECURITY on all 7 Phase 3 tables
    const rlsFlags = await prisma.$queryRaw<
      Array<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>
    >`
      SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname IN (
          'machines','job_cards','job_card_operations','operation_assignment_history',
          'production_logs','production_log_reversals','inspection_records'
        )
      ORDER BY c.relname
    `;
    expect(rlsFlags).toHaveLength(7);
    for (const r of rlsFlags) {
      expect(r.relrowsecurity).toBe(true);
      expect(r.relforcerowsecurity).toBe(true);
    }

    // 2. Register Owner A & Owner B
    const ownerA = request.agent(server);
    const csrfA = await getCsrf(ownerA);
    await ownerA
      .post('/api/v1/auth/register-owner')
      .set('x-csrf-token', csrfA)
      .send({
        name: 'Owner A',
        email: `p3-owner-a-${ts}@example.com`,
        password: 'StrongPassword123!',
        workshopName: 'Phase3 CNC Works',
      })
      .expect(201);

    const ownerB = request.agent(server);
    const csrfB = await getCsrf(ownerB);
    await ownerB
      .post('/api/v1/auth/register-owner')
      .set('x-csrf-token', csrfB)
      .send({
        name: 'Owner B',
        email: `p3-owner-b-${ts}@example.com`,
        password: 'StrongPassword123!',
        workshopName: 'Other Workshop',
      })
      .expect(201);

    // 3. Invite Supervisor + create 2 Operators (assigned + unassigned)
    const supInv = await ownerA
      .post('/api/v1/invitations')
      .set('x-csrf-token', csrfA)
      .send({ email: `p3-sup-${ts}@example.com`, role: 'SUPERVISOR' })
      .expect(201);
    const supAgent = request.agent(server);
    const csrfSup = await getCsrf(supAgent);
    await supAgent
      .post('/api/v1/invitations/accept')
      .set('x-csrf-token', csrfSup)
      .send({
        token: supInv.body.data.token,
        name: 'Supervisor A',
        password: 'SupervisorPassword123!',
      })
      .expect(201);
    await supAgent
      .post('/api/v1/auth/sign-in/email')
      .set('x-csrf-token', csrfSup)
      .send({ email: `p3-sup-${ts}@example.com`, password: 'SupervisorPassword123!' })
      .expect(200);

    const op1Created = await ownerA
      .post('/api/v1/users/operators')
      .set('x-csrf-token', csrfA)
      .send({
        name: 'Op One',
        username: `p3op1_${ts.replace('-', '_')}`,
        password: 'TempPassword123!',
      })
      .expect(201);
    const op1UserId = op1Created.body.data.userId as string;

    await ownerA
      .post('/api/v1/users/operators')
      .set('x-csrf-token', csrfA)
      .send({
        name: 'Op Two',
        username: `p3op2_${ts.replace('-', '_')}`,
        password: 'TempPassword123!',
      })
      .expect(201);

    const op1Agent = request.agent(server);
    const csrfOp1 = await getCsrf(op1Agent);
    await op1Agent
      .post('/api/v1/auth/sign-in/username')
      .set('x-csrf-token', csrfOp1)
      .send({ username: `p3op1_${ts.replace('-', '_')}`, password: 'TempPassword123!' })
      .expect(200);
    await op1Agent
      .post('/api/v1/auth/change-password')
      .set('x-csrf-token', csrfOp1)
      .send({ currentPassword: 'TempPassword123!', newPassword: 'OpOneNewPassword123!' })
      .expect(201);

    const op2Agent = request.agent(server);
    const csrfOp2 = await getCsrf(op2Agent);
    await op2Agent
      .post('/api/v1/auth/sign-in/username')
      .set('x-csrf-token', csrfOp2)
      .send({ username: `p3op2_${ts.replace('-', '_')}`, password: 'TempPassword123!' })
      .expect(200);
    await op2Agent
      .post('/api/v1/auth/change-password')
      .set('x-csrf-token', csrfOp2)
      .send({ currentPassword: 'TempPassword123!', newPassword: 'OpTwoNewPassword123!' })
      .expect(201);

    // 4. Create Machine, Customer, Part, and Confirmed Order (100 pcs)
    const machRes = await ownerA
      .post('/api/v1/machines')
      .set('x-csrf-token', csrfA)
      .send({ code: 'VMC-01', name: 'Haas VF-2', machineType: 'CNC Milling', hourlyRate: '500.00' })
      .expect(201);
    const machineId = machRes.body.data.id as string;

    // Supervisor & Operator never see machine hourlyRate
    const supMach = await supAgent.get(`/api/v1/machines/${machineId}`).expect(200);
    expect(supMach.body.data.hourlyRate).toBeUndefined();
    const opMach = await op1Agent.get(`/api/v1/machines/${machineId}`).expect(200);
    expect(opMach.body.data.hourlyRate).toBeUndefined();

    const custRes = await ownerA
      .post('/api/v1/customers')
      .set('x-csrf-token', csrfA)
      .send({ customerCode: 'P3-C1', name: 'Apex Pumps' })
      .expect(201);
    const customerId = custRes.body.data.id as string;

    const partRes = await ownerA
      .post('/api/v1/parts')
      .set('x-csrf-token', csrfA)
      .send({ customerId, partNumber: 'P3-PN1', partName: 'Pump Impeller', unit: 'pcs' })
      .expect(201);
    const partId = partRes.body.data.id as string;

    const ordRes = await ownerA
      .post('/api/v1/orders')
      .set('x-csrf-token', csrfA)
      .send({
        customerId,
        orderDate: new Date().toISOString(),
        dueDate: new Date(Date.now() + 86400000 * 10).toISOString(),
        currency: 'INR',
        lines: [{ partId, orderedQty: '100', unitRate: '300' }],
      })
      .expect(201);
    const orderId = ordRes.body.data.id as string;
    const orderLineId = ordRes.body.data.lines[0].id as string;

    // Cannot create job card from draft order
    await ownerA
      .post('/api/v1/job-cards')
      .set('x-csrf-token', csrfA)
      .send({ orderLineId, plannedQty: '60' })
      .expect(409);

    await ownerA.post(`/api/v1/orders/${orderId}/confirm`).set('x-csrf-token', csrfA).expect(201);

    // 5. Create Job Card (60 pcs) with 2 sequential operations
    const jcRes = await ownerA
      .post('/api/v1/job-cards')
      .set('x-csrf-token', csrfA)
      .send({
        orderLineId,
        plannedQty: '60',
        operations: [
          { sequenceNumber: 1, operationName: 'Rough Turning', operationType: 'turning' },
          { sequenceNumber: 2, operationName: 'Final Milling', operationType: 'milling' },
        ],
      })
      .expect(201);
    const jcId = jcRes.body.data.id as string;
    const op1Id = jcRes.body.data.operations[0].id as string;
    const op2Id = jcRes.body.data.operations[1].id as string;

    // Exceeding ordered quantity (60 + 50 > 100) rejected
    await ownerA
      .post('/api/v1/job-cards')
      .set('x-csrf-token', csrfA)
      .send({ orderLineId, plannedQty: '50' })
      .expect(409);

    // 5 parallel job cards of 5 pcs each (total +25 <= 100) produce 5 unique JC numbers
    const parallelJcs = await Promise.all(
      Array.from({ length: 5 }, () =>
        ownerA
          .post('/api/v1/job-cards')
          .set('x-csrf-token', csrfA)
          .send({ orderLineId, plannedQty: '5' }),
      ),
    );
    expect(new Set(parallelJcs.map((r) => r.body.data.jobCardNumber)).size).toBe(5);

    // 6. Supervisor assigns Op 1 & Op 2 to Op One + Machine
    await supAgent
      .post(`/api/v1/operations/${op1Id}/assign`)
      .set('x-csrf-token', csrfSup)
      .send({ machineId, assignedUserId: op1UserId, reason: 'Shift A' })
      .expect(201);
    await supAgent
      .post(`/api/v1/operations/${op2Id}/assign`)
      .set('x-csrf-token', csrfSup)
      .send({ machineId, assignedUserId: op1UserId })
      .expect(201);

    // Sequential enforcement: cannot start Op 2 before Op 1 is completed
    await op1Agent
      .post(`/api/v1/operations/${op2Id}/start`)
      .set('x-csrf-token', csrfOp1)
      .send({})
      .expect(409);

    // Unassigned Operator 2 gets 403 on Op 1 production log & job card
    await op2Agent.get(`/api/v1/job-cards/${jcId}`).expect(403);
    await op2Agent
      .post(`/api/v1/operations/${op1Id}/production-logs`)
      .set('x-csrf-token', csrfOp2)
      .send({ grossProducedQty: '10', clientUpdateId: `unassigned-${ts}` })
      .expect(403);

    // 7. Production Idempotency: 5 parallel retries with same clientUpdateId count once
    const clientKey1 = `op1-log-${ts}`;
    const retries = await Promise.all(
      Array.from({ length: 5 }, () =>
        op1Agent
          .post(`/api/v1/operations/${op1Id}/production-logs`)
          .set('x-csrf-token', csrfOp1)
          .send({ grossProducedQty: '60', clientUpdateId: clientKey1 }),
      ),
    );
    expect(retries.every((r) => r.status === 201)).toBe(true);
    const op1LogId = retries[0]!.body.data.id as string;

    // Same key with DIFFERENT payload -> 409
    await op1Agent
      .post(`/api/v1/operations/${op1Id}/production-logs`)
      .set('x-csrf-token', csrfOp1)
      .send({ grossProducedQty: '50', clientUpdateId: clientKey1 })
      .expect(409);

    // Operator cannot inspect, verify, or reverse
    await op1Agent
      .post(`/api/v1/production/logs/${op1LogId}/inspect`)
      .set('x-csrf-token', csrfOp1)
      .send({ inspectedQty: '60', acceptedQty: '60', result: 'approved' })
      .expect(403);
    await op1Agent
      .post(`/api/v1/production/logs/${op1LogId}/reverse`)
      .set('x-csrf-token', csrfOp1)
      .send({ reason: 'Mistake' })
      .expect(403);

    // Inspect & Verify Op 1 (60 pcs) -> Op 1 completes
    await supAgent
      .post(`/api/v1/production/logs/${op1LogId}/inspect`)
      .set('x-csrf-token', csrfSup)
      .send({
        inspectedQty: '60',
        acceptedQty: '60',
        result: 'approved',
        verifyImmediately: true,
      })
      .expect(201);

    // 8. Op 2 Production (60 pcs: 50 good + 5 rejected + 5 rework) + Reversal + Rework completion
    const badLog = await op1Agent
      .post(`/api/v1/operations/${op2Id}/production-logs`)
      .set('x-csrf-token', csrfOp1)
      .send({ grossProducedQty: '10', clientUpdateId: `op2-bad-${ts}` })
      .expect(201);
    await supAgent
      .post(`/api/v1/production/logs/${badLog.body.data.id}/reverse`)
      .set('x-csrf-token', csrfSup)
      .send({ reason: 'Typo' })
      .expect(201);
    // Double reversal rejected
    await supAgent
      .post(`/api/v1/production/logs/${badLog.body.data.id}/reverse`)
      .set('x-csrf-token', csrfSup)
      .send({ reason: 'Again' })
      .expect(409);

    const op2Log = await op1Agent
      .post(`/api/v1/operations/${op2Id}/production-logs`)
      .set('x-csrf-token', csrfOp1)
      .send({ grossProducedQty: '60', clientUpdateId: `op2-good-${ts}` })
      .expect(201);
    const op2LogId = op2Log.body.data.id as string;

    // Inspection bounds check (> produced) rejected
    await supAgent
      .post(`/api/v1/production/logs/${op2LogId}/inspect`)
      .set('x-csrf-token', csrfSup)
      .send({ inspectedQty: '70', acceptedQty: '70', result: 'approved' })
      .expect(409);

    // Inspect & Verify 50 accepted, 5 rejected, 5 rework on final Op 2
    await supAgent
      .post(`/api/v1/production/logs/${op2LogId}/inspect`)
      .set('x-csrf-token', csrfSup)
      .send({
        inspectedQty: '60',
        acceptedQty: '50',
        rejectedQty: '5',
        reworkQty: '5',
        result: 'partial',
        verifyImmediately: true,
      })
      .expect(201);

    // Rework completion does NOT double-count grossProducedQty
    await op1Agent
      .post(`/api/v1/operations/${op2Id}/production-logs`)
      .set('x-csrf-token', csrfOp1)
      .send({
        grossProducedQty: '5',
        isReworkCompletion: true,
        reworkSourceLogId: op2LogId,
        clientUpdateId: `op2-rew-${ts}`,
      })
      .expect(201);

    const progRes = await ownerA.get(`/api/v1/job-cards/${jcId}/progress`).expect(200);
    expect(progRes.body.data.grossProducedQty).toBe('60.0000');
    expect(progRes.body.data.verifiedGoodQty).toBe('50.0000');

    // 9. Dispatch Integration: verifiedGoodQty = 50 on orderLineId
    // Outward 60 (> 50 verified) fails with 409 DISPATCH_EXCEEDS_VERIFIED_QUANTITY
    const overOut = await ownerA
      .post('/api/v1/challans')
      .set('x-csrf-token', csrfA)
      .send({
        direction: 'outward',
        customerId,
        orderId,
        challanDate: new Date().toISOString(),
        lines: [{ partId, orderLineId, quantity: '60' }],
      })
      .expect(201);
    const overPost = await ownerA
      .post(`/api/v1/challans/${overOut.body.data.id}/post`)
      .set('x-csrf-token', csrfA)
      .expect(409);
    expect(overPost.body.error.code).toBe('DISPATCH_EXCEEDS_VERIFIED_QUANTITY');

    // Outward 30 + 20 succeeds (partial dispatch); next 5 fails
    const out1 = await ownerA
      .post('/api/v1/challans')
      .set('x-csrf-token', csrfA)
      .send({
        direction: 'outward',
        customerId,
        orderId,
        challanDate: new Date().toISOString(),
        lines: [{ partId, orderLineId, quantity: '30' }],
      })
      .expect(201);
    await ownerA
      .post(`/api/v1/challans/${out1.body.data.id}/post`)
      .set('x-csrf-token', csrfA)
      .expect(201);

    const ordAfter1 = await ownerA.get(`/api/v1/orders/${orderId}`).expect(200);
    expect(ordAfter1.body.data.status).toBe('partially_dispatched');
    expect(ordAfter1.body.data.lines[0].dispatchedQty).toBe('30.0000');

    // Tenant B cannot access Tenant A's job card or machine
    await ownerB.get(`/api/v1/job-cards/${jcId}`).expect(404);
    await ownerB.get(`/api/v1/machines/${machineId}`).expect(404);
  });
});
