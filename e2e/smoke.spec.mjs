import { expect, test } from '@playwright/test';

// The demo accounts created by server/seeds/seedAdmin.js.
const DEMO_ACCOUNTS = [
  { role: 'Admin', email: 'admin@loanmanagement.com', password: 'Admin@1234', firstName: 'System', label: 'Admin' },
  {
    role: 'Loan officer',
    email: 'officer@loanmanagement.com',
    password: 'Officer@1234',
    firstName: 'John',
    label: 'Loan Officer',
  },
  {
    role: 'Manager',
    email: 'manager@loanmanagement.com',
    password: 'Manager@1234',
    firstName: 'Jane',
    label: 'Manager / Approver',
  },
  {
    role: 'Customer',
    email: 'customer@loanmanagement.com',
    password: 'Customer@1234',
    firstName: 'Bob',
    label: 'Customer / Borrower',
  },
];

for (const account of DEMO_ACCOUNTS) {
  test(`${account.role} logs in and sees the dashboard`, async ({ page }) => {
    await page.goto('/login');

    await page.getByPlaceholder('name@company.com').fill(account.email);
    await page.getByPlaceholder('••••••••').fill(account.password);
    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: `Welcome back, ${account.firstName}` })).toBeVisible();
    await expect(page.getByText(`${account.label} Dashboard`)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Recent Loans' })).toBeVisible();
  });
}
