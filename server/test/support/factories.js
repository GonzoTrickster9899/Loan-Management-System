const Customer = require('../../models/Customer');
const Loan = require('../../models/Loan');
const User = require('../../models/User');
const { ROLES } = require('../../config/roles');

const TEST_PASSWORD = 'Str0ng!Passw0rd';

let sequence = 0;

const nextNumber = () => {
  sequence += 1;
  return sequence;
};

// The build functions return a valid request body, for tests that go through the API.

const buildRegistration = (overrides = {}) => ({
  firstName: 'Maria',
  lastName: 'Santos',
  email: `registrant${nextNumber()}@example.com`,
  password: TEST_PASSWORD,
  confirmPassword: TEST_PASSWORD,
  ...overrides,
});

const buildCustomer = (overrides = {}) => ({
  firstName: 'Juan',
  lastName: 'Dela Cruz',
  email: `borrower${nextNumber()}@example.com`,
  phone: '09171234567',
  dateOfBirth: '1990-05-15',
  gender: 'male',
  ...overrides,
});

const buildLoan = (overrides = {}) => ({
  loanType: 'personal',
  amount: 25000,
  termMonths: 12,
  purpose: 'Home repair',
  ...overrides,
});

const buildKycDocument = (overrides = {}) => {
  const content = Buffer.from('%PDF-1.4 test document');

  return {
    category: 'government_id',
    documentType: 'National ID',
    originalName: 'national-id.pdf',
    mimeType: 'application/pdf',
    fileSize: content.length,
    fileData: content.toString('base64'),
    ...overrides,
  };
};

// The create functions save a record directly, for tests that only need it to exist.

// The user is active and verified, and can log in with TEST_PASSWORD.
const createUser = (role = ROLES.CUSTOMER, overrides = {}) => {
  const number = nextNumber();

  return User.create({
    firstName: 'Test',
    lastName: `User ${number}`,
    email: `user${number}@example.com`,
    password: TEST_PASSWORD,
    role,
    isEmailVerified: true,
    ...overrides,
  });
};

// Creates the profile of `user`, or of a new borrower when none is given.
const createCustomer = async ({ user, ...overrides } = {}) => {
  const owner = user ?? (await createUser(ROLES.CUSTOMER));
  return Customer.create(buildCustomer({ user: owner._id, createdBy: owner._id, email: owner.email, ...overrides }));
};

// Creates a draft loan for `borrower`, or for a new borrower when none is given.
const createLoan = async ({ borrower, ...overrides } = {}) => {
  const owner = borrower ?? (await createUser(ROLES.CUSTOMER));
  return Loan.create(buildLoan({ borrower: owner._id, ...overrides }));
};

module.exports = {
  TEST_PASSWORD,
  buildRegistration,
  buildCustomer,
  buildLoan,
  buildKycDocument,
  createUser,
  createCustomer,
  createLoan,
};
