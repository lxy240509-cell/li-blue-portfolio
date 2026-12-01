import { VoiceController } from './voice.js';
import { PortraitMotion } from './motion.js';

const $ = id => document.getElementById(id);
const defaults = { mode: 'stage', pin: false, motion: true, voice: 'marin', volume: .8 };
// Browser preview deliberately offers no API connection and no microphone acquisition.
const bridge = window.companion || {
  native: false, getConfig: async () => ({ settings: defaults, configured: false, model: 'gpt-realtime-2.1' }),
  saveSettings: async value => value, setMode: async value => value, minimize: async () => {}, quit: async () => {},
  armMicrophone: async () => { throw new Error('浏览器外观预览不启用麦克风，请运行桌面应用。'); },
  createCall: async () => { throw new Error('仅桌面应用支持实时语音。'); }, releaseMicrophone: async () => {},
  onMode: () => {}, onPrivacyStop: () => {}
};
const motion = new PortraitMotion($('portrait-motion'), document.querySelector('.sound-meter'));
const audio = $('remote-audio');
let config, settings = { ...defaults }, state = 'idle', demoTimer, demoMeter, clockTimer, clockStart = 0, modeBusy = false;
const stateNames = { idle: '安静陪伴', connecting: '连接中', listening: '正在倾听', thinking: '想一想', speaking: '轻声回应' };
const demoCaptions = { listening: '倾听动作演示：轻轻侧过头，留一点空间听你说。这里没有打开麦克风。', thinking: '思考动作演示：停一小会儿，再认真回应。这是离线动画，不是模型正在思考。', speaking: '回应动作演示：随示例节奏轻轻摆动。没有语音播放，也没有连接 AI。' };
function showError(message) { $('error').textContent = message; $('error').hidden = false; }
function clearError() { $('error').hidden = true; $('error').textContent = ''; }
function setState(next, caption) {
  state = next; document.body.dataset.state = next; motion.setState(next);
  $('state-label').textContent = stateNames[next] || '安静陪伴';
  if (caption !== undefined) $('caption').textContent = caption;
  renderStatus();
}
const voice = new VoiceController({
  bridge, audio, onState: setState, onLevel: value => motion.setLevel(value),
  onCaption: text => { $('caption').textContent = text; }, onError: showError
});
function renderStatus() {
  const active = voice.active, kind = voice.kind;
  $('connect').disabled = active || !config;
  $('local-mic').disabled = active || !config;
  $('stop').disabled = !active && !demoTimer;
  $('voice').disabled = active;
  document.querySelectorAll('[data-demo]').forEach(button => { button.disabled = active; button.classList.toggle('active', Boolean(demoTimer) && button.dataset.demo === state); });
  $('connection-label').textContent = active ? kind === 'local' ? '本机听音测试 · 不联网' : state === 'connecting' ? '实时语音 · 正在连接' : '实时语音 · 已连接 OpenAI' : '离线陪伴 · 不使用麦克风';
  $('privacy-label').textContent = active ? state === 'connecting' ? '正在申请 / 连接麦克风' : kind === 'local' ? '麦克风开启 · 仅本机' : '麦克风开启 · 音频传至 OpenAI' : '麦克风已关闭';
  $('timer').textContent = active ? '00:00' : demoTimer ? 'DEMO' : 'OFFLINE';
  if (active && !clockTimer) {
    clockStart = Date.now();
    clockTimer = setInterval(() => { const sec = Math.floor((Date.now() - clockStart) / 1000); $('timer').textContent = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`; }, 1000);
  } else if (!active && clockTimer) { clearInterval(clockTimer); clockTimer = null; }
}
function stopDemo() { clearTimeout(demoTimer); clearInterval(demoMeter); demoTimer = null; demoMeter = null; motion.setLevel(0); }
function startDemo(which) {
  if (voice.active) return;
  stopDemo(); clearError();
  demoTimer = setTimeout(() => { stopDemo(); setState('idle', '动作预览结束了。我会安静地待在这里。'); }, 7000);
  if (which === 'speaking' || which === 'listening') demoMeter = setInterval(() => motion.setLevel((Math.sin(performance.now() / 175) * .25 + .4) * (which === 'speaking' ? 1 : .5)), 80);
  setState(which, demoCaptions[which]);
}
async function switchMode(mode) {
  if (modeBusy) return;
  modeBusy = true;
  try { settings.mode = await bridge.setMode(mode); document.body.dataset.mode = settings.mode; }
  catch { showError('窗口模式切换失败，请重试。'); }
  finally { modeBusy = false; }
}
async function savePreferences() {
  try { settings = await bridge.saveSettings(settings); }
  catch { showError('偏好暂时无法保存，本次仍可继续使用。'); }
}
function stopEverything() { stopDemo(); if (voice.active) voice.stop(); else setState('idle', '现在安静陪伴。麦克风已关闭。'); }
function openSettings() { if (!$('settings-dialog').open) $('settings-dialog').showModal(); }

document.querySelectorAll('[data-demo]').forEach(button => button.addEventListener('click', () => startDemo(button.dataset.demo)));
$('idle').addEventListener('click', stopEverything);
$('stop').addEventListener('click', stopEverything);
$('connect').addEventListener('click', async () => {
  clearError();
  if (!bridge.native || !config.configured || !$('consent').checked) { openSettings(); return; }
  stopDemo(); await voice.start('realtime'); renderStatus();
});
$('local-mic').addEventListener('click', async () => { stopDemo(); clearError(); await voice.start('local'); renderStatus(); });
$('settings-open').addEventListener('click', openSettings);
$('settings-close').addEventListener('click', () => $('settings-dialog').close());
$('settings-done').addEventListener('click', async () => { await savePreferences(); $('settings-dialog').close(); });
$('voice').addEventListener('change', () => { settings.voice = $('voice').value; });
$('volume').addEventListener('input', () => { settings.volume = Number($('volume').value) / 100; audio.volume = settings.volume; $('volume-value').textContent = `${$('volume').value}%`; });
$('volume').addEventListener('change', savePreferences);
$('motion').addEventListener('change', () => { settings.motion = $('motion').checked; motion.enabled = settings.motion; savePreferences(); });
$('pin').addEventListener('click', async () => { settings.pin = !settings.pin; $('pin').setAttribute('aria-pressed', String(settings.pin)); await savePreferences(); });
$('compact').addEventListener('click', () => switchMode('compact'));
$('expand').addEventListener('click', () => switchMode('stage'));
$('fullscreen').addEventListener('click', () => switchMode(settings.mode === 'fullscreen' ? 'stage' : 'fullscreen'));
$('minimize').addEventListener('click', async () => { stopEverything(); await bridge.minimize(); });
$('quit').addEventListener('click', async () => { stopEverything(); await bridge.quit(); });
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  event.preventDefault(); stopEverything();
  if ($('settings-dialog').open) $('settings-dialog').close();
  if (settings.mode === 'fullscreen') switchMode('stage');
});
document.addEventListener('pointermove', event => motion.point((event.clientX / innerWidth - .5) * 2));
document.addEventListener('pointerleave', () => motion.point(0));
window.addEventListener('pagehide', () => { stopDemo(); voice.stop(); motion.destroy(); });
bridge.onMode(mode => { settings.mode = mode; document.body.dataset.mode = mode; });
bridge.onPrivacyStop(reason => {
  const text = reason === 'limit' ? '已到 15 分钟上限，语音已结束。' : '应用暂停或窗口已收起，语音已结束。';
  stopDemo(); voice.stop(text); renderStatus();
});
async function initialize() {
  try {
    config = await bridge.getConfig(); settings = { ...defaults, ...config.settings };
    document.body.classList.toggle('native', bridge.native);
    document.body.dataset.mode = settings.mode;
    $('pin').setAttribute('aria-pressed', String(settings.pin));
    $('voice').value = settings.voice; $('motion').checked = settings.motion; motion.enabled = settings.motion;
    $('volume').value = Math.round(settings.volume * 100); $('volume-value').textContent = `${$('volume').value}%`; audio.volume = settings.volume;
    $('api-label').textContent = config.configured ? '本机 API 密钥已配置，尚未连接' : '尚未配置 API 密钥 · 目前完全离线';
    $('model-label').textContent = `连接模型：${config.model}`;
    if (!bridge.native) { $('surface-note').textContent = '浏览器外观预览 · 桌面功能须 npm start'; $('local-mic').textContent = '麦克风功能需运行桌面应用'; }
    renderStatus();
  } catch { showError('无法读取本机配置，请重启应用。'); }
}
initialize();
