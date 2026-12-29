import { render } from '@testing-library/react';
import { Toaster } from 'react-hot-toast';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';

export const TEST_USER = {
  _id: 'user-1',
  firstName: 'Maria',
  lastName: 'Santos',
  email: 'maria@example.com',
  role: 'customer',
};

// Signs in the way the app remembers a session, so AuthProvider loads the user from /auth/me.
export const storeSession = (user = TEST_USER) => {
  localStorage.setItem('accessToken', 'test-access-token');
  localStorage.setItem('user', JSON.stringify(user));
};

// Renders the given routes inside the app's providers, starting at `path`. Each other page
// is a heading with its name, so a test can see where the app navigated.
export const renderAt = (path, routes) =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Toaster />
        <Routes>
          {routes}
          {['/login', '/dashboard', '/unauthorized'].map((page) => (
            <Route key={page} path={page} element={<h1>Page {page}</h1>} />
          ))}
        </Routes>
      </MemoryRouter>
    </AuthProvider>
  );
