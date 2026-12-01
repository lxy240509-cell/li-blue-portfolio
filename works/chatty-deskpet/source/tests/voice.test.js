import test from 'node:test';
import assert from 'node:assert/strict';
import { VoiceController } from '../renderer/voice.js';
class Track extends EventTarget { stopped = false; stop() { this.stopped = true; } }
class Channel extends EventTarget { readyState = 'connecting'; close() { this.readyState = 'closed'; this.dispatchEvent(new Event('close')); } }
class Peer extends EventTarget {
  connectionState = 'new'; dc = new Channel(); closed = false;
  addTrack() {} createDataChannel() { return this.dc; }
  async createOffer() { return { type: 'offer', sdp: 'v=0\nm=audio' }; }
  async setLocalDescription(value) { this.localDescription = value; }
  async setRemoteDescription(value) { this.remoteDescription = value; }
  close() { this.closed = true; this.connectionState = 'closed'; this.dispatchEvent(new Event('connectionstatechange')); }
}
function fixture(overrides = {}) {
  const track = new Track(), pc = new Peer(), stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const calls = [], states = [], errors = [];
  const bridge = { armMicrophone: async kind => calls.push(['arm', kind]), createCall: async () => { calls.push(['call']); return 'v=0\nanswer'; }, releaseMicrophone: async () => calls.push(['release']) };
  const audio = { pause() { this.paused = true; }, srcObject: null, play: async () => {} };
  const deps = { getMedia: async () => { calls.push(['media']); return stream; }, createPeer: () => pc, createContext: () => { throw new Error('No audio context in unit tests'); }, ...overrides };
  const voice = new VoiceController({ bridge, audio, deps, onState: state => states.push(state), onError: error => errors.push(error) });
  return { voice, bridge, track, pc, audio, calls, states, errors, stream };
}
test('initialization does not open a microphone or contact a service', () => {
  const f = fixture(); assert.deepEqual(f.calls, []); assert.equal(f.voice.active, false);
});
test('local test never creates an API call and stop releases all resources', async () => {
  const f = fixture(); await f.voice.start('local');
  assert.equal(f.voice.active, true); assert.ok(!f.calls.some(c => c[0] === 'call'));
  await f.voice.stop(); assert.equal(f.track.stopped, true); assert.equal(f.voice.active, false); assert.equal(f.audio.srcObject, null); assert.ok(f.calls.some(c => c[0] === 'release'));
});
test('repeated start is ignored and double stop is safe', async () => {
  const f = fixture(); await f.voice.start('local'); await f.voice.start('local'); await f.voice.stop(); await f.voice.stop();
  assert.equal(f.calls.filter(c => c[0] === 'media').length, 1);
  assert.equal(f.calls.filter(c => c[0] === 'release').length, 1);
});
test('late microphone permission after cancellation stops its tracks', async () => {
  let resolveMedia;
  const f = fixture({ getMedia: () => new Promise(resolve => { resolveMedia = resolve; }) });
  const starting = f.voice.start('local');
  while (!resolveMedia) await new Promise(resolve => setImmediate(resolve));
  await f.voice.stop(); resolveMedia(f.stream); await starting;
  assert.equal(f.track.stopped, true); assert.equal(f.voice.active, false);
});
test('API exchange failure closes microphone, peer and channel', async () => {
  const f = fixture(); f.bridge.createCall = async () => { throw new Error('offline'); };
  await f.voice.start('realtime'); await f.voice.release;
  assert.equal(f.voice.active, false); assert.equal(f.track.stopped, true); assert.equal(f.pc.closed, true); assert.deepEqual(f.errors, ['offline']);
});
test('live status waits for actual peer, channel and server session evidence', async () => {
  const f = fixture(); await f.voice.start('realtime');
  assert.equal(f.states.at(-1), 'connecting');
  f.pc.connectionState = 'connected'; f.pc.dispatchEvent(new Event('connectionstatechange'));
  f.pc.dc.readyState = 'open'; f.pc.dc.dispatchEvent(new Event('open'));
  assert.equal(f.states.at(-1), 'connecting');
  f.pc.dc.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'session.created' }) }));
  assert.equal(f.states.at(-1), 'listening'); await f.voice.stop();
});
test('microphone refusal cleans up and produces a useful message', async () => {
  const f = fixture({ getMedia: async () => { const error = new Error('denied'); error.name = 'NotAllowedError'; throw error; } });
  await f.voice.start('local'); await f.voice.release;
  assert.equal(f.voice.active, false); assert.match(f.errors[0], /未获允许/);
});
