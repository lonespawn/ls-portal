// Pairing codes for the phone link: a connection offer or answer, compressed into a short text code. Shared by the app and the web client.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.Pairing = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const PREFIX = 'LS1.';
  const b64u = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64u = (t) => { const s = atob(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4)); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  const run = async (stream, input) => new Uint8Array(await new Response(new Blob([input]).stream().pipeThrough(stream)).arrayBuffer());
  const pack = async (obj) => PREFIX + b64u(await run(new CompressionStream('deflate-raw'), JSON.stringify(obj)));
  const unpack = async (code) => {
    const c = String(code || '').trim().replace(/\s+/g, '');
    const m = c.match(/LS1\.([A-Za-z0-9_-]+)/); if (!m) throw new Error('That is not a pairing code. It starts with LS1.');
    try { return JSON.parse(new TextDecoder().decode(await run(new DecompressionStream('deflate-raw'), unb64u(m[1])))); } catch { throw new Error('The code is damaged or incomplete. Copy it again in full.'); }
  };
  const fromHash = (hash) => { const p = new URLSearchParams(String(hash || '').replace(/^#/, '')); return { offer: p.get('o') || '', token: p.get('t') || '', answer: p.get('a') || '' }; };
  // A data-channel-only session description boils down to a few fields. Sending only those keeps the QR code small.
  const squeeze = (sdp) => { const g = (re) => (String(sdp).match(re) || [])[1] || ''; return { u: g(/a=ice-ufrag:(\S+)/), p: g(/a=ice-pwd:(\S+)/), f: g(/a=fingerprint:sha-256 (\S+)/).replace(/:/g, ''), s: g(/a=setup:(\S+)/), c: [...String(sdp).matchAll(/a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/g)].map((m) => m[1] + ':' + m[2]) }; };
  const inflateSdp = (o) => {
    if (!o.u || !o.p || !o.f) throw new Error('The code does not hold a valid connection.');
    const fp = o.f.toUpperCase().replace(/(..)(?!$)/g, '$1:'), id = Math.floor(Math.random() * 1e15) + 1e15;
    const cands = (o.c || []).map((hp, i) => { const k = hp.lastIndexOf(':'); return `a=candidate:${i + 1} 1 udp ${2113937151 - i * 256} ${hp.slice(0, k)} ${hp.slice(k + 1)} typ host generation 0`; });
    return ['v=0', `o=- ${id} 2 IN IP4 127.0.0.1`, 's=-', 't=0 0', 'a=group:BUNDLE 0', 'a=msid-semantic: WMS', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0', `a=ice-ufrag:${o.u}`, `a=ice-pwd:${o.p}`, `a=fingerprint:sha-256 ${fp}`, `a=setup:${o.s || 'actpass'}`, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144', ...cands, ''].join('\r\n');
  };
  return { PREFIX, pack, unpack, fromHash, squeeze, inflateSdp };
});
