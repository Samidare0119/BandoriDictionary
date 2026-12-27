(async function () {
  const listEl = document.getElementById('song-list');
  try {
    const data = await fetchJSON('data/songs.json');
    const songs = data.songs || [];
    if (!songs.length) {
      listEl.innerHTML = '<p class="empty">还没有歌曲，去 data/songs/ 下添加吧。</p>';
      return;
    }
    listEl.innerHTML = songs.map(s => {
      const ph = `<span class="cover-ph">${escapeHtml((s.title || '♪').trim().charAt(0))}</span>`;
      const img = s.cover ? `<img src="${escapeHtml(s.cover)}" alt="" loading="lazy" onerror="this.remove()">` : '';
      return `
        <a class="song-card" href="song.html?id=${encodeURIComponent(s.id)}">
          <div class="song-card-cover">${ph}${img}</div>
          <div class="song-card-info">
            <div class="song-card-title">${escapeHtml(s.title)}</div>
            ${s.reading ? `<div class="song-card-reading">${escapeHtml(s.reading)}</div>` : ''}
          </div>
          ${s.band ? `<div class="song-card-band">${escapeHtml(s.band)}</div>` : ''}
        </a>
      `;
    }).join('');
  } catch (err) {
    listEl.innerHTML = '<p class="error">加载歌曲列表失败：' + escapeHtml(err.message) + '</p>';
  }
})();
