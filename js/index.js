(async function () {
  const listEl = document.getElementById('song-list');
  try {
    const data = await fetchJSON('data/songs.json');
    const songs = data.songs || [];
    if (!songs.length) {
      listEl.innerHTML = '<p class="empty">还没有歌曲，去 data/songs/ 下添加吧。</p>';
      return;
    }
    listEl.innerHTML = songs.map(s => `
      <a class="song-card" href="song.html?id=${encodeURIComponent(s.id)}">
        <div class="song-card-title">${escapeHtml(s.title)}</div>
        <div class="song-card-meta">${[s.band, s.reading].filter(Boolean).map(escapeHtml).join(' · ')}</div>
      </a>
    `).join('');
  } catch (err) {
    listEl.innerHTML = '<p class="error">加载歌曲列表失败：' + escapeHtml(err.message) + '</p>';
  }
})();
