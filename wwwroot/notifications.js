'use strict';

function createRoomAlerts(roomId) {
  const dialog = document.querySelector('#notification-dialog');
  const bell = document.querySelector('#notification-settings');
  const favicon = document.querySelector('link[rel="icon"]');
  const status = dialog.querySelector('#notify-status');
  const secure = dialog.querySelector('#notify-secure');
  const sound = dialog.querySelector('#notify-sound');
  const desktop = dialog.querySelector('#notify-desktop');
  const preview = dialog.querySelector('#notify-preview');
  const muted = dialog.querySelector('#notify-muted');
  const test = dialog.querySelector('#notify-test');
  const key = 'landrop-alerts-' + (roomId || 'public');
  const muteKey = key + '-muted';
  const channel = window.BroadcastChannel ? new BroadcastChannel(key) : null;
  const unread = new Map();
  const Audio = window.AudioContext || window.webkitAudioContext;
  let audio;
  let roomName = '';
  let pending;
  let notification;
  let desktopFailed = false;

  function updateBadge() {
    const title = roomName ? roomName + ' · 阅后即焚' : '阅后即焚';
    document.title = unread.size ? '(' + unread.size + ') ' + title : title;
    const icon = unread.size ? './unread.svg' : './favicon.svg';
    if (favicon.getAttribute('href') !== icon) favicon.setAttribute('href', icon);
  }

  function closeNotification() {
    notification?.close();
    notification = null;
  }

  function clear() {
    clearTimeout(pending);
    pending = null;
    closeNotification();
    unread.clear();
    updateBadge();
  }

  function remove(ids) {
    const latest = [...unread.keys()].at(-1);
    if (ids.includes(latest)) closeNotification();
    for (const id of ids) unread.delete(id);
    if (unread.size) updateBadge();
    else clear();
  }

  function refreshSettings() {
    const supported = window.isSecureContext && typeof window.Notification?.requestPermission === 'function'
      && !navigator.userAgentData?.mobile && !/Android|iPhone|iPad|iPod/u.test(navigator.userAgent);
    const denied = supported && Notification.permission === 'denied';
    muted.checked = localStorage.getItem(muteKey) === 'on';
    sound.checked = !!Audio && localStorage.getItem('landrop-sound') !== 'off';
    sound.disabled = test.disabled = !Audio;
    desktop.disabled = !supported || denied;
    desktop.checked = supported && Notification.permission === 'granted' && localStorage.getItem('landrop-desktop') === 'on';
    preview.checked = localStorage.getItem('landrop-preview') === 'on';
    preview.disabled = !desktop.checked;
    if (!desktop.checked || !preview.checked || muted.checked) closeNotification();
    secure.hidden = window.isSecureContext || location.host !== '143.198.98.172';
    if (!secure.hidden) secure.href = 'https://' + location.host + location.pathname + location.search;
    if (!window.isSecureContext) status.textContent = '桌面通知需要 HTTPS。';
    else if (!supported) status.textContent = '当前浏览器不支持桌面通知。';
    else if (denied) status.textContent = '通知已被阻止，可在浏览器的网站设置中允许。';
    else if (desktopFailed) status.textContent = '未能显示桌面通知，请检查浏览器和系统权限。';
    else status.textContent = '';
    bell.classList.toggle('muted', muted.checked);
    bell.title = muted.checked ? '消息通知（当前房间免打扰）' : '消息通知';
    bell.setAttribute('aria-label', bell.title);
    bell.replaceChildren(createIcon(muted.checked ? 'bell-off' : 'bell'));
    refreshIcons();
  }

  function storeSetting(name, enabled) {
    localStorage.setItem(name, enabled ? 'on' : 'off');
    refreshSettings();
  }

  desktop.addEventListener('change', async () => {
    desktopFailed = false;
    if (desktop.checked && Notification.permission !== 'granted') {
      desktop.disabled = true;
      try {
        await Notification.requestPermission();
      } catch {
        desktopFailed = true;
      }
    }
    storeSetting('landrop-desktop', desktop.checked && Notification.permission === 'granted');
  });
  muted.addEventListener('change', () => storeSetting(muteKey, muted.checked));
  sound.addEventListener('change', () => storeSetting('landrop-sound', sound.checked));
  preview.addEventListener('change', () => storeSetting('landrop-preview', preview.checked));
  window.addEventListener('storage', (event) => {
    if ([null, muteKey, 'landrop-sound', 'landrop-desktop', 'landrop-preview'].includes(event.key)) refreshSettings();
  });
  bell.addEventListener('click', () => {
    refreshSettings();
    dialog.showModal();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  // Browsers require an interaction in this tab before audio can start.
  function unlockAudio() {
    if (!Audio || audio?.state === 'running') return;
    try {
      audio ||= new Audio();
      audio.resume().catch(() => {});
    } catch {}
  }

  function chime() {
    if (!audio) return;
    const start = audio.currentTime;
    for (const [offset, frequency] of [[0, 660], [0.11, 880]]) {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0, start + offset);
      gain.gain.linearRampToValueAtTime(0.085, start + offset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.34);
      tone.connect(gain).connect(audio.destination);
      tone.start(start + offset);
      tone.stop(start + offset + 0.35);
    }
  }

  window.addEventListener('pointerup', unlockAudio);
  window.addEventListener('keydown', unlockAudio);
  test.addEventListener('click', () => {
    unlockAudio();
    chime();
  });

  function viewing() {
    return document.visibilityState === 'visible' && document.hasFocus();
  }

  function markRead() {
    if (!viewing()) return;
    clear();
    channel?.postMessage('read');
  }

  window.addEventListener('focus', markRead);
  document.addEventListener('visibilitychange', markRead);
  window.addEventListener('pagehide', clear);
  channel?.addEventListener('message', ({ data }) => {
    if (data === 'read') clear();
    if (data === 'check' && viewing()) channel.postMessage('read');
  });

  function display(message) {
    const summary = '收到 ' + unread.size + ' 条新消息';
    const content = message.kind === 'file' ? '发送了文件 ' + message.file.name : message.text;
    const body = preview.checked ? (message.sender.name + '：' + content).slice(0, 100) : summary;
    try {
      closeNotification();
      notification = new Notification(preview.checked && roomName ? roomName + ' · 阅后即焚' : '阅后即焚', {
        body, tag: key, icon: new URL('./favicon.svg', location.href).href, silent: true,
      });
      notification.onclick = () => {
        window.focus();
        markRead();
      };
      notification.onerror = () => { desktopFailed = true; };
    } catch {
      desktopFailed = true;
    }
  }

  // Keep only the delivery time and message ID across tabs, never the preview.
  function deliver() {
    const message = [...unread.values()].at(-1);
    if (!message || muted.checked || viewing()) return;
    const play = sound.checked && audio?.state === 'running';
    const show = desktop.checked && Notification.permission === 'granted';
    if (!play && !show) return;
    const last = localStorage.getItem(key + '-last')?.split('|') || [];
    if (last[1] === message.id || Date.now() - Number(last[0]) < 2500) return;
    localStorage.setItem(key + '-last', Date.now() + '|' + message.id);
    if (play) chime();
    if (show) display(message);
  }

  function receive(message) {
    if (viewing()) {
      channel?.postMessage('read');
      return;
    }
    unread.set(message.id, message);
    updateBadge();
    if (pending || muted.checked) return;
    channel?.postMessage('check');
    // Coalesce bursts and give a tab with unlocked sound first chance.
    const delay = audio?.state === 'running' ? 400 : 700;
    pending = setTimeout(() => {
      pending = null;
      if (navigator.locks) navigator.locks.request(key, deliver).catch(() => deliver());
      else deliver();
    }, delay + Math.random() * 100);
  }

  refreshSettings();
  return {
    receive, clear, remove,
    setRoomName(name) { roomName = name; updateBadge(); },
    closeSettings() { dialog.close(); },
    reconcile(history) {
      const retained = new Set(history.map(message => message.id));
      remove([...unread.keys()].filter(id => !retained.has(id)));
    },
  };
}
