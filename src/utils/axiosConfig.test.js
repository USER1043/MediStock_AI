import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axiosInstance from './axiosConfig';

// Replaces the network: each request resolves (or rejects) with what `respond` returns, and the
// config axios built (after the interceptors ran) is kept in `sent`
let sent;
const useAdapter = (respond) => {
  axiosInstance.defaults.adapter = async (config) => {
    sent = config;
    return respond(config);
  };
};
const ok = (config) => ({ data: { ok: true }, status: 200, statusText: 'OK', headers: {}, config });

beforeEach(() => {
  sent = undefined;
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('axiosConfig request interceptor', () => {
  it('sends the saved token as a Bearer header', async () => {
    localStorage.setItem('medistock_token', 'abc.def.ghi');
    useAdapter(ok);
    await axiosInstance.get('/inventory');
    expect(sent.headers.Authorization).toBe('Bearer abc.def.ghi');
  });

  it('sends no Authorization header when no one is signed in', async () => {
    useAdapter(ok);
    await axiosInstance.get('/inventory');
    expect(sent.headers.Authorization).toBeUndefined();
  });

  it('reads the token on every request, so a login takes effect without a reload', async () => {
    useAdapter(ok);
    await axiosInstance.get('/inventory');
    expect(sent.headers.Authorization).toBeUndefined();

    localStorage.setItem('medistock_token', 'new-token');
    await axiosInstance.get('/inventory');
    expect(sent.headers.Authorization).toBe('Bearer new-token');
  });
});

describe('axiosConfig response interceptor', () => {
  const reject = (status) => (config) =>
    Promise.reject(Object.assign(new Error(`HTTP ${status}`), {
      config,
      response: { status, data: { message: 'nope' }, headers: {}, config },
    }));

  it('passes a 401 on to the caller and logs it when a token was in use', async () => {
    localStorage.setItem('medistock_token', 'expired');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    useAdapter(reject(401));

    await expect(axiosInstance.get('/inventory')).rejects.toMatchObject({ response: { status: 401 } });
    expect(consoleError).toHaveBeenCalledWith(expect.stringMatching(/expired or invalid/));
  });

  it('passes other errors on unchanged, without logging', async () => {
    localStorage.setItem('medistock_token', 'valid');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    useAdapter(reject(500));

    await expect(axiosInstance.get('/inventory')).rejects.toMatchObject({ response: { status: 500 } });
    expect(consoleError).not.toHaveBeenCalled();
  });
});
