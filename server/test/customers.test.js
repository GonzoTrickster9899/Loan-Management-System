const Customer = require('../models/Customer');
const { ROLES } = require('../config/roles');
const { agentFor } = require('./support/agents');
const { buildCustomer, buildKycDocument, createCustomer } = require('./support/factories');

describe('customer profiles', () => {
  it('links a profile that a borrower creates to their account', async () => {
    const borrower = await agentFor(ROLES.CUSTOMER);

    const response = await borrower.post('/api/customers').send(buildCustomer());

    expect(response.status).toBe(201);
    expect(response.body.data.customer).toMatchObject({
      user: borrower.user.id,
      createdBy: borrower.user.id,
      kyc: { status: 'not_started' },
      riskProfile: { level: 'unassessed' },
    });
    expect(response.body.data.customer.customerId).toMatch(/^CUS-\d{6}$/);

    const ownProfile = await borrower.get('/api/customers/my-profile');
    expect(ownProfile.body.data.customer._id).toBe(response.body.data.customer._id);
  });

  it('lets staff create a profile for a borrower who has no account', async () => {
    const officer = await agentFor(ROLES.LOAN_OFFICER);

    const response = await officer.post('/api/customers').send(buildCustomer({ firstName: 'Ana' }));

    expect(response.status).toBe(201);
    expect(response.body.data.customer).toMatchObject({
      firstName: 'Ana',
      user: null,
      createdBy: officer.user.id,
    });
  });

  it('rejects a profile with missing required fields', async () => {
    const officer = await agentFor(ROLES.LOAN_OFFICER);

    const response = await officer.post('/api/customers').send(buildCustomer({ phone: undefined, gender: undefined }));

    expect(response.status).toBe(400);
    expect(response.body.message).toMatch(/contact number is required/i);
    expect(response.body.message).toMatch(/gender is required/i);
    expect(await Customer.countDocuments()).toBe(0);
  });

  it('lets only staff list customers', async () => {
    await createCustomer();

    for (const role of [ROLES.ADMIN, ROLES.LOAN_OFFICER, ROLES.MANAGER]) {
      const staff = await agentFor(role);
      const response = await staff.get('/api/customers');
      expect(response.status, role).toBe(200);
      expect(response.body.data.pagination.total, role).toBe(1);
    }

    const borrower = await agentFor(ROLES.CUSTOMER);
    await borrower.get('/api/customers').expect(403);
  });

  it('does not let a borrower open or edit another profile', async () => {
    const intruder = await agentFor(ROLES.CUSTOMER);
    const customer = await createCustomer();

    await intruder.get(`/api/customers/${customer.id}`).expect(403);
    await intruder.patch(`/api/customers/${customer.id}`).send({ firstName: 'Changed' }).expect(403);

    expect((await Customer.findById(customer.id)).firstName).toBe(customer.firstName);
  });

  it.skip('BUG-02: lets a borrower open their own profile', async () => {
    const borrower = await agentFor(ROLES.CUSTOMER);
    const customer = await createCustomer({ user: borrower.user });

    const response = await borrower.get(`/api/customers/${customer.id}`);

    expect(response.status).toBe(200);
    expect(response.body.data.customer._id).toBe(customer.id);
  });

  it.skip.each([
    ['kyc.status', { kyc: { status: 'verified' } }, (customer) => customer.kyc.status, 'not_started'],
    [
      'riskProfile',
      { riskProfile: { level: 'low', score: 5 } },
      (customer) => customer.riskProfile.level,
      'unassessed',
    ],
    ['customerId', { customerId: 'CUS-999999' }, (customer) => customer.customerId === 'CUS-999999', false],
    [
      'verified documents',
      { documents: [{ ...buildKycDocument(), fileName: 'id.pdf', status: 'verified' }] },
      (customer) => customer.documents.some(({ status }) => status === 'verified'),
      false,
    ],
  ])('SEC-05: does not save %s from a borrower', async (_field, fields, read, safeValue) => {
    const borrower = await agentFor(ROLES.CUSTOMER);

    // SEC-05 may either ignore these fields or reject the request. Both are safe, so this
    // checks what was saved, not the response status.
    await borrower.post('/api/customers').send(buildCustomer(fields));

    const customers = await Customer.find();
    customers.forEach((customer) => expect(read(customer)).toBe(safeValue));
  });

  it.skip('SEC-05: allows only one profile per borrower', async () => {
    const borrower = await agentFor(ROLES.CUSTOMER);
    await borrower.post('/api/customers').send(buildCustomer()).expect(201);

    const second = await borrower.post('/api/customers').send(buildCustomer());

    expect(second.status).toBe(400);
    expect(await Customer.countDocuments({ user: borrower.user._id })).toBe(1);
  });

  it.skip('BUG-04: creates a customer after an earlier one was deleted', async () => {
    const admin = await agentFor(ROLES.ADMIN);
    const first = await admin.post('/api/customers').send(buildCustomer()).expect(201);
    const second = await admin.post('/api/customers').send(buildCustomer()).expect(201);
    await admin.delete(`/api/customers/${first.body.data.customer._id}`).expect(200);

    const third = await admin.post('/api/customers').send(buildCustomer());

    expect(third.status).toBe(201);
    expect(third.body.data.customer.customerId).not.toBe(second.body.data.customer.customerId);
  });
});

describe('KYC', () => {
  it('requires a government ID before a borrower can submit', async () => {
    const borrower = await agentFor(ROLES.CUSTOMER);
    const customer = await createCustomer({ user: borrower.user });

    const withoutDocuments = await borrower.patch(`/api/customers/${customer.id}/kyc/submit`);
    expect(withoutDocuments.status).toBe(400);
    expect(withoutDocuments.body.message).toMatch(/government-issued id/i);

    const uploaded = await borrower.post(`/api/customers/${customer.id}/documents`).send(buildKycDocument());
    expect(uploaded.status).toBe(201);
    expect(uploaded.body.data.document).toMatchObject({ category: 'government_id', status: 'pending' });
    expect(uploaded.body.data.document).not.toHaveProperty('fileData');
    expect((await Customer.findById(customer.id)).kyc.status).toBe('in_progress');

    const submitted = await borrower.patch(`/api/customers/${customer.id}/kyc/submit`);
    expect(submitted.status).toBe(200);
    expect(submitted.body.data.customer.kyc).toMatchObject({
      status: 'pending_review',
      submittedAt: expect.any(String),
    });
  });

  it('lets staff verify the document and the profile', async () => {
    const officer = await agentFor(ROLES.LOAN_OFFICER);
    const customer = await createCustomer({
      kyc: { status: 'pending_review' },
      documents: [buildKycDocument({ fileName: 'national-id.pdf' })],
    });
    const [document] = customer.documents;

    await officer
      .patch(`/api/customers/${customer.id}/documents/${document.id}/review`)
      .send({ action: 'verify' })
      .expect(200);
    await officer.patch(`/api/customers/${customer.id}/kyc/review`).send({ action: 'verify' }).expect(200);

    const { kyc, documents } = await Customer.findById(customer.id);
    expect(kyc).toMatchObject({ status: 'verified', verifiedBy: officer.user._id });
    expect(documents[0]).toMatchObject({ status: 'verified', verifiedBy: officer.user._id });
  });

  it.each([ROLES.MANAGER, ROLES.CUSTOMER])('does not let a %s review KYC', async (role) => {
    const agent = await agentFor(role);
    const customer = await createCustomer({ kyc: { status: 'pending_review' } });

    await agent.patch(`/api/customers/${customer.id}/kyc/review`).send({ action: 'verify' }).expect(403);

    expect((await Customer.findById(customer.id)).kyc.status).toBe('pending_review');
  });

  it.each([
    ['a disallowed file type', { mimeType: 'text/html' }, /only pdf, jpg, and png/i],
    ['a file over 5 MB', { fileSize: 5 * 1024 * 1024 + 1 }, /must not exceed 5MB/i],
  ])('rejects %s', async (_case, overrides, message) => {
    const borrower = await agentFor(ROLES.CUSTOMER);
    const customer = await createCustomer({ user: borrower.user });

    const response = await borrower.post(`/api/customers/${customer.id}/documents`).send(buildKycDocument(overrides));

    expect(response.status).toBe(400);
    expect(response.body.message).toMatch(message);
  });
});

describe('SEC-02: KYC documents of another borrower', () => {
  const createCustomerWithDocument = () =>
    createCustomer({ documents: [buildKycDocument({ fileName: 'national-id.pdf' })] });

  it.skip('SEC-02: returns 404 when a borrower opens the document', async () => {
    const intruder = await agentFor(ROLES.CUSTOMER);
    const customer = await createCustomerWithDocument();

    const response = await intruder.get(`/api/customers/${customer.id}/documents/${customer.documents[0].id}`);

    expect(response.status).toBe(404);
    expect(JSON.stringify(response.body)).not.toContain(buildKycDocument().fileData);
  });

  it.skip('SEC-02: returns 404 when a borrower uploads a document to the profile', async () => {
    const intruder = await agentFor(ROLES.CUSTOMER);
    const customer = await createCustomerWithDocument();

    await intruder.post(`/api/customers/${customer.id}/documents`).send(buildKycDocument()).expect(404);

    expect((await Customer.findById(customer.id)).documents).toHaveLength(1);
  });

  it.skip('SEC-02: returns 404 when a borrower deletes the document', async () => {
    const intruder = await agentFor(ROLES.CUSTOMER);
    const customer = await createCustomerWithDocument();

    await intruder.delete(`/api/customers/${customer.id}/documents/${customer.documents[0].id}`).expect(404);

    expect((await Customer.findById(customer.id)).documents).toHaveLength(1);
  });

  it('lets staff open the document', async () => {
    const officer = await agentFor(ROLES.LOAN_OFFICER);
    const customer = await createCustomerWithDocument();

    const response = await officer.get(`/api/customers/${customer.id}/documents/${customer.documents[0].id}`);

    expect(response.status).toBe(200);
    expect(response.body.data.document.fileData).toBe(buildKycDocument().fileData);
  });
});
