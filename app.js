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
          '<button type="button" class="del-mini" data-del-name="' + esc(f.name) + '" title="删除 ' + esc(f.name) + '" aria-label="删除 ' + esc(f.name) + '">删除</button>' +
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
    var btn = e.target.closest('[data-copy-url],[data-copy-hash],[data-del-name]');
    if (!btn) return;
    if (btn.hasAttribute('data-del-name')) { startDelete(btn.getAttribute('data-del-name'), btn); return; }
    var val = btn.getAttribute('data-copy-url') || btn.getAttribute('data-copy-hash');
    if (val) copyText(val);
  });

  /* ---------- 删除文件（需要 GitHub Token） ---------- */
  function ghFetchRaw(path, opts, token) {
    opts = opts || {};
    var headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    if (token) headers.Authorization = 'Bearer ' + token;
    var init = { method: opts.method || 'GET', headers: headers };
    if (opts.body !== undefined) { headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
    return fetch('https://api.github.com' + path, init);
  }
  function startDelete(name, btn) {
    var f = state.files.filter(function (x) { return x.name === name; })[0];
    if (!f) return;
    var up = window.FileStudioUpload;
    var token = up && up.getToken ? up.getToken() : '';
    if (!token) {
      toast('删除需要 GitHub Token：先用右上角「上传新文件」里的方式填入 Token');
      if (up && up.promptToken) up.promptToken();
      return;
    }
    confirmDelete(f, btn, token);
  }
  function confirmDelete(f, btn, token) {
    var modal = document.getElementById('delModal');
    if (!modal) modal = buildDelModal();
    document.getElementById('delText').innerHTML = '确定要删除 <b>' + esc(f.name) + '</b> 吗？<br>会同时从文件列表和 GitHub 仓库/Release 里移除，<b>无法恢复</b>。';
    modal.classList.add('open');
    var ok = document.getElementById('delOk');
    var cancel = document.getElementById('delCancel');
    var closeFn = function () { modal.classList.remove('open'); };
    var onOk = function () {
      closeFn();
      doDelete(f, btn, token);
    };
    var onCancel = function () { closeFn(); };
    ok.onclick = onOk;
    cancel.onclick = onCancel;
    document.getElementById('delBackdrop').onclick = onCancel;
  }
  function buildDelModal() {
    var d = document.createElement('div');
    d.className = 'cmodal';
    d.id = 'delModal';
    d.innerHTML = '<div class="cbackdrop" id="delBackdrop"></div><div class="cbox"><h3>删除文件？</h3><p id="delText"></p><div class="cactions"><button type="button" class="ghost" id="delCancel">取消</button><button type="button" class="danger" id="delOk">删除</button></div></div>';
    document.body.appendChild(d);
    return d;
  }
  function findFileRef(f) {
    // 返回 {type:'release', releaseId, assetId} 或 {type:'repo', path, sha?}
    var m = /\/releases\/download\/([^/]+)\/([^/?#]+)/.exec(f.url || '');
    if (m) return { type: 'release', tag: decodeURIComponent(m[1]), assetName: decodeURIComponent(m[2]) };
    var r = /github\.com\/([^/]+)\/([^/]+)\/raw\/([^/]+)\/(.+)$/.exec(f.url || '');
    if (r) return { type: 'repo', owner: r[1], repo: r[2], branch: decodeURIComponent(r[3]), path: decodeURIComponent(r[4]) };
    return null;
  }
  function doDelete(f, btn, token) {
    var repo = state.repo || (state.repoUrl ? state.repoUrl.replace(/^https?:\/\/github\.com\//, '').replace(/\/$/, '') : '');
    if (!repo) { toast('不知道仓库地址，无法删除'); return; }
    var ref = findFileRef(f);
    if (!ref) { toast('无法识别这个文件的存储位置'); return; }
    if (btn) btn.disabled = true;
    var chain = Promise.resolve();
    if (ref.type === 'release') {
      // 找到该 release 与同名 asset，删除 asset；release 空了就删 release
      chain = ghFetchRaw('/repos/' + repo + '/releases/tags/' + encodeURIComponent(ref.tag), {}, token).then(function (res) {
        if (!res.ok) throw new Error('找不到 Release（' + res.status + '）');
        return res.json();
      }).then(function (rel) {
        var asset = (rel.assets || []).filter(function (a) { return a.name === ref.assetName; })[0];
        if (!asset) return rel; // 可能已经删掉
        return ghFetchRaw('/repos/' + repo + '/releases/assets/' + asset.id, { method: 'DELETE' }, token).then(function (r) {
          if (!r.ok && r.status !== 404) throw new Error('删除附件失败（' + r.status + '）');
          return rel;
        });
      }).then(function (rel) {
        // 如果这个 release 的附件全被删光了，就删掉 release 本身（避免空 Release）
        return ghFetchRaw('/repos/' + repo + '/releases/tags/' + encodeURIComponent(ref.tag), {}, token).then(function (res) {
          if (!res.ok) return;
          return res.json().then(function (r2) {
            if ((r2.assets || []).length === 0) {
              return ghFetchRaw('/repos/' + repo + '/releases/' + r2.id, { method: 'DELETE' }, token);
            }
          });
        });
      });
    } else {
      // 仓库文件：先取 sha 再删除
      chain = ghFetchRaw('/repos/' + repo + '/contents/' + ref.path.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(ref.branch), {}, token).then(function (res) {
        if (res.status === 404) return null;
        if (!res.ok) throw new Error('读取文件信息失败（' + res.status + '）');
        return res.json();
      }).then(function (info) {
        if (!info || !info.sha) return;
        return ghFetchRaw('/repos/' + repo + '/contents/' + ref.path.split('/').map(encodeURIComponent).join('/'), {
          method: 'DELETE',
          body: { message: '删除文件：' + f.name, sha: info.sha, branch: ref.branch },
        }, token).then(function (r) {
          if (!r.ok && r.status !== 404) throw new Error('删除仓库文件失败（' + r.status + '）');
        });
      });
    }
    chain.then(function () {
      return updateIndexAfterDelete(repo, f, token);
    }).then(function () {
      toast('已删除：' + f.name, 'ok');
      return load();
    }).catch(function (err) {
      if (btn) btn.disabled = false;
      toast('删除失败：' + (err && err.message ? err.message : err), 'err');
    });
  }
  function updateIndexAfterDelete(repo, f, token) {
    // 读 files.json → 去掉该文件 → 写回
    var p = '/contents/files.json';
    var base = '/repos/' + repo;
    return ghFetchRaw(base + p + '?ref=main', {}, token).then(function (res) {
      if (!res.ok) throw new Error('读取 files.json 失败（' + res.status + '）');
      return res.json();
    }).then(function (meta) {
      var bin = atob(String(meta.content || '').replace(/\s/g, ''));
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var json = JSON.parse(new TextDecoder().decode(bytes));
      json.files = (json.files || []).filter(function (x) { return x.name !== f.name && (x.assetName || x.name) !== (f.assetName || f.name); });
      json.updatedAt = Date.now();
      return ghFetchRaw(base + p, { method: 'PUT', body: {
        message: '删除文件：' + f.name,
        content: btoa(unescape(encodeURIComponent(JSON.stringify(json, null, 2) + '\n'))),
        sha: meta.sha,
        branch: 'main',
      } }, token);
    }).then(function (r) {
      if (!r.ok) throw new Error('更新文件列表失败（' + r.status + '）');
    });
  }

  load();
})();
