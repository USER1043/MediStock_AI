import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Chatbot from './Chatbot';
import { getSmartResponse } from '../utils/geminiAPI';
import { speakEnglish, speakTamil, stopSpeech } from '../utils/tamilTTS';

vi.mock('../utils/geminiAPI', () => ({ getSmartResponse: vi.fn() }));
vi.mock('../utils/tamilTTS', () => ({
  speakEnglish: vi.fn(),
  speakTamil: vi.fn(),
  stopSpeech: vi.fn(),
  isTamilVoiceAvailable: vi.fn(() => false),
}));

// The bot's reply appears 300 ms after the answer, and a voice message is sent 500 ms after it is heard
const LATER = { timeout: 3000 };

// A stand-in for the browser's speech recognizer; every instance the chatbot creates is kept
let recognizers;

beforeEach(() => {
  recognizers = [];
  window.SpeechRecognition = class {
    constructor() {
      recognizers.push(this);
      this.start = vi.fn();
      this.stop = vi.fn();
      this.abort = vi.fn();
    }
  };
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.mocked(getSmartResponse).mockReset().mockImplementation(async (text) => `Answer to: ${text}`);
  vi.mocked(speakEnglish).mockReset().mockResolvedValue();
  vi.mocked(speakTamil).mockReset().mockResolvedValue();
  vi.mocked(stopSpeech).mockReset();
});

afterEach(() => {
  delete window.SpeechRecognition;
  vi.restoreAllMocks();
});

const renderChatbot = (props = {}) => {
  const user = userEvent.setup();
  const view = render(<Chatbot onClose={vi.fn()} {...props} />);
  return { user, ...view };
};

const typeAndSend = async (user, text) => {
  await user.type(screen.getByPlaceholderText('Ask about inventory...'), text);
  await user.click(screen.getByRole('button', { name: 'Send message' }));
};

// Simulates the browser recognizing `transcript` on the recognizer that was started
const hear = (transcript) => {
  const started = recognizers.filter((r) => r.start.mock.calls.length > 0).at(-1);
  act(() => started.onresult({ resultIndex: 0, results: [[{ transcript }]] }));
};

describe('Chatbot typed messages', () => {
  it('sends a typed question and shows the answer without speaking it', async () => {
    const { user } = renderChatbot();

    await typeAndSend(user, 'How many Paracetamol left?');

    expect(screen.getByText('How many Paracetamol left?')).toBeInTheDocument();
    expect(await screen.findByText('Answer to: How many Paracetamol left?', {}, LATER)).toBeInTheDocument();
    expect(getSmartResponse).toHaveBeenCalledWith('How many Paracetamol left?', 'en', null);
    expect(speakEnglish).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText('Ask about inventory...')).toHaveValue('');
  });

  it('ignores an empty message', async () => {
    const { user } = renderChatbot();
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    expect(getSmartResponse).not.toHaveBeenCalled();
  });

  it('apologises when the assistant fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(getSmartResponse).mockRejectedValue(new Error('quota exceeded'));
    const { user } = renderChatbot();

    await typeAndSend(user, 'Stock report');

    expect(await screen.findByText("Sorry, I couldn't process that. Please try again.", {}, LATER)).toBeInTheDocument();
  });

  it('asks in Tamil after switching language', async () => {
    const { user } = renderChatbot();
    await user.click(screen.getByRole('button', { name: 'Switch to Tamil' }));

    await typeAndSend(user, 'stock');

    await screen.findByText('Answer to: stock', {}, LATER);
    expect(getSmartResponse).toHaveBeenCalledWith('stock', 'ta', null);
    expect(screen.getByText(/Language: Tamil/)).toBeInTheDocument();
  });

  it('closes', async () => {
    const onClose = vi.fn();
    const { user } = renderChatbot({ onClose });
    await user.click(screen.getByRole('button', { name: 'Close chat' }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('Chatbot voice input', () => {
  it('listens in English and can be stopped', async () => {
    const { user } = renderChatbot();

    await user.click(screen.getByRole('button', { name: 'Start voice input' }));
    const started = recognizers.find((r) => r.start.mock.calls.length > 0);
    expect(started.lang).toBe('en-US');
    expect(screen.getByText('🎤 Listening...')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Stop voice input' }));
    expect(started.stop).toHaveBeenCalled();
    expect(screen.queryByText('🎤 Listening...')).not.toBeInTheDocument();
  });

  it('sends what was heard and reads the answer aloud', async () => {
    const { user } = renderChatbot();
    await user.click(screen.getByRole('button', { name: 'Start voice input' }));

    hear('which medicines expire this week');

    expect(await screen.findByText('Answer to: which medicines expire this week', {}, LATER)).toBeInTheDocument();
    expect(screen.getByText('which medicines expire this week')).toBeInTheDocument();
    await waitFor(() => expect(speakEnglish).toHaveBeenCalledWith('Answer to: which medicines expire this week', expect.any(Object)));
  });

  it('keeps the earlier conversation when a voice message is sent', async () => {
    const { user } = renderChatbot();
    await typeAndSend(user, 'first question');
    await screen.findByText('Answer to: first question', {}, LATER);

    await user.click(screen.getByRole('button', { name: 'Start voice input' }));
    hear('second question');

    await screen.findByText('Answer to: second question', {}, LATER);
    for (const text of ['first question', 'Answer to: first question', 'second question']) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });

  it('listens and answers aloud in Tamil after switching language', async () => {
    const { user } = renderChatbot();
    await user.click(screen.getByRole('button', { name: 'Switch to Tamil' }));
    await user.click(screen.getByRole('button', { name: 'Start voice input' }));

    const started = recognizers.filter((r) => r.start.mock.calls.length > 0).at(-1);
    expect(started.lang).toBe('ta-IN');
    hear('இருப்பு');

    await screen.findByText('Answer to: இருப்பு', {}, LATER);
    await waitFor(() => expect(speakTamil).toHaveBeenCalledWith('Answer to: இருப்பு', expect.any(Object)));
    expect(getSmartResponse).toHaveBeenCalledWith('இருப்பு', 'ta', null);
  });

  it('a typed message after a voice one is not read aloud', async () => {
    const { user } = renderChatbot();
    await user.click(screen.getByRole('button', { name: 'Start voice input' }));
    hear('spoken');
    await screen.findByText('Answer to: spoken', {}, LATER);
    await waitFor(() => expect(speakEnglish).toHaveBeenCalledTimes(1));

    await typeAndSend(user, 'typed');

    await screen.findByText('Answer to: typed', {}, LATER);
    expect(speakEnglish).toHaveBeenCalledTimes(1);
  });

  it('stops listening when the chat is closed', () => {
    const { unmount } = renderChatbot();
    unmount();
    expect(recognizers.every((r) => r.abort.mock.calls.length > 0)).toBe(true);
  });

  it('warns instead of failing in a browser without speech recognition', async () => {
    delete window.SpeechRecognition;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { user } = renderChatbot();

    await user.click(screen.getByRole('button', { name: 'Start voice input' }));

    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/not supported/));
    expect(screen.queryByText('🎤 Listening...')).not.toBeInTheDocument();
  });
});
