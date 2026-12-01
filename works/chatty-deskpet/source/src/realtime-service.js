import { makeSession, validateOffer } from './config.js';

// Main-process only. Neither API key nor provider error bodies cross IPC.
export async function exchangeOffer({ offer, voice, model, apiKey, signal, fetchImpl = fetch }) {
  validateOffer(offer);
  if (!apiKey) throw new Error('未配置 OPENAI_API_KEY；离线模式仍可使用。');
  const form = new FormData();
  form.set('sdp', offer);
  form.set('session', JSON.stringify(makeSession(voice, model)));
  let response;
  try {
    response = await fetchImpl('https://api.openai.com/v1/realtime/calls', {
      method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${apiKey}` }, body: form,
      signal: AbortSignal.any([signal ?? new AbortController().signal, AbortSignal.timeout(25000)])
    });
  } catch (error) {
    if (signal?.aborted) throw new Error('连接已取消。');
    throw new Error('语音服务连接失败或超时，请检查网络后重试。');
  }
  if (!response.ok) {
    if (response.status === 401) throw new Error('API 密钥无效或已过期，请在本机重新配置。');
    if (response.status === 403) throw new Error('API 账户或当前地区没有此语音服务的访问权限。');
    if (response.status === 429) throw new Error('API 额度不足或请求受限，请检查账户限额。');
    throw new Error(`语音服务拒绝了连接（HTTP ${response.status}），请检查模型权限或稍后重试。`);
  }
  const answer = await response.text();
  if (!answer.startsWith('v=0') || answer.length > 256 * 1024) throw new Error('语音服务返回的连接数据无效。');
  return answer;
}
