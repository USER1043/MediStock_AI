import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';
import axiosInstance from '../utils/axiosConfig';

vi.mock('../utils/axiosConfig', () => ({ default: { post: vi.fn() } }));

const owner = { id: 'u1', username: 'owner', role: 'owner' };

// The hook's live value, rendered inside the real provider
const renderAuth = async () => {
  const hook = renderHook(() => useAuth(), { wrapper: AuthProvider });
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
};

beforeEach(() => {
  localStorage.clear();
  vi.mocked(axiosInstance.post).mockReset();
});

describe('AuthProvider session', () => {
  it('starts signed out when nothing is saved', async () => {
    const { result } = await renderAuth();
    expect(result.current.currentUser).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('restores a saved session from localStorage', async () => {
    localStorage.setItem('medistock_user', JSON.stringify(owner));
    localStorage.setItem('medistock_token', 'saved-token');
    const { result } = await renderAuth();
    expect(result.current.currentUser).toEqual(owner);
    expect(result.current.token).toBe('saved-token');
    expect(result.current.isAuthenticated).toBe(true);
  });

  it('ignores a saved user without a token', async () => {
    localStorage.setItem('medistock_user', JSON.stringify(owner));
    const { result } = await renderAuth();
    expect(result.current.currentUser).toBeNull();
  });
});

describe('login', () => {
  it('signs in, saves the session and returns the user', async () => {
    vi.mocked(axiosInstance.post).mockResolvedValue({ data: { success: true, user: owner, token: 'jwt' } });
    const { result } = await renderAuth();

    let outcome;
    await act(async () => { outcome = await result.current.login('owner', 'Secret#123'); });

    expect(axiosInstance.post).toHaveBeenCalledWith('/auth/login', { username: 'owner', password: 'Secret#123' });
    expect(outcome).toEqual({ success: true, user: owner });
    expect(result.current.currentUser).toEqual(owner);
    expect(result.current.loading).toBe(false);
    expect(JSON.parse(localStorage.getItem('medistock_user'))).toEqual(owner);
    expect(localStorage.getItem('medistock_token')).toBe('jwt');
  });

  it('asks for the 2FA code without signing in when the account has 2FA', async () => {
    vi.mocked(axiosInstance.post).mockResolvedValue({ data: { success: true, requires2FA: true, username: 'owner' } });
    const { result } = await renderAuth();

    let outcome;
    await act(async () => { outcome = await result.current.login('owner', 'Secret#123'); });

    expect(outcome).toEqual({ success: true, requires2FA: true, username: 'owner' });
    expect(result.current.currentUser).toBeNull();
    expect(localStorage.getItem('medistock_token')).toBeNull();
  });

  it("returns the server's message when the login is rejected", async () => {
    vi.mocked(axiosInstance.post).mockRejectedValue({ response: { data: { message: 'Invalid username or password' } } });
    const { result } = await renderAuth();

    let outcome;
    await act(async () => { outcome = await result.current.login('owner', 'wrong'); });

    expect(outcome).toEqual({ success: false, message: 'Invalid username or password' });
    expect(result.current.currentUser).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it('falls back to a generic message when the server is unreachable', async () => {
    vi.mocked(axiosInstance.post).mockRejectedValue(new Error('Network Error'));
    const { result } = await renderAuth();

    let outcome;
    await act(async () => { outcome = await result.current.login('owner', 'x'); });
    expect(outcome).toEqual({ success: false, message: 'Login failed' });
  });

  it('treats a response without success as invalid credentials', async () => {
    vi.mocked(axiosInstance.post).mockResolvedValue({ data: { success: false } });
    const { result } = await renderAuth();

    let outcome;
    await act(async () => { outcome = await result.current.login('owner', 'x'); });
    expect(outcome).toEqual({ success: false, message: 'Invalid credentials' });
  });
});

describe('verify2FA', () => {
  it('signs in with a valid code', async () => {
    vi.mocked(axiosInstance.post).mockResolvedValue({ data: { success: true, user: owner, token: 'jwt-2fa' } });
    const { result } = await renderAuth();

    let outcome;
    await act(async () => { outcome = await result.current.verify2FA('owner', '123456'); });

    expect(axiosInstance.post).toHaveBeenCalledWith('/auth/login/verify-2fa', { username: 'owner', token: '123456' });
    expect(outcome).toEqual({ success: true, user: owner });
    expect(localStorage.getItem('medistock_token')).toBe('jwt-2fa');
  });

  it("returns the server's message for a wrong code", async () => {
    vi.mocked(axiosInstance.post).mockRejectedValue({ response: { data: { message: 'Invalid 2FA code' } } });
    const { result } = await renderAuth();

    let outcome;
    await act(async () => { outcome = await result.current.verify2FA('owner', '000000'); });
    expect(outcome).toEqual({ success: false, message: 'Invalid 2FA code' });
    expect(result.current.currentUser).toBeNull();
  });

  it('uses a default message when the server says no without one', async () => {
    vi.mocked(axiosInstance.post).mockResolvedValue({ data: { success: false } });
    const { result } = await renderAuth();

    let outcome;
    await act(async () => { outcome = await result.current.verify2FA('owner', '000000'); });
    expect(outcome).toEqual({ success: false, message: 'Invalid 2FA token' });
  });
});

describe('logout and roles', () => {
  it('logout clears the user, the token and the saved session', async () => {
    localStorage.setItem('medistock_user', JSON.stringify(owner));
    localStorage.setItem('medistock_token', 'saved-token');
    const { result } = await renderAuth();

    act(() => result.current.logout());

    expect(result.current.currentUser).toBeNull();
    expect(result.current.token).toBeNull();
    expect(localStorage.getItem('medistock_user')).toBeNull();
    expect(localStorage.getItem('medistock_token')).toBeNull();
  });

  it('hasRole accepts one role or a list, and is false when signed out', async () => {
    const { result } = await renderAuth();
    expect(result.current.hasRole('owner')).toBe(false);

    localStorage.setItem('medistock_user', JSON.stringify({ ...owner, role: 'staff' }));
    localStorage.setItem('medistock_token', 't');
    const { result: staff } = await renderAuth();
    expect(staff.current.hasRole('staff')).toBe(true);
    expect(staff.current.hasRole('owner')).toBe(false);
    expect(staff.current.hasRole(['owner', 'staff'])).toBe(true);
    expect(staff.current.hasRole(['owner'])).toBe(false);
  });

  it('useAuth outside the provider throws a clear error', () => {
    // The throw is expected: keep React's log and jsdom's uncaught-error report out of the output
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const swallow = (e) => e.preventDefault();
    window.addEventListener('error', swallow);
    const Orphan = () => { useAuth(); return null; };
    try {
      expect(() => render(<Orphan />)).toThrow('useAuth must be used within AuthProvider');
    } finally {
      window.removeEventListener('error', swallow);
      vi.mocked(console.error).mockRestore();
    }
  });

  it('renders its children', async () => {
    render(<AuthProvider><p>App content</p></AuthProvider>);
    expect(await screen.findByText('App content')).toBeInTheDocument();
  });
});
