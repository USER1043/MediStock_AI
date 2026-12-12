import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Billing from './Billing';
import axiosInstance from '../utils/axiosConfig';

vi.mock('../utils/axiosConfig', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

// Paracetamol's 8 units sit in two batches: FEFO sells the 3 expiring first before the newer 5
const paracetamol = {
  _id: 'm1', name: 'Paracetamol', category: 'Analgesic', sellingPrice: 10, quantity: 8,
  batches: [
    { batchNumber: 'B-NEW', quantity: 5, expiryDate: '2027-06-01T00:00:00Z', rackNumber: 'A2' },
    { batchNumber: 'B-OLD', quantity: 3, expiryDate: '2027-01-10T00:00:00Z', rackNumber: 'A1' },
  ],
};
const amoxicillin = { _id: 'm2', name: 'Amoxicillin', category: 'Antibiotic', sellingPrice: 25, quantity: 0, batches: [] };
const cetirizine = {
  _id: 'm3', name: 'Cetirizine', category: 'Antihistamine', sellingPrice: 4.5, quantity: 2,
  batches: [{ batchNumber: 'C-1', quantity: 2, expiryDate: '2027-03-01T00:00:00Z', rackNumber: 'B1' }],
};
const customers = [
  { _id: 'c1', name: 'Ravi Kumar', phone: '9000000001', customerType: 'regular' },
  { _id: 'c2', name: 'One-off Buyer', phone: '9000000002', customerType: 'walking' },
];

// What GET /inventory returns; a test can change it to simulate sales at another counter
let inventory;

beforeEach(() => {
  inventory = [paracetamol, amoxicillin, cetirizine];
  vi.mocked(axiosInstance.get).mockReset().mockImplementation(async (url) => {
    if (url === '/inventory') return { data: { medicines: inventory } };
    if (url === '/customers') return { data: { customers } };
    throw new Error(`unexpected GET ${url}`);
  });
  vi.mocked(axiosInstance.post).mockReset().mockResolvedValue({
    data: { bill: { billNumber: 'BILL-1001', grandTotal: 0, paymentMethod: 'cash', customerType: 'walking' } },
  });
});

const renderBilling = async () => {
  const user = userEvent.setup();
  render(<Billing />);
  await waitFor(() => expect(axiosInstance.get).toHaveBeenCalledWith('/customers'));
  return user;
};

const search = async (user, text) => {
  const box = screen.getByPlaceholderText('Search by name or category...');
  await user.clear(box);
  await user.type(box, text);
};

// Searches, picks the medicine and adds `qty` units to the bill
const addToBill = async (user, name, qty) => {
  await search(user, name.slice(0, 4));
  await user.click(await screen.findByRole('button', { name: new RegExp(name) }));
  const quantity = screen.getByRole('spinbutton');
  await user.clear(quantity);
  await user.type(quantity, String(qty));
  await user.click(screen.getByRole('button', { name: 'Add Item' }));
};

const totalRow = (label) => screen.getByText(label).parentElement;

describe('Billing search', () => {
  it('finds medicines by name or category and shows the batch FEFO sells next', async () => {
    const user = await renderBilling();

    await search(user, 'analg');
    const result = await screen.findByRole('button', { name: /Paracetamol/ });
    expect(result).toHaveTextContent('Batch: B-OLD | Rack: A1 | Stock: 8');
    expect(screen.queryByRole('button', { name: /Cetirizine/ })).not.toBeInTheDocument();
  });

  it('greys out a medicine with no stock', async () => {
    const user = await renderBilling();

    await search(user, 'amox');
    const result = await screen.findByRole('button', { name: /Amoxicillin/ });
    expect(result).toBeDisabled();
    expect(result).toHaveTextContent('Out of stock');
  });

  it('says so when nothing matches', async () => {
    const user = await renderBilling();
    await search(user, 'zzz');
    expect(await screen.findByText('No medicines found')).toBeInTheDocument();
  });

  it('picks the highlighted result with Enter and adds it with Enter', async () => {
    const user = await renderBilling();

    await search(user, 'para');
    await user.keyboard('{Enter}');
    expect(screen.getByRole('spinbutton')).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(screen.getByText('₹10.00 × 1')).toBeInTheDocument();
  });
});

describe('Billing cart', () => {
  it('adds an item and totals it with 12% GST', async () => {
    const user = await renderBilling();

    await addToBill(user, 'Paracetamol', 3);

    expect(screen.getByText('₹10.00 × 3')).toBeInTheDocument();
    expect(totalRow('Subtotal:')).toHaveTextContent('₹30.00');
    expect(totalRow('GST (12%):')).toHaveTextContent('₹3.60');
    expect(totalRow('Grand Total:')).toHaveTextContent('₹33.60');
  });

  it('adding the same medicine again grows its line instead of adding another', async () => {
    const user = await renderBilling();

    await addToBill(user, 'Paracetamol', 2);
    await addToBill(user, 'Paracetamol', 3);

    expect(screen.getByText('₹10.00 × 5')).toBeInTheDocument();
    expect(screen.getAllByTitle('Remove item (DELETE)')).toHaveLength(1);
  });

  it('shows a line that runs past the oldest batch as coming from both', async () => {
    const user = await renderBilling();

    await addToBill(user, 'Paracetamol', 5);

    expect(screen.getByText(/Batch: B-OLD ×3, B-NEW ×2 \| Rack: A1, A2/)).toBeInTheDocument();
  });

  it('blocks adding more than the stock, counting what is already in the bill', async () => {
    const user = await renderBilling();

    await search(user, 'para');
    await user.click(await screen.findByRole('button', { name: /Paracetamol/ }));
    const quantity = screen.getByRole('spinbutton');
    await user.clear(quantity);
    await user.type(quantity, '9');
    expect(screen.getByText('Insufficient stock: only 8 more available')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Item' })).toBeDisabled();

    await user.clear(quantity);
    await user.type(quantity, '5');
    await user.click(screen.getByRole('button', { name: 'Add Item' }));

    await search(user, 'para');
    await user.click(await screen.findByRole('button', { name: /Paracetamol/ }));
    await user.clear(screen.getByRole('spinbutton'));
    await user.type(screen.getByRole('spinbutton'), '4');
    expect(screen.getByText('Insufficient stock: only 3 more available')).toBeInTheDocument();
  });

  it('greys out a medicine once all its stock is in the bill', async () => {
    const user = await renderBilling();

    await addToBill(user, 'Cetirizine', 2);
    await search(user, 'ceti');

    const result = await screen.findByRole('button', { name: /Cetirizine/ });
    expect(result).toBeDisabled();
    expect(result).toHaveTextContent('No stock left (all 2 in bill)');
  });

  it('edits a line quantity, refusing more than the stock', async () => {
    const user = await renderBilling();
    await addToBill(user, 'Paracetamol', 2);

    await user.click(screen.getByTitle('Edit quantity (UPDATE)'));
    const edit = screen.getByRole('spinbutton');
    await user.clear(edit);
    await user.type(edit, '9');
    expect(screen.getByRole('alert')).toHaveTextContent('Insufficient stock: only 8 available');
    expect(screen.getByRole('button', { name: 'Update' })).toBeDisabled();

    await user.clear(edit);
    await user.type(edit, '4');
    await user.click(screen.getByRole('button', { name: 'Update' }));

    expect(screen.getByText('₹10.00 × 4')).toBeInTheDocument();
    expect(totalRow('Grand Total:')).toHaveTextContent('₹44.80');
  });

  it('cancelling an edit keeps the old quantity', async () => {
    const user = await renderBilling();
    await addToBill(user, 'Paracetamol', 2);

    await user.click(screen.getByTitle('Edit quantity (UPDATE)'));
    await user.clear(screen.getByRole('spinbutton'));
    await user.type(screen.getByRole('spinbutton'), '6');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByText('₹10.00 × 2')).toBeInTheDocument();
  });

  it('removes a line', async () => {
    const user = await renderBilling();
    await addToBill(user, 'Paracetamol', 2);

    await user.click(screen.getByTitle('Remove item (DELETE)'));

    expect(screen.getByText('No items added yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Complete Payment' })).not.toBeInTheDocument();
  });
});

describe('Billing voice input', () => {
  // A stand-in for the browser's speech recognizer; every instance the page creates is kept
  let recognizers;
  beforeEach(() => {
    recognizers = [];
    window.SpeechRecognition = class {
      constructor() { recognizers.push(this); this.start = vi.fn(); this.stop = vi.fn(); }
    };
    return () => { delete window.SpeechRecognition; };
  });
  const heard = (transcript) => {
    const started = recognizers.find((r) => r.start.mock.calls.length > 0);
    act(() => started.onresult({ results: [[{ transcript }]] }));
  };

  it('starts listening for a medicine name and can be stopped', async () => {
    const user = await renderBilling();

    await user.click(screen.getByTitle('Voice search'));
    expect(recognizers.some((r) => r.start.mock.calls.length === 1)).toBe(true);
    expect(screen.getByText('🎤 Listening for medicine name...')).toBeInTheDocument();

    await user.click(screen.getByTitle('Stop voice input'));
    expect(screen.queryByText('🎤 Listening for medicine name...')).not.toBeInTheDocument();
  });

  it('warns instead of failing in a browser without speech recognition', async () => {
    delete window.SpeechRecognition;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const user = await renderBilling();

    await user.click(screen.getByTitle('Voice search'));

    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/not supported/));
    expect(screen.queryByText('🎤 Listening for medicine name...')).not.toBeInTheDocument();
    warn.mockRestore();
  });

  // The page used to start a recognizer created before the mode was set, which dropped every result
  it('uses one recognizer for both modes', async () => {
    const user = await renderBilling();
    await user.click(screen.getByTitle('Voice search'));
    await user.click(screen.getByTitle('Stop voice input'));
    expect(recognizers).toHaveLength(1);
  });

  it('puts the spoken medicine name in the search box', async () => {
    const user = await renderBilling();
    await user.click(screen.getByTitle('Voice search'));

    heard('paracetamol');

    expect(screen.getByPlaceholderText('Search by name or category...')).toHaveValue('paracetamol');
  });

  it('sets the quantity from a spoken number', async () => {
    const user = await renderBilling();
    await search(user, 'para');
    await user.click(await screen.findByRole('button', { name: /Paracetamol/ }));
    await user.click(screen.getByTitle('Voice quantity'));

    heard('give me 4 strips');

    expect(screen.getByRole('spinbutton')).toHaveValue(4);
  });

  it('stops listening when the page is left', async () => {
    const { unmount } = render(<Billing />);
    const [recognizer] = recognizers;
    recognizer.abort = vi.fn();
    await waitFor(() => expect(axiosInstance.get).toHaveBeenCalledWith('/customers'));

    unmount();

    expect(recognizer.abort).toHaveBeenCalled();
  });
});

describe('Billing checkout', () => {
  it('sends the bill for a walk-in customer and shows the receipt', async () => {
    vi.mocked(axiosInstance.post).mockResolvedValue({
      data: { bill: { billNumber: 'BILL-1001', grandTotal: 61.04, paymentMethod: 'gpay', customerType: 'walking', customerName: 'Asha (9876543210)' } },
    });
    const user = await renderBilling();
    await user.type(screen.getByPlaceholderText('E.g. John Doe'), 'Asha');
    await user.type(screen.getByPlaceholderText('E.g. 9876543210'), '9876543210');
    await addToBill(user, 'Paracetamol', 5);
    await addToBill(user, 'Cetirizine', 1);
    await user.click(screen.getByRole('button', { name: 'GPay' }));

    await user.click(screen.getByRole('button', { name: 'Complete Payment' }));

    expect(await screen.findByText('Payment Successful!')).toBeInTheDocument();
    expect(screen.getByText('#BILL-1001')).toBeInTheDocument();
    expect(axiosInstance.post).toHaveBeenCalledTimes(1);
    const [url, payload] = vi.mocked(axiosInstance.post).mock.calls[0];
    expect(url).toBe('/billing');
    expect(payload).toMatchObject({
      customerType: 'walking',
      customerId: null,
      customerName: 'Asha (9876543210)',
      paymentMethod: 'gpay',
      subtotal: 54.5,
      items: [
        { medicineId: 'm1', name: 'Paracetamol', quantity: 5, price: 10, total: 50, batchNumber: 'B-OLD, B-NEW' },
        { medicineId: 'm3', name: 'Cetirizine', quantity: 1, price: 4.5, total: 4.5, batchNumber: 'C-1' },
      ],
    });
    expect(payload.tax).toBeCloseTo(6.54);
    expect(payload.totalAmount).toBeCloseTo(61.04);
  });

  it('names an anonymous walk-in "Walking Customer" and pays cash by default', async () => {
    const user = await renderBilling();
    await addToBill(user, 'Paracetamol', 1);

    await user.click(screen.getByRole('button', { name: 'Complete Payment' }));

    await screen.findByText('Payment Successful!');
    expect(vi.mocked(axiosInstance.post).mock.calls[0][1]).toMatchObject({
      customerName: 'Walking Customer', paymentMethod: 'cash',
    });
  });

  it('bills a regular customer by id, offering only regular customers', async () => {
    const user = await renderBilling();
    await user.click(screen.getByRole('button', { name: 'Regular Customer' }));

    const picker = screen.getByRole('combobox');
    expect(within(picker).queryByText(/One-off Buyer/)).not.toBeInTheDocument();
    await user.selectOptions(picker, 'c1');
    await addToBill(user, 'Paracetamol', 1);
    await user.click(screen.getByRole('button', { name: 'Complete Payment' }));

    await screen.findByText('Payment Successful!');
    expect(vi.mocked(axiosInstance.post).mock.calls[0][1]).toMatchObject({
      customerType: 'regular', customerId: 'c1', customerName: 'Ravi Kumar',
    });
  });

  it('stops before paying when another counter sold the stock meanwhile', async () => {
    const user = await renderBilling();
    await addToBill(user, 'Paracetamol', 5);
    inventory = [{ ...paracetamol, quantity: 2 }, amoxicillin, cetirizine];

    await user.click(screen.getByRole('button', { name: 'Complete Payment' }));

    expect(await screen.findByText(
      'Insufficient stock for: Paracetamol (in bill: 5, available: 2). Reduce the quantity or remove the item.'
    )).toBeInTheDocument();
    expect(axiosInstance.post).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Complete Payment' })).toBeEnabled();
  });

  it("shows the server's reason when it rejects the bill, keeping the cart", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(axiosInstance.post).mockRejectedValue({ response: { data: { message: 'Stock changed, please retry' } } });
    const user = await renderBilling();
    await addToBill(user, 'Paracetamol', 1);

    await user.click(screen.getByRole('button', { name: 'Complete Payment' }));

    expect(await screen.findByText('Failed to process payment. Stock changed, please retry')).toBeInTheDocument();
    expect(screen.getByText('₹10.00 × 1')).toBeInTheDocument();
    vi.mocked(console.error).mockRestore();
  });

  it('still lets the server decide when the stock re-check fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = await renderBilling();
    await addToBill(user, 'Paracetamol', 1);
    vi.mocked(axiosInstance.get).mockRejectedValue(new Error('Network Error'));

    await user.click(screen.getByRole('button', { name: 'Complete Payment' }));

    expect(await screen.findByText('Payment Successful!')).toBeInTheDocument();
    expect(axiosInstance.post).toHaveBeenCalledTimes(1);
    vi.mocked(console.error).mockRestore();
  });
});
