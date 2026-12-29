import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { server } from '../../test/server';
import { renderAt, storeSession, TEST_USER } from '../../test/render';
import ProtectedRoute from './ProtectedRoute';

const renderProtected = (allowedRoles) =>
  renderAt(
    '/private',
    <Route
      path="/private"
      element={
        <ProtectedRoute allowedRoles={allowedRoles}>
          <h1>Private page</h1>
        </ProtectedRoute>
      }
    />
  );

const respondWithUser = (user) =>
  server.use(http.get('/api/auth/me', () => HttpResponse.json({ status: 'success', data: { user } })));

describe('ProtectedRoute', () => {
  it('sends a visitor who is not signed in to the login page', async () => {
    renderProtected();

    expect(await screen.findByRole('heading', { name: 'Page /login' })).toBeInTheDocument();
    expect(screen.queryByText('Private page')).not.toBeInTheDocument();
  });

  it('sends a visitor to the login page when the stored session is no longer valid', async () => {
    storeSession();
    server.use(http.get('/api/auth/me', () => HttpResponse.json({ status: 'fail' }, { status: 401 })));

    renderProtected();

    expect(await screen.findByRole('heading', { name: 'Page /login' })).toBeInTheDocument();
    expect(localStorage.getItem('accessToken')).toBeNull();
  });

  it('shows the page to a signed-in user', async () => {
    storeSession();
    respondWithUser(TEST_USER);

    renderProtected();

    expect(await screen.findByRole('heading', { name: 'Private page' })).toBeInTheDocument();
  });

  it('sends a signed-in user without the required role to the unauthorized page', async () => {
    storeSession();
    respondWithUser(TEST_USER);

    renderProtected(['admin']);

    expect(await screen.findByRole('heading', { name: 'Page /unauthorized' })).toBeInTheDocument();
    expect(screen.queryByText('Private page')).not.toBeInTheDocument();
  });
});
