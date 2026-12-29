const ActivityLog = require('../models/ActivityLog');
const Loan = require('../models/Loan');
const { ROLES } = require('../config/roles');
const { agentFor } = require('./support/agents');
const { buildLoan, createLoan, createUser } = require('./support/factories');

const getStatus = async (loanId) => (await Loan.findById(loanId)).status;

describe('loan workflow', () => {
  it('moves from draft to disbursed, with each step done by the right role', async () => {
    const borrower = await agentFor(ROLES.CUSTOMER);
    const officer = await agentFor(ROLES.LOAN_OFFICER);
    const manager = await agentFor(ROLES.MANAGER);

    const created = await borrower.post('/api/loans').send(buildLoan({ amount: 50000 }));
    expect(created.status).toBe(201);
    const { _id: id, loanNumber } = created.body.data.loan;
    expect(created.body.data.loan).toMatchObject({ status: 'draft', amount: 50000, borrower: borrower.user.id });
    expect(loanNumber).toMatch(/^LN-\d{6}$/);

    const submitted = await borrower.patch(`/api/loans/${id}/submit`);
    expect(submitted.status).toBe(200);
    expect(submitted.body.data.loan.status).toBe('submitted');

    const processed = await officer.patch(`/api/loans/${id}/process`).send({ interestRate: 24 });
    expect(processed.status).toBe(200);
    expect(processed.body.data.loan).toMatchObject({
      status: 'under_review',
      loanOfficer: officer.user.id,
      interestRate: 24,
    });

    const approved = await manager.patch(`/api/loans/${id}/approve`).send({ comment: 'Income verified' });
    expect(approved.status).toBe(200);
    expect(approved.body.data.loan).toMatchObject({ status: 'approved', approvedBy: manager.user.id });

    const disbursed = await manager.patch(`/api/loans/${id}/disburse`);
    expect(disbursed.status).toBe(200);
    expect(disbursed.body.data.loan.disbursedAt).toBeTruthy();

    const loan = await Loan.findById(id);
    expect(loan.status).toBe('disbursed');
    expect(loan.statusHistory.map(({ status, changedBy }) => [status, changedBy.toString()])).toEqual([
      ['draft', borrower.user.id],
      ['submitted', borrower.user.id],
      ['under_review', officer.user.id],
      ['approved', manager.user.id],
      ['disbursed', manager.user.id],
    ]);

    const actions = await ActivityLog.find({ targetModel: 'Loan', targetId: id }).distinct('action');
    expect(actions.sort()).toEqual([
      'LOAN_APPROVED',
      'LOAN_CREATED',
      'LOAN_DISBURSED',
      'LOAN_REVIEWED',
      'LOAN_SUBMITTED',
    ]);
  });

  it('lets the loan officer reject a submitted loan', async () => {
    const officer = await agentFor(ROLES.LOAN_OFFICER);
    const loan = await createLoan({ status: 'submitted' });

    const response = await officer.patch(`/api/loans/${loan.id}/reject`).send({ reason: 'Insufficient income' });

    expect(response.status).toBe(200);
    expect(response.body.data.loan).toMatchObject({ status: 'rejected', rejectionReason: 'Insufficient income' });
  });

  it.each([
    ['process', 'submitted', [ROLES.CUSTOMER, ROLES.MANAGER]],
    ['approve', 'under_review', [ROLES.CUSTOMER, ROLES.LOAN_OFFICER]],
    ['reject', 'under_review', [ROLES.CUSTOMER]],
    ['disburse', 'approved', [ROLES.CUSTOMER, ROLES.LOAN_OFFICER]],
  ])('returns 403 when the wrong role tries to %s a loan', async (action, status, roles) => {
    const loan = await createLoan({ status });

    for (const role of roles) {
      const agent = await agentFor(role);
      const response = await agent.patch(`/api/loans/${loan.id}/${action}`);
      expect(response.status, role).toBe(403);
    }

    expect(await getStatus(loan.id)).toBe(status);
  });

  it.each([
    ['submit', 'submitted'],
    ['process', 'draft'],
    ['approve', 'submitted'],
    ['reject', 'approved'],
    ['disburse', 'under_review'],
  ])('returns 400 for %s when the loan is %s', async (action, status) => {
    const admin = await agentFor(ROLES.ADMIN);
    const loan = await createLoan({ status });

    const response = await admin.patch(`/api/loans/${loan.id}/${action}`);

    expect(response.status).toBe(400);
    expect(await getStatus(loan.id)).toBe(status);
  });

  it('rejects an application with missing or invalid fields', async () => {
    const borrower = await agentFor(ROLES.CUSTOMER);

    const response = await borrower.post('/api/loans').send(buildLoan({ amount: 50, loanType: 'yacht', purpose: '' }));

    expect(response.status).toBe(400);
    expect(response.body.errors.map(({ field }) => field)).toEqual(
      expect.arrayContaining(['amount', 'loanType', 'purpose'])
    );
    expect(await Loan.countDocuments()).toBe(0);
  });

  it('calculates the monthly payment on the declining balance, from an annual rate', async () => {
    // Reference value from the loan-math skill: 100,000 at 24% per year for 12 months.
    const loan = await createLoan({ amount: 100000, interestRate: 24, termMonths: 12 });

    expect(loan.monthlyPayment).toBe(9455.96);
  });
});

describe('loan visibility', () => {
  it('shows borrowers only their own loans, and shows staff every loan', async () => {
    const borrower = await agentFor(ROLES.CUSTOMER);
    const officer = await agentFor(ROLES.LOAN_OFFICER);
    const ownLoan = await createLoan({ borrower: borrower.user });
    const otherLoan = await createLoan();

    const borrowerList = await borrower.get('/api/loans');
    expect(borrowerList.body.data.loans.map(({ _id }) => _id)).toEqual([ownLoan.id]);
    await borrower.get(`/api/loans/${ownLoan.id}`).expect(200);
    await borrower.get(`/api/loans/${otherLoan.id}`).expect(403);

    const officerList = await officer.get('/api/loans');
    expect(officerList.body.data.pagination.total).toBe(2);
    await officer.get(`/api/loans/${otherLoan.id}`).expect(200);
  });
});

describe('SEC-04: access to loans owned by another borrower', () => {
  it.skip.each([
    ['update', (agent, id) => agent.patch(`/api/loans/${id}`).send({ amount: 999 })],
    ['submit', (agent, id) => agent.patch(`/api/loans/${id}/submit`)],
    ['add a note to', (agent, id) => agent.post(`/api/loans/${id}/notes`).send({ content: 'Not my loan' })],
    ['delete', (agent, id) => agent.delete(`/api/loans/${id}`)],
  ])('SEC-04: returns 404 when a borrower tries to %s it', async (_action, sendRequest) => {
    const intruder = await agentFor(ROLES.CUSTOMER);
    const loan = await createLoan();

    const response = await sendRequest(intruder, loan.id);

    expect(response.status).toBe(404);
    const unchanged = await Loan.findById(loan.id);
    expect(unchanged).toMatchObject({ amount: loan.amount, status: 'draft' });
    expect(unchanged.notes).toHaveLength(0);
  });

  it.skip('SEC-04: does not let a borrower set the interest rate on a draft loan', async () => {
    const borrower = await agentFor(ROLES.CUSTOMER);
    const loan = await createLoan({ borrower: borrower.user, interestRate: 24 });

    await borrower.patch(`/api/loans/${loan.id}`).send({ interestRate: 1 });

    expect((await Loan.findById(loan.id)).interestRate).toBe(24);
  });

  it.skip.each(['approved', 'disbursed'])('SEC-04: does not let staff change the terms of %s loans', async (status) => {
    const admin = await agentFor(ROLES.ADMIN);
    const loan = await createLoan({ status, amount: 25000 });

    const response = await admin.patch(`/api/loans/${loan.id}`).send({ amount: 999999 });

    expect(response.status).toBe(400);
    expect((await Loan.findById(loan.id)).amount).toBe(25000);
  });

  it.skip('SEC-04: does not let an admin delete a disbursed loan', async () => {
    const admin = await agentFor(ROLES.ADMIN);
    const loan = await createLoan({ status: 'disbursed' });

    const response = await admin.delete(`/api/loans/${loan.id}`);

    expect(response.status).toBe(400);
    expect(await Loan.exists({ _id: loan.id })).toBeTruthy();
  });
});

describe('SEC-05: fields that a borrower must not set on a new loan', () => {
  // SEC-05 may either ignore these fields or reject the request. Both are safe, so these
  // tests check what was saved, not the response status. They check only that the
  // borrower's value was not saved, because BUG-05 changes the default rate.
  it.skip.each([
    ['status', 'approved'],
    ['interestRate', 1],
    ['monthlyPayment', 1],
  ])('SEC-05: does not save %s', async (field, value) => {
    const borrower = await agentFor(ROLES.CUSTOMER);

    await borrower.post('/api/loans').send(buildLoan({ [field]: value }));

    const loans = await Loan.find();
    loans.forEach((loan) => expect(loan[field]).not.toBe(value));
    if (field === 'status') loans.forEach((loan) => expect(loan.status).toBe('draft'));
  });

  it.skip('SEC-05: does not save who approved the loan, its officer, or its number', async () => {
    const borrower = await agentFor(ROLES.CUSTOMER);
    const manager = await createUser(ROLES.MANAGER);

    await borrower
      .post('/api/loans')
      .send(buildLoan({ approvedBy: manager.id, loanOfficer: manager.id, loanNumber: 'LN-999999' }));

    const loans = await Loan.find();
    loans.forEach((loan) => {
      expect(loan.approvedBy).toBeNull();
      expect(loan.loanOfficer).toBeNull();
      expect(loan.loanNumber).not.toBe('LN-999999');
    });
  });
});

describe('BUG-04: loan numbers', () => {
  it.skip('BUG-04: creates a loan after an earlier one was deleted', async () => {
    const borrower = await agentFor(ROLES.CUSTOMER);
    const first = await borrower.post('/api/loans').send(buildLoan()).expect(201);
    const second = await borrower.post('/api/loans').send(buildLoan()).expect(201);
    await borrower.delete(`/api/loans/${first.body.data.loan._id}`).expect(200);

    const third = await borrower.post('/api/loans').send(buildLoan());

    expect(third.status).toBe(201);
    expect(third.body.data.loan.loanNumber).not.toBe(second.body.data.loan.loanNumber);
  });

  it.skip('BUG-04: gives loans created at the same time different numbers', async () => {
    const borrower = await agentFor(ROLES.CUSTOMER);

    const responses = await Promise.all(
      Array.from({ length: 20 }, () => borrower.post('/api/loans').send(buildLoan()))
    );

    expect(responses.map(({ status }) => status)).toEqual(Array(20).fill(201));
    expect(new Set(responses.map(({ body }) => body.data.loan.loanNumber)).size).toBe(20);
  });
});
