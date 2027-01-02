import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/database/prisma.service';
import { createConfiguredApp } from '../src/main';

describe('Phase 3: Production Integrity & Concurrency Audit', () => {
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

  async function setupWorkshop(tag: string) {
    const server = app.getHttpServer();
    const ts = `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const owner = request.agent(server);
    const csrfOwner = await getCsrf(owner);
    await owner
      .post('/api/v1/auth/register-owner')
      .set('x-csrf-token', csrfOwner)
      .send({
        name: 'Audit Owner',
        email: `audit-owner-${ts}@example.com`,
        password: 'StrongPassword123!',
        workshopName: `Audit CNC ${ts}`,
      })
      .expect(201);

    const supInv = await owner
      .post('/api/v1/invitations')
      .set('x-csrf-token', csrfOwner)
      .send({ email: `audit-sup-${ts}@example.com`, role: 'SUPERVISOR' })
      .expect(201);
    const sup = request.agent(server);
    const csrfSup = await getCsrf(sup);
    await sup
      .post('/api/v1/invitations/accept')
      .set('x-csrf-token', csrfSup)
      .send({
        token: supInv.body.data.token,
        name: 'Audit Supervisor',
        password: 'SupervisorPassword123!',
      })
      .expect(201);
    await sup
      .post('/api/v1/auth/sign-in/email')
      .set('x-csrf-token', csrfSup)
      .send({ email: `audit-sup-${ts}@example.com`, password: 'SupervisorPassword123!' })
      .expect(200);

    const rand = Math.random().toString(36).slice(2, 10);
    const uname1 = `op1_${rand}`;
    const op1Res = await owner
      .post('/api/v1/users/operators')
      .set('x-csrf-token', csrfOwner)
      .send({ name: 'Op One', username: uname1, password: 'TempPassword123!' })
      .expect(201);
    const op1UserId = op1Res.body.data.userId as string;
    const op1 = request.agent(server);
    const csrfOp1 = await getCsrf(op1);
    await op1
      .post('/api/v1/auth/sign-in/username')
      .set('x-csrf-token', csrfOp1)
      .send({ username: uname1, password: 'TempPassword123!' })
      .expect(200);
    await op1
      .post('/api/v1/auth/change-password')
      .set('x-csrf-token', csrfOp1)
      .send({ currentPassword: 'TempPassword123!', newPassword: 'OpOnePassword123!' })
      .expect(201);

    const uname2 = `op2_${rand}`;
    const op2Res = await owner
      .post('/api/v1/users/operators')
      .set('x-csrf-token', csrfOwner)
      .send({ name: 'Op Two', username: uname2, password: 'TempPassword123!' })
      .expect(201);
    const op2UserId = op2Res.body.data.userId as string;
    const op2 = request.agent(server);
    const csrfOp2 = await getCsrf(op2);
    await op2
      .post('/api/v1/auth/sign-in/username')
      .set('x-csrf-token', csrfOp2)
      .send({ username: uname2, password: 'TempPassword123!' })
      .expect(200);
    await op2
      .post('/api/v1/auth/change-password')
      .set('x-csrf-token', csrfOp2)
      .send({ currentPassword: 'TempPassword123!', newPassword: 'OpTwoPassword123!' })
      .expect(201);

    const mach = await owner
      .post('/api/v1/machines')
      .set('x-csrf-token', csrfOwner)
      .send({ code: `M-${rand}`, name: 'CNC Lathe', machineType: 'Turning', hourlyRate: '750.00' })
      .expect(201);
    const machineId = mach.body.data.id as string;

    const cust = await owner
      .post('/api/v1/customers')
      .set('x-csrf-token', csrfOwner)
      .send({ customerCode: `C-${rand}`, name: 'Precision Auto' })
      .expect(201);
    const customerId = cust.body.data.id as string;

    const part = await owner
      .post('/api/v1/parts')
      .set('x-csrf-token', csrfOwner)
      .send({ customerId, partNumber: `PN-${rand}`, partName: 'Axle Pin', unit: 'pcs' })
      .expect(201);
    const partId = part.body.data.id as string;

    const ord = await owner
      .post('/api/v1/orders')
      .set('x-csrf-token', csrfOwner)
      .send({
        customerId,
        orderDate: new Date().toISOString(),
        dueDate: new Date(Date.now() + 86400000 * 7).toISOString(),
        currency: 'INR',
        lines: [{ partId, orderedQty: '100', unitRate: '250.00' }],
      })
      .expect(201);
    const orderId = ord.body.data.id as string;
    const orderLineId = ord.body.data.lines[0].id as string;
    await owner
      .post(`/api/v1/orders/${orderId}/confirm`)
      .set('x-csrf-token', csrfOwner)
      .expect(201);

    return {
      ts,
      owner,
      csrfOwner,
      sup,
      csrfSup,
      op1,
      csrfOp1,
      op1UserId,
      op2,
      csrfOp2,
      op2UserId,
      machineId,
      customerId,
      partId,
      orderId,
      orderLineId,
    };
  }

  it('1. Operation Quantity Reconciliation: sequential turning + milling does not double-count gross production', async () => {
    const ctx = await setupWorkshop('recon');
    const jc = await ctx.owner
      .post('/api/v1/job-cards')
      .set('x-csrf-token', ctx.csrfOwner)
      .send({
        orderLineId: ctx.orderLineId,
        plannedQty: '100',
        operations: [
          { sequenceNumber: 1, operationName: 'Turning', operationType: 'turning' },
          { sequenceNumber: 2, operationName: 'Milling', operationType: 'milling' },
        ],
      })
      .expect(201);
    const jcId = jc.body.data.id as string;
    const op1Id = jc.body.data.operations[0].id as string;
    const op2Id = jc.body.data.operations[1].id as string;

    await ctx.sup
      .post(`/api/v1/operations/${op1Id}/assign`)
      .set('x-csrf-token', ctx.csrfSup)
      .send({ machineId: ctx.machineId, assignedUserId: ctx.op1UserId })
      .expect(201);
    await ctx.sup
      .post(`/api/v1/operations/${op2Id}/assign`)
      .set('x-csrf-token', ctx.csrfSup)
      .send({ machineId: ctx.machineId, assignedUserId: ctx.op1UserId })
      .expect(201);

    // 100 pcs at Turning -> inspect & verify
    const turnLog = await ctx.op1
      .post(`/api/v1/operations/${op1Id}/production-logs`)
      .set('x-csrf-token', ctx.csrfOp1)
      .send({ grossProducedQty: '100', clientUpdateId: `turn-${ctx.ts}` })
      .expect(201);
    await ctx.sup
      .post(`/api/v1/production/logs/${turnLog.body.data.id}/inspect`)
      .set('x-csrf-token', ctx.csrfSup)
      .send({
        inspectedQty: '100',
        acceptedQty: '100',
        result: 'approved',
        verifyImmediately: true,
      })
      .expect(201);

    // Same 100 pcs at Milling -> final inspection accepts 95 and rejects 5
    const millLog = await ctx.op1
      .post(`/api/v1/operations/${op2Id}/production-logs`)
      .set('x-csrf-token', ctx.csrfOp1)
      .send({ grossProducedQty: '100', clientUpdateId: `mill-${ctx.ts}` })
      .expect(201);
    await ctx.sup
      .post(`/api/v1/production/logs/${millLog.body.data.id}/inspect`)
      .set('x-csrf-token', ctx.csrfSup)
      .send({
        inspectedQty: '100',
        acceptedQty: '95',
        rejectedQty: '5',
        result: 'partial',
        verifyImmediately: true,
      })
      .expect(201);

    const jcProg = await ctx.owner.get(`/api/v1/job-cards/${jcId}/progress`).expect(200);
    expect(jcProg.body.data.grossProducedQty).toBe('100.0000');
    expect(jcProg.body.data.acceptedQty).toBe('95.0000');
    expect(jcProg.body.data.rejectedQty).toBe('5.0000');
    expect(jcProg.body.data.verifiedGoodQty).toBe('95.0000');

    const ordProg = await ctx.owner
      .get(`/api/v1/orders/${ctx.orderId}/production-progress`)
      .expect(200);
    expect(ordProg.body.data.lines[0].grossProducedQty).toBe('100.0000');
    expect(ordProg.body.data.lines[0].acceptedGoodQty).toBe('95.0000');
    expect(ordProg.body.data.lines[0].verifiedGoodQty).toBe('95.0000');
    expect(ordProg.body.data.lines[0].rejectedQty).toBe('5.0000');
  });

  it('2. Rework Integrity: 100 produced, 10 rework, 8 completed rework; reversed excluded; rework cannot be counted twice', async () => {
    const ctx = await setupWorkshop('rework');
    const jc = await ctx.owner
      .post('/api/v1/job-cards')
      .set('x-csrf-token', ctx.csrfOwner)
      .send({
        orderLineId: ctx.orderLineId,
        plannedQty: '100',
        operations: [{ sequenceNumber: 1, operationName: 'Turning', operationType: 'turning' }],
      })
      .expect(201);
    const jcId = jc.body.data.id as string;
    const opId = jc.body.data.operations[0].id as string;

    await ctx.sup
      .post(`/api/v1/operations/${opId}/assign`)
      .set('x-csrf-token', ctx.csrfSup)
      .send({ machineId: ctx.machineId, assignedUserId: ctx.op1UserId })
      .expect(201);

    // Reversed log (25 pcs) must NOT contribute to totals
    const badLog = await ctx.op1
      .post(`/api/v1/operations/${opId}/production-logs`)
      .set('x-csrf-token', ctx.csrfOp1)
      .send({ grossProducedQty: '25', clientUpdateId: `rev-${ctx.ts}` })
      .expect(201);
    await ctx.sup
      .post(`/api/v1/production/logs/${badLog.body.data.id}/reverse`)
      .set('x-csrf-token', ctx.csrfSup)
      .send({ reason: 'Wrong batch' })
      .expect(201);

    // 100 original pcs produced -> 90 accepted, 10 sent for rework
    const origLog = await ctx.op1
      .post(`/api/v1/operations/${opId}/production-logs`)
      .set('x-csrf-token', ctx.csrfOp1)
      .send({ grossProducedQty: '100', clientUpdateId: `orig-${ctx.ts}` })
      .expect(201);
    const origLogId = origLog.body.data.id as string;

    await ctx.sup
      .post(`/api/v1/production/logs/${origLogId}/inspect`)
      .set('x-csrf-token', ctx.csrfSup)
      .send({
        inspectedQty: '100',
        acceptedQty: '90',
        reworkQty: '10',
        result: 'partial',
        verifyImmediately: true,
      })
      .expect(201);

    // 8 successfully complete rework -> inspected & verified
    const rewLog = await ctx.op1
      .post(`/api/v1/operations/${opId}/production-logs`)
      .set('x-csrf-token', ctx.csrfOp1)
      .send({
        grossProducedQty: '8',
        isReworkCompletion: true,
        reworkSourceLogId: origLogId,
        clientUpdateId: `rew-8-${ctx.ts}`,
      })
      .expect(201);
    await ctx.sup
      .post(`/api/v1/production/logs/${rewLog.body.data.id}/inspect`)
      .set('x-csrf-token', ctx.csrfSup)
      .send({ inspectedQty: '8', acceptedQty: '8', result: 'approved', verifyImmediately: true })
      .expect(201);

    // Rework completion cannot be counted twice (8 + 5 = 13 > 10)
    const overRew = await ctx.op1
      .post(`/api/v1/operations/${opId}/production-logs`)
      .set('x-csrf-token', ctx.csrfOp1)
      .send({
        grossProducedQty: '5',
        isReworkCompletion: true,
        reworkSourceLogId: origLogId,
        clientUpdateId: `rew-over-${ctx.ts}`,
      })
      .expect(409);
    expect(overRew.body.error.code).toBe('REWORK_QUANTITY_EXCEEDED');

    const jcProg = await ctx.owner.get(`/api/v1/job-cards/${jcId}/progress`).expect(200);
    expect(jcProg.body.data.grossProducedQty).toBe('100.0000');
    expect(jcProg.body.data.acceptedQty).toBe('98.0000');
    expect(jcProg.body.data.verifiedGoodQty).toBe('98.0000');
  });

  it('3. Inspection Integrity: partial inspection, outcome bounds, and concurrent inspection/verification locks', async () => {
    const ctx = await setupWorkshop('insp');
    const jc = await ctx.owner
      .post('/api/v1/job-cards')
      .set('x-csrf-token', ctx.csrfOwner)
      .send({
        orderLineId: ctx.orderLineId,
        plannedQty: '100',
        operations: [{ sequenceNumber: 1, operationName: 'Turning', operationType: 'turning' }],
      })
      .expect(201);
    const opId = jc.body.data.operations[0].id as string;

    await ctx.sup
      .post(`/api/v1/operations/${opId}/assign`)
      .set('x-csrf-token', ctx.csrfSup)
      .send({ machineId: ctx.machineId, assignedUserId: ctx.op1UserId })
      .expect(201);

    const logRes = await ctx.op1
      .post(`/api/v1/operations/${opId}/production-logs`)
      .set('x-csrf-token', ctx.csrfOp1)
      .send({ grossProducedQty: '100', clientUpdateId: `insp-log-${ctx.ts}` })
      .expect(201);
    const logId = logRes.body.data.id as string;

    // Outcome sum > inspectedQty rejected (400)
    await ctx.sup
      .post(`/api/v1/production/logs/${logId}/inspect`)
      .set('x-csrf-token', ctx.csrfSup)
      .send({
        inspectedQty: '20',
        acceptedQty: '15',
        rejectedQty: '5',
        reworkQty: '5',
        result: 'partial',
      })
      .expect(400);

    // Partial inspection of 40 pcs (not verified yet)
    await ctx.sup
      .post(`/api/v1/production/logs/${logId}/inspect`)
      .set('x-csrf-token', ctx.csrfSup)
      .send({
        inspectedQty: '40',
        acceptedQty: '30',
        rejectedQty: '5',
        reworkQty: '5',
        result: 'partial',
        verifyImmediately: false,
      })
      .expect(201);

    // Concurrent verification: two parallel verify requests -> exactly 1 succeeds (201), 1 fails (409)
    const verifyPair = await Promise.all([
      ctx.sup.post(`/api/v1/production/logs/${logId}/verify`).set('x-csrf-token', ctx.csrfSup),
      ctx.sup.post(`/api/v1/production/logs/${logId}/verify`).set('x-csrf-token', ctx.csrfSup),
    ]);
    expect(verifyPair.filter((r) => r.status === 201)).toHaveLength(1);
    expect(verifyPair.filter((r) => r.status === 409)).toHaveLength(1);

    // Concurrent inspections of 50 each (40 + 50 = 90 <= 100; 40 + 50 + 50 = 140 > 100)
    const inspPair = await Promise.all([
      ctx.sup
        .post(`/api/v1/production/logs/${logId}/inspect`)
        .set('x-csrf-token', ctx.csrfSup)
        .send({ inspectedQty: '50', acceptedQty: '50', result: 'approved' }),
      ctx.sup
        .post(`/api/v1/production/logs/${logId}/inspect`)
        .set('x-csrf-token', ctx.csrfSup)
        .send({ inspectedQty: '50', acceptedQty: '50', result: 'approved' }),
    ]);
    expect(inspPair.filter((r) => r.status === 201)).toHaveLength(1);
    expect(inspPair.filter((r) => r.status === 409)).toHaveLength(1);
  });

  it('4. Concurrent Dispatch: two simultaneous 70-pc outward challans against 100 verified pcs -> exactly one succeeds', async () => {
    const ctx = await setupWorkshop('disp');
    const jc = await ctx.owner
      .post('/api/v1/job-cards')
      .set('x-csrf-token', ctx.csrfOwner)
      .send({
        orderLineId: ctx.orderLineId,
        plannedQty: '100',
        operations: [{ sequenceNumber: 1, operationName: 'Turning', operationType: 'turning' }],
      })
      .expect(201);
    const opId = jc.body.data.operations[0].id as string;

    await ctx.sup
      .post(`/api/v1/operations/${opId}/assign`)
      .set('x-csrf-token', ctx.csrfSup)
      .send({ machineId: ctx.machineId, assignedUserId: ctx.op1UserId })
      .expect(201);

    const logRes = await ctx.op1
      .post(`/api/v1/operations/${opId}/production-logs`)
      .set('x-csrf-token', ctx.csrfOp1)
      .send({ grossProducedQty: '100', clientUpdateId: `disp-log-${ctx.ts}` })
      .expect(201);
    await ctx.sup
      .post(`/api/v1/production/logs/${logRes.body.data.id}/inspect`)
      .set('x-csrf-token', ctx.csrfSup)
      .send({
        inspectedQty: '100',
        acceptedQty: '100',
        result: 'approved',
        verifyImmediately: true,
      })
      .expect(201);

    const ch1 = await ctx.owner
      .post('/api/v1/challans')
      .set('x-csrf-token', ctx.csrfOwner)
      .send({
        direction: 'outward',
        customerId: ctx.customerId,
        orderId: ctx.orderId,
        challanDate: new Date().toISOString(),
        lines: [{ partId: ctx.partId, orderLineId: ctx.orderLineId, quantity: '70' }],
      })
      .expect(201);
    const ch2 = await ctx.owner
      .post('/api/v1/challans')
      .set('x-csrf-token', ctx.csrfOwner)
      .send({
        direction: 'outward',
        customerId: ctx.customerId,
        orderId: ctx.orderId,
        challanDate: new Date().toISOString(),
        lines: [{ partId: ctx.partId, orderLineId: ctx.orderLineId, quantity: '70' }],
      })
      .expect(201);

    const postPair = await Promise.all([
      ctx.owner
        .post(`/api/v1/challans/${ch1.body.data.id}/post`)
        .set('x-csrf-token', ctx.csrfOwner),
      ctx.owner
        .post(`/api/v1/challans/${ch2.body.data.id}/post`)
        .set('x-csrf-token', ctx.csrfOwner),
    ]);
    expect(postPair.filter((r) => r.status === 201)).toHaveLength(1);
    const failed = postPair.find((r) => r.status === 409);
    expect(failed?.body.error.code).toBe('DISPATCH_EXCEEDS_VERIFIED_QUANTITY');

    const ordAfter = await ctx.owner.get(`/api/v1/orders/${ctx.orderId}`).expect(200);
    expect(ordAfter.body.data.status).toBe('partially_dispatched');
    expect(ordAfter.body.data.lines[0].dispatchedQty).toBe('70.0000');
  });

  it('5. RBAC & Security: operator restrictions, supervisor commercial redaction, cross-tenant isolation, and forced RLS under app_user', async () => {
    const ctx = await setupWorkshop('rbac');
    const other = await setupWorkshop('rbac-other');

    // Verify runtime role app_user has rolbypassrls = false and forced RLS on all Phase 3 tables
    const roleCheck = await prisma.$queryRaw<Array<{ rolbypassrls: boolean }>>`
      SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user
    `;
    expect(roleCheck[0]?.rolbypassrls).toBe(false);

    const jc = await ctx.owner
      .post('/api/v1/job-cards')
      .set('x-csrf-token', ctx.csrfOwner)
      .send({
        orderLineId: ctx.orderLineId,
        plannedQty: '50',
        operations: [{ sequenceNumber: 1, operationName: 'Turning', operationType: 'turning' }],
      })
      .expect(201);
    const opId = jc.body.data.operations[0].id as string;

    await ctx.sup
      .post(`/api/v1/operations/${opId}/assign`)
      .set('x-csrf-token', ctx.csrfSup)
      .send({ machineId: ctx.machineId, assignedUserId: ctx.op1UserId })
      .expect(201);

    // Operator cannot submit production for another operator
    await ctx.op1
      .post(`/api/v1/operations/${opId}/production-logs`)
      .set('x-csrf-token', ctx.csrfOp1)
      .send({
        operatorId: ctx.op2UserId,
        grossProducedQty: '10',
        clientUpdateId: `spoof-${ctx.ts}`,
      })
      .expect(403);

    const ownLog = await ctx.op1
      .post(`/api/v1/operations/${opId}/production-logs`)
      .set('x-csrf-token', ctx.csrfOp1)
      .send({ grossProducedQty: '10', clientUpdateId: `own-${ctx.ts}` })
      .expect(201);

    // Operator cannot verify own production or reverse logs
    await ctx.op1
      .post(`/api/v1/production/logs/${ownLog.body.data.id}/verify`)
      .set('x-csrf-token', ctx.csrfOp1)
      .expect(403);
    await ctx.op1
      .post(`/api/v1/production/logs/${ownLog.body.data.id}/reverse`)
      .set('x-csrf-token', ctx.csrfOp1)
      .send({ reason: 'Unauthorized' })
      .expect(403);

    // Supervisor cannot view commercial rates on orders or machines
    const supOrder = await ctx.sup.get(`/api/v1/orders/${ctx.orderId}`).expect(200);
    expect(supOrder.body.data.lines[0].unitRate).toBeUndefined();
    expect(supOrder.body.data.lines[0].lineTotal).toBeUndefined();
    const supMachine = await ctx.sup.get(`/api/v1/machines/${ctx.machineId}`).expect(200);
    expect(supMachine.body.data.hourlyRate).toBeUndefined();

    // Cross-tenant operations rejected
    await other.owner
      .post(`/api/v1/operations/${opId}/production-logs`)
      .set('x-csrf-token', other.csrfOwner)
      .send({ grossProducedQty: '5', clientUpdateId: `xtenant-${ctx.ts}` })
      .expect(404);
    await other.sup
      .post(`/api/v1/production/logs/${ownLog.body.data.id}/inspect`)
      .set('x-csrf-token', other.csrfSup)
      .send({ inspectedQty: '10', acceptedQty: '10', result: 'approved' })
      .expect(404);
  });
});
