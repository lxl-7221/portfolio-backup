(() => {
  const dialog = document.getElementById('work-player');
  const video = document.getElementById('project-video');
  const heading = document.getElementById('player-title');
  const retry = dialog.querySelector('.player-retry');
  const status = dialog.querySelector('.player-error');
  const expand = dialog.querySelector('.player-expand');
  const surface = dialog.querySelector('.player-surface');
  const playButton = dialog.querySelector('.player-toggle');
  const muteButton = dialog.querySelector('.player-mute');
  const time = dialog.querySelector('.player-time');
  const progress = dialog.querySelector('.player-progress');
  const mobile = window.matchMedia('(pointer: coarse), (max-width: 767px)');
  const music = document.getElementById('background-music');
  const musicButton = document.getElementById('music-toggle');
  let musicEnabled = true;
  let watching = false;
  let activeProject = '';
  let usingLite = false;
  let resumeTime = 0;
  let stallTimer;
  let attempt = 0;
  let trigger;
  let previousOverflow;
  let nativeFullscreen = false;

  function updateMusicButton() {
    const playing = !music.paused && !music.ended && !music.error;
    const label = playing ? '暂停音乐' : '播放音乐';
    musicButton.title = label;
    musicButton.setAttribute('aria-label', label);
    musicButton.setAttribute('aria-pressed', String(playing));
    musicButton.classList.toggle('is-playing', playing);
  }

  // User preference and temporary suspension while watching a film are independent.
  // Pausing the same audio element keeps the playback position across all five films.
  function syncMusic() {
    const shouldPlay = musicEnabled && !watching;
    music.autoplay = shouldPlay;
    if (!shouldPlay) {
      music.pause();
    } else if (music.paused && !document.hidden) {
      const attempt = music.play();
      if (attempt) attempt.catch(updateMusicButton);
    }
    updateMusicButton();
  }

  music.volume = 0.42;
  for (const type of ['play', 'playing', 'pause', 'ended', 'error']) {
    music.addEventListener(type, updateMusicButton);
  }
  musicButton.addEventListener('click', () => {
    musicEnabled = music.paused || music.ended;
    syncMusic();
  });

  // Retry a blocked start inside the next gesture. A film or record tap has its own action.
  function playMusicAfterInteraction(event) {
    if (!musicEnabled || watching || !music.paused || !event.isTrusted) return;
    if (event.target.closest?.('#music-toggle, .project-media, #work-player')) return;
    if (event.type === 'keydown' && (event.repeat || event.key === 'Escape' ||
        event.altKey || event.ctrlKey || event.metaKey)) return;
    syncMusic();
  }
  for (const type of ['touchend', 'click', 'keydown']) {
    document.addEventListener(type, playMusicAfterInteraction, {capture: true, passive: true});
  }
  window.addEventListener('pageshow', syncMusic);
  document.addEventListener('WeixinJSBridgeReady', syncMusic);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) syncMusic();
  });
  syncMusic();

  function message(text, canRetry = false) {
    if (canRetry && dialog.classList.contains('expanded')) leaveFullscreen();
    status.textContent = text;
    status.hidden = !text;
    retry.hidden = !canRetry;
  }

  function startVideo(lite, from = 0) {
    const current = ++attempt;
    stopMonitoring();
    usingLite = lite;
    resumeTime = from;
    watching = true;
    syncMusic();
    message('');
    video.src = activeProject + (lite ? '-lite.mp4' : '.mp4');
    video.load();
    video.play().catch(error => {
      if (current !== attempt || !activeProject || error.name === 'AbortError') return;
      if (error.name === 'NotAllowedError') {
        message('请点按视频中的播放按钮。');
      } else if (!video.error) {
        message('暂时无法开始播放。', true);
      }
    });
  }

  function recover() {
    if (!activeProject) return;
    stopMonitoring();
    const position = resumeTime || video.currentTime || 0;
    if (!usingLite) {
      startVideo(true, position);
    } else {
      resumeTime = position;
      message('视频加载中断，可以从当前位置重试。', true);
    }
  }

  function monitorBuffering() {
    if (stallTimer || !activeProject || video.ended) return;
    const initialTime = video.currentTime;
    stallTimer = setTimeout(() => {
      stallTimer = null;
      if (!document.hidden && !video.paused && video.readyState < 3 &&
          Math.abs(video.currentTime - initialTime) < 0.25) recover();
    }, 15000);
  }

  function stopMonitoring() {
    clearTimeout(stallTimer);
    stallTimer = null;
  }

  video.addEventListener('waiting', monitorBuffering);
  video.addEventListener('stalled', monitorBuffering);
  video.addEventListener('pause', stopMonitoring);
  video.addEventListener('playing', () => {
    stopMonitoring();
    if (!activeProject) return;
    watching = true;
    syncMusic();
    message('');
  });
  video.addEventListener('play', () => {
    if (activeProject) { watching = true; syncMusic(); }
  });
  video.addEventListener('loadedmetadata', () => {
    if (resumeTime > 0 && Number.isFinite(video.duration)) {
      video.currentTime = Math.min(resumeTime, Math.max(0, video.duration - 0.2));
      resumeTime = 0;
    }
  });
  video.addEventListener('error', () => {
    if (activeProject && video.error && video.error.code !== 1) recover();
  });
  retry.addEventListener('click', () => startVideo(true, resumeTime || video.currentTime));
  video.addEventListener('ended', () => {
    stopMonitoring();
    watching = false;
    syncMusic();
  });

  function syncMobileControls() {
    if (document.fullscreenElement === video) return;
    const enabled = mobile.matches || dialog.classList.contains('expanded');
    surface.classList.toggle('has-mobile-controls', enabled);
    video.controls = !enabled;
  }

  function formatTime(seconds) {
    const total = Math.floor(seconds || 0);
    return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
  }

  function updateTime() {
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    progress.disabled = duration <= 0;
    progress.max = duration || 1;
    progress.value = video.currentTime || 0;
    const elapsed = formatTime(video.currentTime);
    const total = formatTime(duration);
    time.textContent = elapsed + ' / ' + total;
    progress.setAttribute('aria-valuetext', elapsed + ' / ' + total);
  }

  function updatePlayButton() {
    const playing = !video.paused && !video.ended;
    const label = playing ? '暂停' : '播放';
    playButton.querySelector('span').textContent = playing ? 'Ⅱ' : '▶';
    playButton.setAttribute('aria-label', label);
    playButton.title = label;
  }

  function updateMuteButton() {
    const muted = video.muted;
    muteButton.classList.toggle('is-muted', muted);
    muteButton.setAttribute('aria-label', muted ? '取消静音' : '静音');
    muteButton.title = muted ? '取消静音' : '静音';
  }

  playButton.addEventListener('click', () => {
    if (video.paused || video.ended) video.play().catch(() => {});
    else video.pause();
  });
  muteButton.addEventListener('click', () => { video.muted = !video.muted; });
  progress.addEventListener('input', () => { video.currentTime = Number(progress.value); });
  for (const event of ['durationchange', 'loadedmetadata', 'timeupdate', 'emptied']) {
    video.addEventListener(event, updateTime);
  }
  for (const event of ['play', 'pause', 'ended', 'emptied']) {
    video.addEventListener(event, updatePlayButton);
  }
  video.addEventListener('volumechange', updateMuteButton);
  if (mobile.addEventListener) mobile.addEventListener('change', syncMobileControls);
  else mobile.addListener(syncMobileControls);
  syncMobileControls();

  function setExpanded(expanded) {
    dialog.classList.toggle('expanded', expanded);
    const label = expanded ? '退出全屏' : '全屏播放';
    expand.setAttribute('aria-label', label);
    expand.title = label;
    expand.setAttribute('aria-expanded', String(expanded));
    syncMobileControls();
  }

  function leaveFullscreen() {
    if (document.fullscreenElement === surface) {
      document.exitFullscreen().catch(() => {});
    } else {
      setExpanded(false);
    }
  }

  expand.addEventListener('click', () => {
    if (dialog.classList.contains('expanded')) {
      leaveFullscreen();
      return;
    }
    setExpanded(true);
    if (document.fullscreenEnabled && surface.requestFullscreen) {
      surface.requestFullscreen().catch(() => {});
    }
    if (video.paused) video.play().catch(() => {});
  });

  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement === surface) {
      nativeFullscreen = true;
      if (!dialog.classList.contains('expanded') || !dialog.open) {
        leaveFullscreen();
      } else if (dialog.classList.contains('landscape-video') && screen.orientation?.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
    } else if (nativeFullscreen) {
      nativeFullscreen = false;
      screen.orientation?.unlock?.();
      setExpanded(false);
    } else {
      syncMobileControls();
    }
  });

  function closed() {
    if (!activeProject || dialog.hasAttribute('open')) return;
    activeProject = '';
    ++attempt;
    stopMonitoring();
    video.pause();
    video.removeAttribute('src');
    video.load();
    leaveFullscreen();
    document.body.style.overflow = previousOverflow;
    watching = false;
    syncMusic();
    trigger.focus({preventScroll: true});
  }

  function close() {
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
    closed();
  }

  dialog.querySelector('.player-close').addEventListener('click', close);
  dialog.addEventListener('close', closed);
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) close();
  });

  document.querySelectorAll('.project-media').forEach((media, index) => {
    media.addEventListener('click', () => {
      trigger = media.querySelector('button');
      const card = media.closest('.project-card');
      heading.textContent = card.querySelector('h3').textContent;
      dialog.classList.toggle('landscape-video', !card.classList.contains('portrait'));
      video.poster = media.querySelector('img').src;
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      activeProject = 'media/project-' + (index + 1);
      const connection = navigator.connection;
      startVideo(Boolean(connection && (connection.saveData || /2g$/.test(connection.effectiveType))));
    });
  });
})();
