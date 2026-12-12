import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProtectedRoute from './ProtectedRoute';
import { useAuth } from '../context/AuthContext';

vi.mock('../context/AuthContext', () => ({ useAuth: vi.fn() }));

const renderAt = (allowedRoles) =>
  render(
    <MemoryRouter initialEntries={['/private']}>
      <Routes>
        <Route
          path="/private"
          element={
            <ProtectedRoute allowedRoles={allowedRoles}>
              <p>Secret page</p>
            </ProtectedRoute>
          }
        />
        <Route path="/login" element={<p>Login page</p>} />
        <Route path="/unauthorized" element={<p>Unauthorized page</p>} />
      </Routes>
    </MemoryRouter>
  );

describe('ProtectedRoute', () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReset();
  });

  it('shows a loading message while the session is being checked', () => {
    vi.mocked(useAuth).mockReturnValue({ currentUser: null, loading: true });
    renderAt();
    expect(screen.getByText('Loading...')).toBeInTheDocument();
    expect(screen.queryByText('Secret page')).not.toBeInTheDocument();
  });

  it('redirects to /login when no one is signed in', () => {
    vi.mocked(useAuth).mockReturnValue({ currentUser: null, loading: false });
    renderAt();
    expect(screen.getByText('Login page')).toBeInTheDocument();
  });

  it('redirects to /unauthorized when the role is not allowed', () => {
    vi.mocked(useAuth).mockReturnValue({ currentUser: { role: 'staff' }, loading: false });
    renderAt(['owner']);
    expect(screen.getByText('Unauthorized page')).toBeInTheDocument();
  });

  it('renders the page for an allowed role', () => {
    vi.mocked(useAuth).mockReturnValue({ currentUser: { role: 'owner' }, loading: false });
    renderAt(['owner', 'pharmacist']);
    expect(screen.getByText('Secret page')).toBeInTheDocument();
  });

  it('renders the page for any signed-in user when no roles are given', () => {
    vi.mocked(useAuth).mockReturnValue({ currentUser: { role: 'staff' }, loading: false });
    renderAt();
    expect(screen.getByText('Secret page')).toBeInTheDocument();
  });
});
