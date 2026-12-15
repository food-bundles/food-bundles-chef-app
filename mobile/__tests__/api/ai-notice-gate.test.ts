/**
 * Round 3: no photo or voice data is sent to an AI service before the AI notice was accepted.
 * The check is in the AI client, not only in the UI.
 */
import { AiError, requireAiNotice, setAiNoticeAsker } from '@/features/ai/ai-client';
import { transcribeAudio, assessQuality } from '@/api/ai-api';
import { agentTurn } from '@/api/agent-api';
import { request } from '@/api/http-client';

// jest.mock calls are hoisted above these imports by babel-jest.
let mockAccepted = false;
jest.mock('@/features/ai/consent', () => ({
  hasAiConsent: jest.fn(async () => mockAccepted),
}));
jest.mock('@/api/http-client', () => ({
  getAccessToken: jest.fn(async () => 'token'),
  request: jest.fn(),
}));
jest.mock('@/api/config', () => ({ API_BASE_URL: 'https://api.test', REQUEST_TIMEOUT_MS: 1000 }));

const fetchMock = jest.fn();

beforeEach(() => {
  mockAccepted = false;
  setAiNoticeAsker(null);
  fetchMock.mockReset();
  (request as jest.Mock).mockReset();
  global.fetch = fetchMock;
});

describe('requireAiNotice', () => {
  it('passes without asking when the notice was accepted', async () => {
    mockAccepted = true;
    const asker = jest.fn(async () => true);
    setAiNoticeAsker(asker);
    await expect(requireAiNotice()).resolves.toBeUndefined();
    expect(asker).not.toHaveBeenCalled();
  });

  it('refuses when no notice can be shown', async () => {
    await expect(requireAiNotice()).rejects.toEqual(new AiError('notice_required'));
  });

  it('shows the notice and refuses on "Not now"', async () => {
    const asker = jest.fn(async () => false);
    setAiNoticeAsker(asker);
    await expect(requireAiNotice()).rejects.toMatchObject({ code: 'notice_required' });
    expect(asker).toHaveBeenCalledTimes(1);
  });

  it('goes on after Continue (the notice is stored)', async () => {
    setAiNoticeAsker(async () => {
      mockAccepted = true; // what acceptAiNotice() records
      return true;
    });
    await expect(requireAiNotice()).resolves.toBeUndefined();
  });

  it('does not trust an asker that says yes without storing the acceptance', async () => {
    setAiNoticeAsker(async () => true);
    await expect(requireAiNotice()).rejects.toMatchObject({ code: 'notice_required' });
  });
});

describe('nothing is sent before the notice', () => {
  it('does not upload a voice clip', async () => {
    await expect(transcribeAudio('k1', 'file://voice.m4a', 'en')).rejects.toMatchObject({
      code: 'notice_required',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not upload a delivery photo', async () => {
    await expect(assessQuality('k1', 'file://p.jpg', 'Tomato', 'kg')).rejects.toMatchObject({
      code: 'notice_required',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not send a chat photo, but text-only chat still works', async () => {
    const withPhoto = { messages: [{ role: 'chef' as const, content: 'hi', image_data: 'AAAA' }] };
    await expect(agentTurn('k1', withPhoto)).rejects.toMatchObject({ code: 'notice_required' });
    expect(request).not.toHaveBeenCalled();

    (request as jest.Mock).mockResolvedValue({ reply_text: 'ok' });
    await agentTurn('k1', { messages: [{ role: 'chef', content: 'what is low?' }] });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('uploads once the notice was accepted', async () => {
    mockAccepted = true;
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        text: 'hello',
        confidence: 1,
        provider: 'x',
        model_id: 'y',
        latency_ms: 1,
      }),
    });
    await expect(transcribeAudio('k1', 'file://voice.m4a', 'en')).resolves.toMatchObject({
      text: 'hello',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
