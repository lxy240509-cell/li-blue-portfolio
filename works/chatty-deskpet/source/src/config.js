export const VOICES = Object.freeze(['marin', 'coral', 'shimmer', 'cedar']);
export const MODES = Object.freeze(['compact', 'stage', 'fullscreen']);
export const DEFAULT_SETTINGS = Object.freeze({ mode: 'stage', pin: false, motion: true, voice: 'marin', volume: 0.8 });
export const DEFAULT_MODEL = 'gpt-realtime-2.1';
export const MAX_SDP_LENGTH = 128 * 1024;
export const SESSION_LIMIT_MS = 15 * 60 * 1000;

// This is a separate local companion, not an authenticated instance of the user's dot.
export const VOICE_INSTRUCTIONS = `你是 Chatty，一个温柔、自然、活泼的 AI 桌面陪伴角色。
默认说简体中文，用自然的口语回答，通常一到三句话；用户说英语时可以用英语。
声音温暖明亮，语速舒适，避免刻意拖长、装腔或机械播报。正事认真清楚。
不假装是真人，不声称有身体、看到屏幕或控制电脑。此版本没有工具，没有对话历史以外的记忆。
不要假装与 ChatGPT 中的 dot 共享记忆或任务。用户询问身份时说明你是独立的 AI 语音角色。
听不清时简短询问，不臆测未听清的内容。`;

export function sanitizeSettings(input = {}) {
  const safe = { ...DEFAULT_SETTINGS };
  if (MODES.includes(input.mode)) safe.mode = input.mode;
  if (VOICES.includes(input.voice)) safe.voice = input.voice;
  if (typeof input.pin === 'boolean') safe.pin = input.pin;
  if (typeof input.motion === 'boolean') safe.motion = input.motion;
  if (typeof input.volume === 'number' && Number.isFinite(input.volume)) safe.volume = Math.min(1, Math.max(0, input.volume));
  return safe;
}

export function validateOffer(offer) {
  if (typeof offer !== 'string' || !offer.startsWith('v=0') || offer.length > MAX_SDP_LENGTH || !offer.includes('m=audio')) {
    throw new Error('无效的语音连接请求。');
  }
  return offer;
}

export function makeSession(voice, model = DEFAULT_MODEL) {
  if (!VOICES.includes(voice)) throw new Error('不支持这个音色。');
  if (typeof model !== 'string' || !/^gpt-realtime[-.\w]*$/.test(model) || model.length > 80) throw new Error('模型名称无效。');
  return {
    type: 'realtime', model, instructions: VOICE_INSTRUCTIONS,
    output_modalities: ['audio'], max_output_tokens: 1024,
    audio: {
      input: { noise_reduction: { type: 'near_field' }, turn_detection: { type: 'server_vad', threshold: 0.5, prefix_padding_ms: 300, silence_duration_ms: 600, create_response: true, interrupt_response: true } },
      output: { voice, speed: 0.95 }
    }
  };
}

export function windowBounds(mode, workArea) {
  const w = Math.min(mode === 'compact' ? 400 : 1120, workArea.width);
  const h = Math.min(mode === 'compact' ? 650 : 800, workArea.height);
  const gap = mode === 'compact' ? 16 : 0;
  return {
    width: w, height: h,
    x: Math.round(mode === 'compact' ? workArea.x + workArea.width - w - Math.min(gap, workArea.width - w) : workArea.x + (workArea.width - w) / 2),
    y: Math.round(mode === 'compact' ? workArea.y + workArea.height - h - Math.min(gap, workArea.height - h) : workArea.y + (workArea.height - h) / 2)
  };
}
