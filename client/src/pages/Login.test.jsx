import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Route } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { server } from '../test/server';
import { renderAt, TEST_USER } from '../test/render';
import Login from './Login';

const renderLogin = () => renderAt('/login', <Route path="/login" element={<Login />} />);

const fillIn = async (user, email, password) => {
  await user.type(screen.getByPlaceholderText('name@company.com'), email);
  await user.type(screen.getByPlaceholderText('••••••••'), password);
  await user.click(screen.getByRole('button', { name: 'Sign In' }));
};

describe('Login', () => {
  it('renders the sign-in form', () => {
    renderLogin();

    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('name@company.com')).toHaveAttribute('type', 'email');
    expect(screen.getByPlaceholderText('••••••••')).toHaveAttribute('type', 'password');
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute('href', '/forgot-password');
  });

  it('submits the email and password, stores the session, and opens the dashboard', async () => {
    let requestBody;
    server.use(
      http.post('/api/auth/login', async ({ request }) => {
        requestBody = await request.json();
        return HttpResponse.json({ status: 'success', data: { user: TEST_USER, accessToken: 'new-access-token' } });
      })
    );
    const user = userEvent.setup();
    renderLogin();

    await fillIn(user, 'maria@example.com', 'Str0ng!Passw0rd');

    expect(await screen.findByRole('heading', { name: 'Page /dashboard' })).toBeInTheDocument();
    expect(requestBody).toEqual({ email: 'maria@example.com', password: 'Str0ng!Passw0rd' });
    expect(localStorage.getItem('accessToken')).toBe('new-access-token');
    expect(JSON.parse(localStorage.getItem('user'))).toEqual(TEST_USER);
  });

  it('shows the error from the API and stays on the form', async () => {
    server.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json({ status: 'fail', message: 'Invalid email or password' }, { status: 401 })
      )
    );
    const user = userEvent.setup();
    renderLogin();

    await fillIn(user, 'maria@example.com', 'wrong');

    expect(await screen.findByText('Invalid email or password')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    expect(localStorage.getItem('accessToken')).toBeNull();
  });

  it('asks for the authenticator code when the account uses two-factor sign-in', async () => {
    server.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json({ status: 'success', requires2FA: true, tempToken: 'temp-token', userId: 'user-1' })
      )
    );
    const user = userEvent.setup();
    renderLogin();

    await fillIn(user, 'maria@example.com', 'Str0ng!Passw0rd');

    expect(await screen.findByRole('heading', { name: 'Two-Factor Authentication' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verify' })).toBeDisabled();
    expect(localStorage.getItem('accessToken')).toBeNull();
  });
});
