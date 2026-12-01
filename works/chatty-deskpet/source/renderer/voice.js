export class VoiceController {
  constructor({ bridge, audio, onState = () => {}, onLevel = () => {}, onCaption = () => {}, onError = () => {}, deps = {} }) {
    Object.assign(this, { bridge, audio, onState, onLevel, onCaption, onError });
    this.deps = {
      getMedia: () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false }),
      createPeer: () => new RTCPeerConnection(), createContext: () => new AudioContext(),
      ...deps
    };
    this.session = null; this.release = Promise.resolve();
  }
  get active() { return Boolean(this.session); }
  get kind() { return this.session?.kind ?? null; }
  current(s) { return this.session === s && s.active; }
  async start(kind) {
    if (this.active) return false;
    if (!['local', 'realtime'].includes(kind)) throw new Error('Invalid voice mode');
    const s = { kind, active: true, stream: null, pc: null, dc: null, context: null, meters: [], timers: [], remoteAudio: false, ready: false, transcript: '' };
    this.session = s;
    this.onState('connecting', kind === 'local' ? '正在请求本机麦克风权限…' : '正在连接实时语音…');
    try {
      try { s.context = this.deps.createContext(); await s.context.resume(); } catch { /* Audio metering is optional; audio playback still works. */ }
      await this.release;
      if (!this.current(s)) return false;
      await this.bridge.armMicrophone(kind);
      if (!this.current(s)) return false;
      const deadline = setTimeout(() => { if (this.current(s) && !s.ready) this.fail(s, '连接超时，麦克风已关闭。请检查权限或网络。'); }, 35000);
      s.timers.push(deadline);
      s.stream = await this.deps.getMedia();
      if (!this.current(s)) { this.cleanup(s); return false; }
      for (const track of s.stream.getTracks()) track.addEventListener?.('ended', () => { if (this.current(s)) this.fail(s, '麦克风已断开。'); });
      this.meter(s, s.stream, 'input');
      s.timers.push(setTimeout(() => { if (this.current(s)) this.stop('已到 15 分钟上限，语音已结束。需要时可重新开始。'); }, 15 * 60 * 1000));
      if (kind === 'local') {
        s.ready = true; clearTimeout(deadline);
        this.onState('listening', '本机麦克风测试：声音只用于驱动波形，不发送、不录音，也不会生成回答。');
        return true;
      }
      const pc = this.deps.createPeer(); s.pc = pc;
      pc.addEventListener('track', event => {
        if (!this.current(s)) return;
        const stream = event.streams?.[0] || new MediaStream([event.track]);
        this.audio.srcObject = stream;
        this.audio.play().catch(() => { if (this.current(s)) this.fail(s, '音频播放被阻止，连接已结束。请重新点击开始。'); });
        this.meter(s, stream, 'output');
      });
      pc.addEventListener('connectionstatechange', () => {
        if (!this.current(s)) return;
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.fail(s, '语音连接已断开，麦克风已关闭。');
        if (pc.connectionState === 'disconnected') {
          s.timers.push(setTimeout(() => { if (this.current(s) && pc.connectionState === 'disconnected') this.fail(s, '网络中断，语音已结束。'); }, 4000));
        }
        this.maybeReady(s, deadline);
      });
      s.stream.getAudioTracks().forEach(track => pc.addTrack(track, s.stream));
      s.dc = pc.createDataChannel('oai-events');
      s.dc.addEventListener('open', () => this.maybeReady(s, deadline));
      s.dc.addEventListener('close', () => { if (this.current(s)) this.fail(s, '语音事件通道已关闭，麦克风已关闭。'); });
      s.dc.addEventListener('message', event => {
        if (!this.current(s)) return;
        let data;
        try { data = JSON.parse(event.data); } catch { return; }
        this.handleEvent(s, data, deadline);
      });
      const offer = await pc.createOffer();
      if (!this.current(s)) return false;
      await pc.setLocalDescription(offer);
      if (!this.current(s)) return false;
      const answer = await this.bridge.createCall(pc.localDescription.sdp);
      if (!this.current(s)) return false;
      await pc.setRemoteDescription({ type: 'answer', sdp: answer });
      return true;
    } catch (error) {
      if (!this.current(s)) { this.cleanup(s); return false; }
      const message = error.name === 'NotAllowedError' ? '麦克风未获允许。请在系统隐私设置中允许后重试。'
        : error.name === 'NotFoundError' ? '没有找到可用的麦克风。'
        : error.name === 'NotReadableError' ? '麦克风无法打开，可能被其他应用占用。'
        : String(error.message || '语音连接失败。').replace(/^Error invoking remote method '[^']+': Error: /, '');
      this.fail(s, message);
      return false;
    }
  }
  maybeReady(s, deadline) {
    if (!this.current(s) || s.ready || !s.serverSession || s.pc?.connectionState !== 'connected' || s.dc?.readyState !== 'open') return;
    s.ready = true; clearTimeout(deadline);
    this.onState('listening', '实时语音已连接，可以开始说话。你也可以在我说话时打断我。');
  }
  handleEvent(s, event, deadline) {
    if (event.type === 'session.created' || event.type === 'session.updated') {
      s.serverSession = true; this.maybeReady(s, deadline);
    } else if (event.type === 'error') {
      this.fail(s, '语音服务返回错误，连接已结束。请检查 API 权限与用量。');
    } else if (event.type === 'input_audio_buffer.speech_started') {
      s.remoteAudio = false;
      this.onState('listening', '我在听…');
    } else if (event.type === 'input_audio_buffer.speech_stopped') {
      this.onState('thinking', '正在组织回答…');
    } else if (event.type === 'response.created') {
      s.transcript = ''; this.onState('thinking', '正在组织回答…');
    } else if (event.type === 'output_audio_buffer.started') {
      s.remoteAudio = true; this.onState('speaking');
    } else if (event.type === 'output_audio_buffer.stopped' || event.type === 'output_audio_buffer.cleared') {
      s.remoteAudio = false; this.onState('listening');
    } else if (event.type === 'response.output_audio_transcript.delta') {
      s.transcript = (s.transcript + (typeof event.delta === 'string' ? event.delta : '')).slice(-2000);
      this.onCaption(s.transcript);
    } else if (event.type === 'response.done' && event.response?.status === 'failed') {
      this.fail(s, '这一轮语音生成失败，已结束连接。');
    }
  }
  meter(s, stream, kind) {
    if (!s.context || s.context.state === 'closed') return;
    try {
      const source = s.context.createMediaStreamSource(stream), analyser = s.context.createAnalyser(), silent = s.context.createGain();
      analyser.fftSize = 256; silent.gain.value = 0;
      source.connect(analyser); analyser.connect(silent); silent.connect(s.context.destination);
      s.meters.push(source, analyser, silent);
      const values = new Uint8Array(analyser.fftSize);
      const timer = setInterval(() => {
        if (!this.current(s)) return;
        if (s.kind === 'realtime' && ((kind === 'output') !== s.remoteAudio)) return;
        analyser.getByteTimeDomainData(values);
        let sum = 0; for (const value of values) sum += ((value - 128) / 128) ** 2;
        this.onLevel(Math.min(1, Math.sqrt(sum / values.length) * 5));
      }, 60);
      s.timers.push(timer);
    } catch { /* No metering is better than manufacturing an audio level. */ }
  }
  cleanup(s) {
    s.active = false;
    s.timers.forEach(timer => { clearTimeout(timer); clearInterval(timer); });
    s.stream?.getTracks().forEach(track => track.stop());
    s.dc?.close(); s.pc?.close();
    s.meters.forEach(node => { try { node.disconnect(); } catch {} });
    if (s.context?.state !== 'closed') s.context?.close().catch(() => {});
  }
  stop(message = '语音已结束，麦克风已关闭。') {
    const s = this.session;
    if (!s) return this.release;
    this.session = null;
    this.cleanup(s);
    this.audio.pause(); this.audio.srcObject = null;
    this.onLevel(0); this.onState('idle', message);
    this.release = this.release.catch(() => {}).then(() => this.bridge.releaseMicrophone()).catch(() => {});
    return this.release;
  }
  fail(s, message) {
    if (!this.current(s)) return;
    this.stop('语音已结束，麦克风已关闭。');
    this.onError(message);
  }
}
