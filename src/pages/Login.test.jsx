import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Login from './Login';
import { useAuth } from '../context/AuthContext';

vi.mock('../context/AuthContext', () => ({ useAuth: vi.fn() }));

const login = vi.fn();
const verify2FA = vi.fn();

const renderLogin = () => {
  render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/dashboard" element={<p>Dashboard page</p>} />
      </Routes>
    </MemoryRouter>
  );
  return userEvent.setup();
};

const signIn = async (user, username = 'owner', password = 'Secret#123') => {
  await user.type(screen.getByPlaceholderText('Enter username'), username);
  await user.type(screen.getByPlaceholderText('Enter password'), password);
  await user.click(screen.getByRole('button', { name: 'Secure Login' }));
};

beforeEach(() => {
  login.mockReset();
  verify2FA.mockReset();
  vi.mocked(useAuth).mockReturnValue({ login, verify2FA });
});

describe('Login page', () => {
  it('signs in and goes to the dashboard', async () => {
    login.mockResolvedValue({ success: true, user: { role: 'owner' } });
    const user = renderLogin();

    await signIn(user);

    expect(login).toHaveBeenCalledWith('owner', 'Secret#123');
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
  });

  it('shows the error and stays on the page when the login fails', async () => {
    login.mockResolvedValue({ success: false, message: 'Invalid username or password' });
    const user = renderLogin();

    await signIn(user, 'owner', 'wrong');

    expect(await screen.findByText('Invalid username or password')).toBeInTheDocument();
    expect(screen.queryByText('Dashboard page')).not.toBeInTheDocument();
  });

  it('does not submit without a username and password', async () => {
    const user = renderLogin();
    await user.click(screen.getByRole('button', { name: 'Secure Login' }));
    expect(login).not.toHaveBeenCalled();
  });

  describe('with 2FA', () => {
    beforeEach(() => {
      login.mockResolvedValue({ success: true, requires2FA: true, username: 'owner' });
    });

    it('asks for the 6-digit code instead of the password', async () => {
      const user = renderLogin();
      await signIn(user);

      expect(screen.getByText('Authenticator Code (6-Digits)')).toBeInTheDocument();
      expect(screen.queryByPlaceholderText('Enter password')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Verify Code' })).toBeInTheDocument();
    });

    it('keeps only digits in the code, at most 6', async () => {
      const user = renderLogin();
      await signIn(user);

      const code = screen.getByPlaceholderText('••••••');
      await user.type(code, '12a3-45678');
      expect(code).toHaveValue('123456');
    });

    it('verifies the code and goes to the dashboard', async () => {
      verify2FA.mockResolvedValue({ success: true, user: { role: 'owner' } });
      const user = renderLogin();
      await signIn(user);

      await user.type(screen.getByPlaceholderText('••••••'), '123456');
      await user.click(screen.getByRole('button', { name: 'Verify Code' }));

      expect(verify2FA).toHaveBeenCalledWith('owner', '123456');
      expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
    });

    it('shows the error for a wrong code', async () => {
      verify2FA.mockResolvedValue({ success: false, message: 'Invalid 2FA code' });
      const user = renderLogin();
      await signIn(user);

      await user.type(screen.getByPlaceholderText('••••••'), '000000');
      await user.click(screen.getByRole('button', { name: 'Verify Code' }));

      expect(await screen.findByText('Invalid 2FA code')).toBeInTheDocument();
      expect(screen.queryByText('Dashboard page')).not.toBeInTheDocument();
    });

    it('"Return to Login" goes back to the password form with the password cleared', async () => {
      const user = renderLogin();
      await signIn(user);

      await user.click(screen.getByRole('button', { name: 'Return to Login' }));

      expect(screen.getByPlaceholderText('Enter username')).toHaveValue('owner');
      expect(screen.getByPlaceholderText('Enter password')).toHaveValue('');
      expect(screen.getByRole('button', { name: 'Secure Login' })).toBeInTheDocument();
    });
  });
});
