// LS AI Studio remote chat. Static page: talks to your own computer, never to a server of ours. Two transports:
//  - "direct": the page was opened from the computer's own address (http://192.168.x.x:port/#t=...) and uses plain HTTP on your network.
//  - "peer":   the page is hosted anywhere (for example GitHub Pages) and pairs with a code. Messages travel peer to peer over WebRTC.
(() => {
  'use strict';
  const P = window.Pairing, QR = window.QR, $app = document.getElementById('app');
  const h = (tag, a, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(a || {})) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat(Infinity)) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(c)); } return e; };
  const store = { get: (k, d) => { try { const v = localStorage.getItem('lsr_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('lsr_' + k, JSON.stringify(v)); } catch { /* storage may be blocked */ } } };
  const S = Object.assign({ theme: 'auto', fs: 16, system: '', temperature: 0.7, max_tokens: 1024, top_p: 0.95, keep: true }, store.get('settings', {}));
  const saveS = () => store.set('settings', S);
  const applyTheme = () => { document.documentElement.dataset.theme = S.theme; document.documentElement.style.setProperty('--fs', S.fs + 'px'); };
  applyTheme();

  /* ---------- markdown-lite (escapes everything first) ---------- */
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const md = (src) => {
    const parts = String(src).split(/```/); let out = '';
    parts.forEach((p, i) => {
      if (i % 2) { out += '<pre><code>' + esc(p.replace(/^[^\n]*\n/, '')) + '</code></pre>'; return; }
      let t = esc(p).replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<i>$2</i>');
      t = t.replace(/^(#{1,4}) (.*)$/gm, (_, a, b) => `<b>${b}</b>`);
      const lines = t.split('\n'); let html = '', list = '';
      const close = () => { if (list) { html += `</${list}>`; list = ''; } };
      for (const l of lines) { const ul = l.match(/^\s*[-*•] (.*)/), ol = l.match(/^\s*\d+[.)] (.*)/); if (ul || ol) { const k = ul ? 'ul' : 'ol'; if (list !== k) { close(); html += `<${k}>`; list = k; } html += `<li>${(ul || ol)[1]}</li>`; } else { close(); html += l.trim() ? `<p>${l}</p>` : ''; } }
      close(); out += html;
    });
    return out;
  };

  /* ---------- transports ---------- */
  let onPush = () => {};
  let T = null; // { kind, info(), chat(body, onDelta) -> {abort, done}, close() }
  const direct = (token) => {
    const call = (route, body, signal) => fetch('/api/' + route, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body || {}), signal });
    return { kind: 'direct', close() {},
      async call(type, body) { const r = await call('op', { type, body: body || {} }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); if (j.error) throw new Error(j.error); return j.data; },
      async info() { const r = await call('ping'); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); if (j.error) throw new Error(j.error); return j.info; },
      chat(body, onDelta, t) {
        const ac = new AbortController();
        const done = (async () => {
          const r = await call('chat', Object.assign({ _t: t }, body), ac.signal); if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'HTTP ' + r.status); }
          const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
          for (;;) { const { done: d, value } = await rd.read(); if (d) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (!line.trim()) continue; const m = JSON.parse(line); if (m.error) throw new Error(m.error); if (m.delta) onDelta(m.delta); } }
        })();
        return { abort: () => ac.abort(), done };
      } };
  };
  const peer = (pc, ch) => {
    const waits = new Map(); let n = 0;
    ch.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.push) return onPush(m); const w = waits.get(m.id); if (w) w(m); };
    const send = (type, body, onMsg) => { const id = 'r' + ++n; waits.set(id, onMsg); ch.send(JSON.stringify({ id, type, body })); return id; };
    return { kind: 'peer', close() { try { ch.close(); pc.close(); } catch { /* ignore */ } },
      call(type, body) { return new Promise((res, rej) => { let id; const t = setTimeout(() => { waits.delete(id); rej(new Error('No answer from the computer.')); }, 45000); id = send(type, body || {}, (m) => { clearTimeout(t); waits.delete(id); m.error ? rej(new Error(m.error)) : res(m.data); }); }); },
      info() { return new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('No answer from the computer.')), 8000); send('info', {}, (m) => { clearTimeout(t); m.error ? rej(new Error(m.error)) : res(m.info); }); }); },
      chat(body, onDelta, t) { let id, res, rej; const done = new Promise((a, b) => { res = a; rej = b; }); id = send(t || 'chat', body, (m) => { if (m.error) { waits.delete(id); rej(new Error(m.error)); } else if (m.done) { waits.delete(id); res(); } else if (m.delta) onDelta(m.delta); }); return { abort: () => { try { ch.send(JSON.stringify({ id, type: 'stop', body: {} })); } catch { /* ignore */ } }, done }; } };
  };

  /* ---------- connect screens ---------- */
  const gathered = (pc) => new Promise((res) => { if (pc.iceGatheringState === 'complete') return res(); const t = setTimeout(res, 3500); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } }); });
  const screen = (...k) => { $app.replaceChildren(h('div', { class: 'center' }, ...k)); };
  const L = () => window.LS_LINKS || {};
  const site = (on) => h('header', { class: 'site' }, h('a', { class: 'logo', href: 'index.html' }, h('img', { src: 'logo.png', alt: '' }), h('div', {}, 'LS Portal', h('small', {}, 'for LS AI Studio'))), h('nav', {}, h('a', { class: on === 'portal' ? 'on' : '', href: 'index.html' }, 'Portal'), h('a', { href: 'releases.html' }, 'Downloads'), h('a', { href: L().app || '#', target: '_blank', rel: 'noopener' }, 'GitHub'), window.LS_THEME ? LS_THEME.button() : null));
  const head = () => h('div', {}, site('portal'), h('div', { class: 'hero' }, h('span', { class: 'pill' }, h('i'), 'Private by design: no account, no cloud'), h('h1', {}, 'Your computer\'s AI,', h('br'), h('span', { class: 'grad' }, 'on every device you own.')), h('p', {}, 'Pair a phone, tablet or laptop with LS AI Studio and use your models, notes, search and Workspace from anywhere on your network.')));
  const ICON = { chat: '<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/></svg>', notes: '<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/></svg>', work: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 012-2h2a2 2 0 012 2v2M3 13h18"/></svg>', search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>', net: '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M12 7.5v4M12 11.5l-5.5 5.5M12 11.5l5.5 5.5"/></svg>' };
  async function pairFromCode(code) {
    const o = await P.unpack(code); if (o.t !== 'o') throw new Error('That is a reply code. Paste the pairing code shown in LS AI Studio on the computer.');
    const pc = new RTCPeerConnection({ iceServers: [] }); let ch;
    const opened = new Promise((res) => { pc.ondatachannel = (e) => { ch = e.channel; ch.onopen = () => res(); if (ch.readyState === 'open') res(); }; });
    await pc.setRemoteDescription({ type: 'offer', sdp: P.inflateSdp(o) }); await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc);
    const reply = await P.pack(Object.assign({ v: 1, t: 'a' }, P.squeeze(pc.localDescription.sdp)));
    const hosts = (o.h || []).filter((x) => /^[\d.]+:\d+$/.test(x));
    const status = h('p', { class: 'dim' }, 'Waiting for the computer…');
    let qr = ''; try { qr = QR.svg(reply, { ecc: 'M' }); } catch { /* optional */ }
    screen(head(), h('div', { class: 'card' }, h('h2', {}, 'Almost there'), h('p', {}, 'Send this reply to the computer. Easiest: press the button.'),
      hosts.map((hp) => h('button', { class: 'btn primary', style: 'margin:4px 6px 4px 0', onclick: () => { const w = window.open(`http://${hp}/pair#t=${encodeURIComponent(o.k)}&a=${encodeURIComponent(reply)}`, '_blank'); if (!w) status.textContent = 'Your browser blocked the pop-up. Allow it, or copy the reply code instead.'; } }, hosts.length > 1 ? 'Send to computer (' + hp.split(':')[0] + ')' : 'Send to computer')),
      h('p', { class: 'dim' }, 'Or copy the reply code and paste it into the "Reply code" box in LS AI Studio:'), h('textarea', { rows: 3, readonly: true, class: 'mono', onfocus: (e) => e.target.select() }, reply),
      h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'btn', onclick: () => { navigator.clipboard && navigator.clipboard.writeText(reply); status.textContent = 'Copied. Paste it on the computer.'; } }, 'Copy reply code')),
      qr ? h('details', { style: 'margin-top:10px' }, h('summary', { class: 'dim' }, 'Show as QR code'), h('div', { class: 'qrimg', html: qr, style: 'margin-top:8px' })) : null, status));
    await Promise.race([opened, new Promise((_, rej) => setTimeout(() => rej(new Error('Timed out. Make sure both devices are on the same Wi-Fi or hotspot, then start pairing again.')), 120000))]);
    T = peer(pc, ch); ch.onclose = () => { if (T && T.kind === 'peer') { T = null; ended('The computer ended the session.'); } };
    history.replaceState(null, '', location.pathname); hello().then(startApp);
  }
  function connectScreen(msg) {
    const box = h('textarea', { rows: 4, placeholder: 'Paste the pairing code here (starts with LS1.)', class: 'mono' }), err = h('p', { class: 'err' }, msg || '');
    const go = async () => { err.textContent = ''; try { const v = box.value; const m = v.match(/[#&?]o=([^&\s]+)/); await pairFromCode(m ? decodeURIComponent(m[1]) : v); } catch (e) { connectScreen(String(e.message || e)); } };
    screen(head(), h('div', { class: 'card' }, h('h2', {}, 'Connect to your computer'), h('ol', { class: 'steps' }, h('li', {}, 'On the computer, open LS AI Studio and go to Phone link.'), h('li', {}, 'Press "Add a device". Scan the QR code with this device\'s camera, or paste the code below.'), h('li', {}, 'Send the reply code back (one tap), and you are connected.')), box, err,
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: go }, 'Connect'), 'BarcodeDetector' in window ? h('button', { class: 'btn', onclick: scan }, 'Scan QR code') : null)),
      h('div', { class: 'feat' }, h('div', {}, h('b', {}, 'Chat'), 'Your own models, streamed live.'), h('div', {}, h('b', {}, 'Notes'), 'Read and bring any note into a chat.'), h('div', {}, h('b', {}, 'Workspace'), 'Run your study and work tools.'), h('div', {}, h('b', {}, 'Network'), 'Several devices, one shared space.')),
      h('div', { class: 'foot' }, h('a', { href: 'releases.html' }, 'Download LS AI Studio'), h('span', {}, '·'), h('a', { href: L().app || '#', target: '_blank', rel: 'noopener' }, 'Source on GitHub'), h('span', {}, '·'), h('a', { href: 'https://github.com/lonespawn', target: '_blank', rel: 'noopener' }, 'Made by LoneSpawn'), h('span', {}, '·'), h('span', {}, 'MIT licensed. Sessions are temporary; nothing is stored on a server.')));
  }
  async function scan() {
    let stream; const video = h('video', { autoplay: true, playsinline: true, muted: true, style: 'width:100%;border-radius:12px' }), msg = h('p', { class: 'dim' }, 'Point the camera at the QR code on the computer.'); screen(head(), video, msg, h('button', { class: 'btn', onclick: () => { stop(); connectScreen(); } }, 'Cancel'));
    const stop = () => { stream && stream.getTracks().forEach((t) => t.stop()); }; let alive = true;
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); video.srcObject = stream; const det = new BarcodeDetector({ formats: ['qr_code'] });
      while (alive) { await new Promise((r) => setTimeout(r, 300)); const codes = await det.detect(video).catch(() => []); if (codes.length) { const v = codes[0].rawValue, m = v.match(/[#&?]o=([^&\s]+)/); stop(); alive = false; try { await pairFromCode(m ? decodeURIComponent(m[1]) : v); } catch (e) { connectScreen(String(e.message || e)); } } } }
    catch (e) { stop(); connectScreen('The camera is not available (' + (e.message || e) + '). Paste the code instead.'); }
  }
  function ended(why) { screen(head(), h('div', { class: 'card' }, h('h2', {}, 'Session ended'), h('p', { class: 'dim' }, why || 'The connection closed.'), h('button', { class: 'btn primary', onclick: () => { if (T) T.close(); T = null; location.hash = ''; connectScreen(); } }, 'Connect again'))); }

  /* ---------- chat ---------- */
  let chats = store.get('chats', []), cur = null, info = null, busy = null;
  const newChat = () => { cur = { id: Date.now().toString(36), title: 'New chat', msgs: [] }; chats.unshift(cur); };
  const persist = () => { if (S.keep) store.set('chats', chats.slice(0, 60)); else store.set('chats', []); };
  function startChat(pane) {
    if (!chats.length || chats[0].msgs.length) newChat(); else cur = chats[0];
    const log = h('div', { class: 'log' }), input = h('textarea', { rows: 1, placeholder: 'Message your model…' }), send = h('button', { class: 'btn primary' }, 'Send'), dot = h('span', { class: 'dot' }), model = h('span', { class: 'dim sp' }, 'Connecting…');
    const drawMsg = (m, el) => { el = el || h('div', {}); el.className = 'msg ' + m.role; el.replaceChildren(...[h('div', { class: 'who' }, m.role === 'user' ? 'You' : 'Model' + (m.used ? ' · used ' + m.used : '')), h('div', { class: 'body', html: md(m.content) || '<span class="dim">…</span>' }), m.role === 'assistant' && m.content ? h('button', { class: 'btn sm', onclick: () => navigator.clipboard && navigator.clipboard.writeText(m.content) }, 'Copy') : null].filter(Boolean)); return el; };
    const drawAll = () => { log.replaceChildren(...cur.msgs.map((m) => drawMsg(m)), ...(cur.msgs.length ? [] : [h('div', { class: 'msg' }, h('div', { class: 'dim' }, 'Ask anything. Your computer\'s model answers.'))])); log.scrollTop = log.scrollHeight; };
    const refreshInfo = async () => { try { info = await T.info(); dot.className = 'dot' + (info.ready ? ' on' : ''); model.textContent = info.ready ? info.model || 'Model ready' : 'No model loaded on the computer'; if (!S.system && info.systemPrompt && !S._sysSeen) { S.system = info.systemPrompt; S._sysSeen = true; saveS(); } } catch (e) { dot.className = 'dot'; model.textContent = 'Disconnected'; if (T && T.kind === 'direct') { clearInterval(tick); ended(String(e.message || e)); } } };
    const tick = setInterval(() => { if (!document.body.contains(log)) return clearInterval(tick); refreshInfo(); }, 20000);
    const stopGen = () => busy && busy.abort();
    const sendMsg = async () => {
      const t = input.value.trim(); if (!t || busy) return; input.value = ''; input.style.height = '';
      cur.msgs.push({ role: 'user', content: t }); if (cur.title === 'New chat') cur.title = t.slice(0, 40); const reply = { role: 'assistant', content: '' }; cur.msgs.push(reply); drawAll(); const el = log.lastElementChild;
      send.textContent = 'Stop'; send.onclick = stopGen;
      let sys = S.system; const usedNames = [];
      try {
        let blocks = ctxItems.map((c) => ({ name: c.name, text: c.text }));
        if (autoNotes && caps.perms && caps.perms.search) { const r = (await T.call('search', { q: t, limit: 3 })).results.slice(0, 3); const docs = await Promise.all(r.map((x) => T.call('search.get', { id: x.id }).catch(() => null))); docs.filter(Boolean).forEach((d) => blocks.push({ name: d.title, text: d.text.slice(0, 6000) })); }
        if (blocks.length) { sys = (sys ? sys + '\n\n' : '') + 'The user brought in this reference material from their own notes and files. Use it when it helps, and say which item you used.\n' + blocks.map((b) => '--- ' + b.name + ' ---\n' + b.text.slice(0, 16000)).join('\n').slice(0, 52000); blocks.forEach((b) => usedNames.push(b.name)); }
      } catch (e) { /* notes are optional; chat anyway */ }
      reply.used = usedNames.slice(0, 3).join(', ').slice(0, 80); ctxItems = []; drawCtx(); drawMsg(reply, el);
      try { busy = T.chat({ system: sys, messages: cur.msgs.slice(0, -1), temperature: S.temperature, max_tokens: S.max_tokens, top_p: S.top_p }, (d) => { reply.content += d; drawMsg(reply, el); log.scrollTop = log.scrollHeight; }); await busy.done; }
      catch (e) { if (e.name !== 'AbortError') { reply.content += (reply.content ? '\n\n' : '') + '⚠ ' + (e.message || e); } }
      busy = null; send.textContent = 'Send'; send.onclick = sendMsg; if (!reply.content) cur.msgs.pop(); drawAll(); persist();
    };
    send.onclick = sendMsg; input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 700) { e.preventDefault(); sendMsg(); } });
    input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 200) + 'px'; });
    const drawer = (cls, content) => { const d = h('div', { class: 'drawer open ' + cls, onclick: (e) => { if (e.target === d) d.remove(); } }, h('div', {}, content(() => d.remove()))); document.body.append(d); };
    const history_ = () => drawer('left', (close) => [h('div', { class: 'row' }, h('b', { class: 'sp' }, 'Chats'), h('button', { class: 'btn sm', onclick: () => { if (!cur.msgs.length) return close(); newChat(); drawAll(); persist(); close(); } }, 'New chat')),
      ...chats.map((c) => h('div', { class: 'citem' + (c === cur ? ' on' : ''), onclick: () => { cur = c; drawAll(); close(); } }, h('span', {}, c.title), h('button', { class: 'btn sm', onclick: (e) => { e.stopPropagation(); chats = chats.filter((x) => x !== c); if (c === cur) { chats.length ? (cur = chats[0]) : newChat(); } persist(); drawAll(); close(); history_(); } }, '✕')))]);
    const settings = () => drawer('', (close) => {
      const num = (k, label, min, max, step) => h('label', { class: 'field' }, h('span', {}, `${label}: `, h('b', { id: 'v_' + k }, S[k])), h('input', { type: 'range', min, max, step, value: S[k], style: 'width:100%', oninput: (e) => { S[k] = +e.target.value; document.getElementById('v_' + k).textContent = S[k]; saveS(); } }));
      return [h('div', { class: 'row' }, h('b', { class: 'sp' }, 'Settings'), h('button', { class: 'btn sm', onclick: close }, 'Done')),
        h('label', { class: 'field' }, h('span', {}, 'System prompt (how the model should behave)'), h('textarea', { rows: 5, value: S.system, onchange: (e) => { S.system = e.target.value; saveS(); } })),
        num('temperature', 'Creativity (temperature)', 0, 2, 0.05), num('max_tokens', 'Maximum reply length (tokens)', 64, 4096, 64), num('top_p', 'Top-p', 0.1, 1, 0.05),
        h('label', { class: 'field' }, h('span', {}, 'Theme'), h('select', { onchange: (e) => { S.theme = e.target.value; saveS(); applyTheme(); } }, ['auto', 'dark', 'light'].map((t) => h('option', { value: t, selected: S.theme === t }, t)))),
        num('fs', 'Text size', 13, 22, 1),
        h('label', { class: 'row field' }, h('input', { type: 'checkbox', checked: S.keep, onchange: (e) => { S.keep = e.target.checked; saveS(); persist(); } }), h('span', { style: 'margin:0' }, 'Keep my chats on this device')),
        h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { const t = cur.msgs.map((m) => (m.role === 'user' ? 'You: ' : 'Model: ') + m.content).join('\n\n'); const a = h('a', { href: URL.createObjectURL(new Blob([t], { type: 'text/plain' })), download: (cur.title || 'chat').replace(/[^\w -]/g, '') + '.txt' }); a.click(); } }, 'Download this chat'), h('button', { class: 'btn', onclick: () => { chats = []; newChat(); persist(); drawAll(); close(); } }, 'Delete all chats')),
        h('p', { class: 'dim', style: 'font-size:.85em' }, 'Connection: ' + (T.kind === 'peer' ? 'peer to peer, encrypted' : 'direct on your network, not encrypted') + '.'), h('button', { class: 'btn danger', style: 'color:var(--err)', onclick: () => { close(); T.close(); T = null; clearInterval(tick); location.hash = ''; try { sessionStorage.removeItem('lsr_t'); } catch { /* ignore */ } ended('You disconnected.'); } }, 'Disconnect')];
    });
    const plus = h('button', { class: 'btn', title: 'Bring a note or search result into this chat', onclick: () => pickContext(() => drawCtx()) }, '＋'), ctxBar = h('div', { class: 'ctxbar' });
    const drawCtx = () => { ctxBar.replaceChildren(...ctxItems.map((c, i) => h('span', { class: 'chip' }, c.name.slice(0, 28), h('button', { onclick: () => { ctxItems.splice(i, 1); drawCtx(); } }, '✕'))), ...(caps.perms && caps.perms.search ? [h('label', { class: 'chip auto', title: 'Search your computer notes for every question and give the best matches to the model' }, h('input', { type: 'checkbox', checked: autoNotes, onchange: (e) => { autoNotes = e.target.checked; store.set('auto', autoNotes); } }), ' use my notes')] : [])); };
    pane.replaceChildren(h('div', { class: 'chat' }, h('div', { class: 'top' }, h('button', { class: 'btn sm', onclick: history_ }, '☰'), dot, model, h('button', { class: 'btn sm', onclick: settings }, '⚙'), window.LS_THEME ? LS_THEME.button() : null), log, ctxBar, h('div', { class: 'comp' }, plus, input, send)));
    drawCtx();
    drawAll(); refreshInfo();
  }


  /* ---------- the ecosystem: tabs ---------- */
  const PROTO = 2; let caps = {}, tab = 'chat', ctxItems = [], autoNotes = store.get('auto', false), sync = { rev: 0, board: [], devices: [], pc: {} }, deviceName = store.get('devname', '');
  const guessName = () => { const u = navigator.userAgent; const k = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android phone' : /Windows/.test(u) ? 'Windows PC' : /Mac/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux PC' : 'Device'; return k; };
  const call = async (type, body) => { try { return await T.call(type, body); } catch (e) { throw new Error(/Unknown request/.test(e.message) ? 'Your LS AI Studio is older than this web app. Update it to use this feature.' : e.message); } };
  const sheet = (title, build) => { const d = h('div', { class: 'drawer open left', onclick: (e) => { if (e.target === d) d.remove(); } }, h('div', {}, h('div', { class: 'row' }, h('b', { class: 'sp' }, title), h('button', { class: 'btn sm', onclick: () => d.remove() }, 'Close')), build(() => d.remove()))); document.body.append(d); return d; };
  const when = (t) => { const d = new Date(t); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
  const note = (txt, cls) => h('p', { class: cls || 'dim' }, txt);
  const needs = (perm, what) => (caps.perms && caps.perms[perm] === false ? h('div', { class: 'card' }, h('b', {}, what + ' is turned off'), note('The owner of the computer can turn it on in LS AI Studio, Phone link, "What connected devices may do".')) : null);

  function pickContext(done) {
    sheet('Bring in a note', (close) => {
      const list = h('div', {}), q = h('input', { type: 'text', placeholder: 'Search your notes and files…' });
      const show = (items) => list.replaceChildren(...(items.length ? items : [note('Nothing found.')]).map((x) => x.nodeType ? x : h('div', { class: 'citem', onclick: async () => { try { const d = x.rel ? await call('notes.get', { rel: x.rel }) : await call('search.get', { id: x.id }); ctxItems.push({ name: x.title, text: d.text }); close(); done(); } catch (e) { list.prepend(note(e.message, 'err')); } } }, h('span', {}, x.title), h('span', { class: 'dim' }, x.source || 'note'))));
      const run = async () => { try { if (q.value.trim()) show((await call('search', { q: q.value, limit: 20 })).results); else show((await call('notes.list', {})).notes.slice(0, 30)); } catch (e) { list.replaceChildren(note(e.message, 'err')); } };
      let tm; q.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(run, 250); }); run(); return [q, list];
    });
  }

  function notesView(pane) {
    const box = h('div', { class: 'pg' }), q = h('input', { type: 'text', placeholder: 'Filter notes by name…' }); let list = [];
    pane.replaceChildren(h('div', { class: 'pgwrap' }, h('div', { class: 'row' }, h('h2', { class: 'sp' }, 'Notes on your computer'), h('button', { class: 'btn sm', onclick: () => editor(null) }, '＋ New')), q, box));
    const draw = () => { const f = q.value.toLowerCase(); const l = list.filter((n) => !f || (n.title + n.rel).toLowerCase().includes(f)); box.replaceChildren(...(l.length ? l.map((n) => h('div', { class: 'citem', onclick: () => view(n) }, h('span', {}, n.title), h('span', { class: 'dim' }, when(n.mtime)))) : [note(list.length ? 'No matches.' : 'No notes yet.')])); };
    const load = async () => { try { const r = await call('notes.list', {}); if (!r.vault) { box.replaceChildren(note('No notes folder is chosen in LS AI Studio yet. Open Notes on the computer and choose a folder.')); return; } list = r.notes; caps.write = r.write; draw(); } catch (e) { box.replaceChildren(needs('notes', 'Notes') || note(e.message, 'err')); } };
    q.addEventListener('input', draw); load();
    const view = async (n) => { try { const d = await call('notes.get', { rel: n.rel }); pane.replaceChildren(h('div', { class: 'pgwrap' }, h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => notesView(pane) }, '← Back'), h('b', { class: 'sp' }, n.title)),
      h('div', { class: 'row', style: 'margin:8px 0' }, h('button', { class: 'btn sm primary', onclick: () => { ctxItems.push({ name: n.title, text: d.text }); tab = 'chat'; startApp(); } }, 'Ask the AI about this'), caps.write ? h('button', { class: 'btn sm', onclick: () => editor(n, d.text) }, 'Edit') : null, h('button', { class: 'btn sm', onclick: () => navigator.clipboard && navigator.clipboard.writeText(d.text) }, 'Copy')),
      h('div', { class: 'card msg', html: md(d.text) }))); } catch (e) { box.prepend(note(e.message, 'err')); } };
    const editor = (n, text) => { if (!caps.write) { box.prepend(h('div', { class: 'card' }, note('Saving notes is turned off. The owner can turn it on in Phone link, "What connected devices may do".'))); return; } const ti = h('input', { type: 'text', placeholder: 'Title', value: n ? n.title : '', disabled: !!n }), ta = h('textarea', { rows: 14, value: text || '' }), st = h('p', { class: 'dim' });
      pane.replaceChildren(h('div', { class: 'pgwrap' }, h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => notesView(pane) }, '← Back'), h('b', { class: 'sp' }, n ? 'Edit note' : 'New note')), ti, ta, h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'btn primary', onclick: async () => { try { await call('notes.save', n ? { rel: n.rel, text: ta.value } : { title: ti.value || 'Note', text: ta.value }); st.textContent = 'Saved on your computer.'; } catch (e) { st.textContent = e.message; st.className = 'err'; } } }, 'Save')), st)); };
  }

  function workView(pane) {
    const box = h('div', { class: 'pg' }); pane.replaceChildren(h('div', { class: 'pgwrap' }, h('h2', {}, 'Workspace'), note('Run the Workspace tools you set up on the computer. The model on the computer does the work.'), box));
    call('ws.tools', {}).then((r) => { if (!r.tools.length) return box.replaceChildren(note('No tools yet. Open Workspace on the computer and pick your field first.')); box.replaceChildren(...r.tools.map((t) => h('div', { class: 'citem', onclick: () => run(t) }, h('span', {}, t.name), h('span', { class: 'dim' }, t.cat)))); }).catch((e) => box.replaceChildren(needs('workspace', 'The Workspace') || note(e.message, 'err')));
    const run = (t) => { const vals = {}, out = h('div', { class: 'card msg', style: 'display:none' }), st = h('p', { class: 'dim' });
      const fields = t.inputs.map((i) => { const el = i.type === 'select' ? h('select', {}, (i.options || []).map((o) => { const v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o; return h('option', { value: v, selected: String(v) === String(i.def) }, l); })) : i.type === 'area' ? h('textarea', { rows: 6, placeholder: i.placeholder, value: i.def || '' }) : h('input', { type: 'text', placeholder: i.placeholder, value: i.def || '' }); vals[i.key] = () => el.value.trim(); return h('label', { class: 'field' }, h('span', {}, i.label + (i.opt ? ' (optional)' : '')), el); });
      let busy = null; const go = h('button', { class: 'btn primary' }, 'Generate');
      go.onclick = async () => { if (busy) return busy.abort(); const v = {}; for (const i of t.inputs) { v[i.key] = vals[i.key](); if (!v[i.key] && !i.opt && i.type !== 'select') { st.textContent = 'Fill in: ' + i.label; return; } } st.textContent = ''; out.style.display = ''; out.textContent = ''; let text = ''; go.textContent = 'Stop';
        try { busy = T.chat({ id: t.id, vals: v }, (d) => { text += d; out.innerHTML = md(text); }, 'ws.run'); await busy.done; } catch (e) { if (e.name !== 'AbortError') st.textContent = e.message; } busy = null; go.textContent = 'Generate'; out._text = text; if (text) acts.style.display = ''; };
      const acts = h('div', { class: 'row', style: 'display:none;margin-top:8px' }, h('button', { class: 'btn sm', onclick: () => navigator.clipboard && navigator.clipboard.writeText(out._text || '') }, 'Copy'), h('button', { class: 'btn sm', onclick: () => call('board.post', { text: out._text }).then(() => st.textContent = 'Shared with your devices.').catch((e) => st.textContent = e.message) }, 'Share to all devices'), h('button', { class: 'btn sm', onclick: () => call('notes.save', { title: t.name, text: out._text }).then(() => st.textContent = 'Saved to notes on the computer.').catch((e) => st.textContent = e.message) }, 'Save to notes'));
      pane.replaceChildren(h('div', { class: 'pgwrap' }, h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => workView(pane) }, '← Back'), h('b', { class: 'sp' }, t.name)), note(t.desc), ...fields, h('div', { class: 'row' }, go), st, out, acts)); };
  }

  function searchView(pane) {
    const q = h('input', { type: 'text', placeholder: 'Search notes, chats, workspace and documents…' }), box = h('div', { class: 'pg' });
    pane.replaceChildren(h('div', { class: 'pgwrap' }, h('h2', {}, 'Search'), note('Searches everything on your computer that you allowed.'), q, box));
    const go = async () => { if (!q.value.trim()) return box.replaceChildren(); box.replaceChildren(note('Searching…')); try { const r = (await call('search', { q: q.value })).results; box.replaceChildren(...(r.length ? r.map((x) => h('div', { class: 'card', onclick: async () => { try { const d = await call('search.get', { id: x.id }); sheet(d.title, (close) => [h('div', { class: 'row', style: 'margin:8px 0' }, h('button', { class: 'btn sm primary', onclick: () => { ctxItems.push({ name: d.title, text: d.text }); close(); tab = 'chat'; startApp(); } }, 'Ask the AI about this')), h('div', { class: 'msg', html: md(d.text.slice(0, 20000)) })]); } catch (e) { box.prepend(note(e.message, 'err')); } } }, h('div', {}, h('b', {}, x.title), h('span', { class: 'dim' }, '  ' + x.source)), h('div', { class: 'dim', style: 'font-size:.9em' }, x.snippet))) : [note('No matches. Typos and word endings are handled for you.')])); } catch (e) { box.replaceChildren(needs('search', 'Search') || note(e.message, 'err')); } };
    q.addEventListener('keydown', (e) => e.key === 'Enter' && go()); setTimeout(() => q.focus(), 50);
  }

  function netView(pane) {
    const box = h('div', {}), ta = h('textarea', { rows: 2, placeholder: 'Share text or a link with all your devices…' });
    const draw = () => box.replaceChildren(
      h('div', { class: 'card' }, h('b', {}, `Devices (${sync.devices.length})`), ...sync.devices.map((d) => h('div', { class: 'row', style: 'padding:4px 0' }, h('span', { class: 'dot on' }), h('span', {}, d.name), h('span', { class: 'dim sp' }, d.kind === 'pc' ? 'host' : d.kind === 'peer' ? 'paired' : 'network link')))),
      h('div', { class: 'card' }, h('b', {}, 'Shared space'), ta, h('div', { class: 'row', style: 'margin:6px 0' }, h('button', { class: 'btn primary', onclick: async () => { if (!ta.value.trim()) return; try { await call('board.post', { text: ta.value }); ta.value = ''; await refresh(); } catch (e) { box.prepend(note(e.message, 'err')); } } }, 'Share')),
        ...sync.board.slice().reverse().map((x) => h('div', { class: 'row', style: 'padding:6px 0;border-top:1px solid var(--line);align-items:flex-start' }, h('div', { style: 'flex:1;white-space:pre-wrap;word-break:break-word' }, h('div', { class: 'dim', style: 'font-size:.75em' }, x.from + ' · ' + new Date(x.ts).toLocaleTimeString()), x.text), h('button', { class: 'btn sm', onclick: () => navigator.clipboard && navigator.clipboard.writeText(x.text) }, 'Copy'), h('button', { class: 'btn sm', onclick: () => { ctxItems.push({ name: 'Shared text', text: x.text }); tab = 'chat'; startApp(); } }, 'Ask AI')))),
      h('div', { class: 'card dim', style: 'font-size:.85em' }, 'This computer: ' + (sync.pc.ready ? sync.pc.model || 'model ready' : 'no model loaded') + '. Your name here: ', h('input', { type: 'text', value: deviceName, style: 'width:10em;display:inline-block', onchange: async (e) => { deviceName = e.target.value.trim().slice(0, 40) || guessName(); store.set('devname', deviceName); try { await call('hello', { name: deviceName }); await refresh(); } catch { /* ignore */ } } })));
    const refresh = async () => { try { sync = await call('sync', {}); if (tab === 'net' && document.body.contains(box)) draw(); } catch (e) { if (document.body.contains(box)) box.replaceChildren(note(e.message, 'err')); } };
    pane.replaceChildren(h('div', { class: 'pgwrap' }, h('h2', {}, 'Network'), note('Every device paired with your computer, and a space to move text between them.'), box)); draw(); refresh();
  }

  let poll = null;
  function startApp() {
    const pane = h('div', { class: 'pane' }), tabs = [['chat', 'Chat'], ['notes', 'Notes'], ['work', 'Workspace'], ['search', 'Search'], ['net', 'Network']];
    const nav = h('nav', { class: 'tabs' }, tabs.map(([k, l]) => h('button', { class: 'tab' + (tab === k ? ' on' : ''), onclick: () => { tab = k; startApp(); } }, h('span', { html: ICON[k] }), h('span', {}, l))));
    if (caps.old) pane.dataset.old = '1';
    $app.replaceChildren(h('div', { class: 'shell' }, caps.old ? h('div', { class: 'banner' }, 'Your LS AI Studio is older than this web app. Chat works; Notes, Workspace, Search and Network need an update of the desktop app.') : null, pane, nav));
    ({ chat: startChat, notes: notesView, work: workView, search: searchView, net: netView })[tab](pane);
    if (tab !== 'chat' && window.LS_THEME) { const fb = LS_THEME.button(); fb.classList.add('floatbtn'); $app.firstChild.append(fb); }
    clearInterval(poll); poll = setInterval(async () => { if (!T) return clearInterval(poll); try { const s = await T.call('sync', {}); if (s.rev !== sync.rev) { sync = s; if (tab === 'net') netView(document.querySelector('.pane')); } } catch { /* offline for a moment */ } }, T && T.kind === 'peer' ? 20000 : 4000);
  }
  onPush = (m) => { if (m.push === 'sync' && tab === 'net' && T) T.call('sync', {}).then((s) => { sync = s; netView(document.querySelector('.pane')); }).catch(() => {}); };
  const hello = async () => { try { caps = (await T.call('hello', { name: deviceName || (deviceName = guessName()) })) || {}; caps.write = !!(caps.perms && caps.perms.notesWrite); if (caps.proto && caps.proto < PROTO) caps.old = true; }  catch { caps = {}; caps.old = true; } };

  /* ---------- start ---------- */
  const hash = P.fromHash(location.hash); let tok = hash.token; try { if (tok) sessionStorage.setItem('lsr_t', tok); else tok = sessionStorage.getItem('lsr_t') || ''; } catch { /* ignore */ }
  const isLan = /^https?:$/.test(location.protocol) && !/github\.io$|^localhost$/.test(location.hostname) && location.protocol === 'http:';
  if (tok && location.protocol === 'http:') { T = direct(tok); history.replaceState(null, '', location.pathname); hello().then(startApp); }
  else if (hash.offer) pairFromCode(hash.offer).catch((e) => connectScreen(String(e.message || e)));
  else connectScreen(isLan ? 'This link has no access code. Scan the QR code in LS AI Studio again.' : '');
})();
