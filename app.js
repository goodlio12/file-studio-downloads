(function () {
  'use strict';
  var listEl = document.getElementById('fileList');
  var emptyEl = document.getElementById('emptyState');
  var msgEl = document.getElementById('listMsg');
  var searchEl = document.getElementById('searchInput');
  var repoLink = document.getElementById('repoLink');
  var releasesLink = document.getElementById('releasesLink');
  var toastEl = document.getElementById('toast');
  var state = { files: [], query: '', updatedAt: 0, repoUrl: '' };

  var EXT_LABEL = {
    apk: 'APK', xapk: 'XAPK', apks: 'APKS', pdf: 'PDF', zip: 'ZIP', rar: 'RAR', '7z': '7Z',
    tar: 'TAR', gz: 'GZ', doc: 'DOC', docx: 'DOCX', xls: 'XLS', xlsx: 'XLSX', ppt: 'PPT',
    pptx: 'PPTX', txt: 'TXT', md: 'MD', csv: 'CSV', json: 'JSON', yaml: 'YAML', yml: 'YAML',
    psd: 'PSD', ai: 'AI', fig: 'FIG', mp4: 'MP4', mov: 'MOV', webm: 'WEBM', mkv: 'MKV',
    mp3: 'MP3', wav: 'WAV', flac: 'FLAC', m4a: 'M4A', svg: 'SVG', exe: 'EXE', dmg: 'DMG',
    iso: 'ISO', epub: 'EPUB'
  };
  var KIND_LABEL = { apk: '安装包', xapk: '安装包', apks: '安装包', pdf: '文档', zip: '压缩包', rar: '压缩包', '7z': '压缩包', doc: '文档', docx: '文档', xls: '表格', xlsx: '表格', ppt: '演示', pptx: '演示', txt: '文本', md: '文本', yaml: '配置', yml: '配置' };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function humanSize(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
    return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  }
  function fmtDate(ts, withYear) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '—';
    var p = function (n) { return String(n).padStart(2, '0'); };
    var s = p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    return withYear ? d.getFullYear() + '-' + s : s;
  }
  function extOf(name) {
    var m = /\.([a-z0-9]+)$/i.exec(String(name || ''));
    return m ? m[1].toLowerCase() : '';
  }
  var toastTimer = null;
  function toast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2200);
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('已复制'); }, fallback);
    } else fallback();
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        toast('已复制');
      } catch (e) {
        window.prompt('复制：', text);
      }
    }
  }

  function renderStats() {
    var total = 0;
    var latest = 0;
    state.files.forEach(function (f) {
      total += Number(f.size) || 0;
      if ((f.uploadedAt || 0) > latest) latest = f.uploadedAt;
    });
    document.getElementById('statFiles').textContent = state.files.length;
    document.getElementById('statSize').textContent = humanSize(total);
    document.getElementById('statUpdated').textContent = state.updatedAt ? fmtDate(state.updatedAt) : (latest ? fmtDate(latest) : '—');
    document.getElementById('footMeta').textContent = state.updatedAt ? '最后同步 ' + fmtDate(state.updatedAt, true) : '—';
  }

  function renderList() {
    var q = (state.query || '').trim().toLowerCase();
    var files = state.files.filter(function (f) {
      return !q || String(f.name).toLowerCase().indexOf(q) >= 0 || String(f.note || '').toLowerCase().indexOf(q) >= 0;
    });
    if (!state.files.length) {
      listEl.innerHTML = '';
      emptyEl.hidden = false;
      return;
    }
    emptyEl.hidden = true;
    if (!files.length) {
      listEl.innerHTML = '<div class="loading">没有匹配「' + esc(q) + '」的文件</div>';
      return;
    }
    listEl.innerHTML = files.map(function (f) {
      var ext = extOf(f.name);
      var label = EXT_LABEL[ext] || ext.toUpperCase().slice(0, 5) || 'FILE';
      var kind = KIND_LABEL[ext] ? '<span class="fnote">' + esc(KIND_LABEL[ext]) + '</span>' : '';
      var hash = f.sha256
        ? '<details class="fhash"><summary>SHA-256 校验</summary><div class="hashbox"><code>' + esc(f.sha256) + '</code><button type="button" class="mini" data-copy-hash="' + esc(f.sha256) + '">复制</button></div></details>'
        : '';
      return '<div class="fitem">' +
        '<div class="ficon">' + esc(label) + '</div>' +
        '<div class="fmain">' +
          '<p class="fname">' + esc(f.name) + '</p>' +
          '<div class="fmeta">' +
            kind +
            '<span>' + esc(humanSize(f.size)) + '</span>' +
            '<span>' + esc(fmtDate(f.uploadedAt, true)) + '</span>' +
            (f.note ? '<span class="fnote">' + esc(f.note) + '</span>' : '') +
          '</div>' + hash +
        '</div>' +
        '<div class="factions">' +
          '<a class="dl" href="' + esc(f.url) + '" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 11 5 5 5-5"/><path d="M5 21h14"/></svg>下载</a>' +
          '<button type="button" class="mini" data-copy-url="' + esc(f.url) + '">复制链接</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function load() {
    msgEl.hidden = true;
    listEl.innerHTML = '<div class="loading">正在读取文件列表…</div>';
    return fetch('files.json', { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('读取 files.json 失败（' + res.status + '）');
        return res.json();
      })
      .then(function (data) {
        state.files = Array.isArray(data.files) ? data.files.slice() : [];
        state.updatedAt = data.updatedAt || 0;
        state.repoUrl = data.repoUrl || (data.repo ? 'https://github.com/' + data.repo : '');
        if (state.repoUrl) {
          repoLink.href = state.repoUrl;
          repoLink.style.display = '';
          releasesLink.href = state.repoUrl.replace(/\/$/, '') + '/releases';
          releasesLink.style.display = '';
        } else {
          repoLink.style.display = 'none';
          releasesLink.style.display = 'none';
        }
        renderStats();
        renderList();
      })
      .catch(function (err) {
        listEl.innerHTML = '';
        msgEl.hidden = false;
        msgEl.textContent = '文件列表加载失败：' + (err && err.message ? err.message : '未知错误') + '。请点「刷新」重试。';
      });
  }

  /* 上传新文件功能在 upload.js 里，加载后调用 window.FileStudioUpload.init({...}) */
  window.FileStudioUpload && window.FileStudioUpload.init({ getState: function () { return state; }, load: load, humanSize: humanSize, copyText: copyText, toast: toast });

  searchEl.addEventListener('input', function () {
    state.query = searchEl.value || '';
    renderList();
  });
  document.getElementById('refreshBtn').addEventListener('click', function () { load(); });
  listEl.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-copy-url],[data-copy-hash]');
    if (!btn) return;
    var val = btn.getAttribute('data-copy-url') || btn.getAttribute('data-copy-hash');
    if (val) copyText(val);
  });

  load();
})();
