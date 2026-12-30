/* 文件工作室 · 上传新文件（GitHub OAuth / Token）
   依赖 app.js 的页面结构；所有 GitHub 请求都在浏览器里用你自己的 Token 完成。 */
(function () {
  'use strict';
  var ctx = null;
  var state = { repo: '', repoUrl: '', files: [] };
  function humanSize(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
    return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  }
  function copyText(t) { if (ctx && ctx.copyText) ctx.copyText(t); }
  function toast(t) { if (ctx && ctx.toast) ctx.toast(t); }
  function esc2(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function escAttr2(v) { return esc2(v); }
  var GH_CLIENT_ID = ''; // 填入你自己的 GitHub OAuth App Client ID（回调地址 = 本页面 URL）。留空则使用「填 Token」。
  var GH_API = 'https://api.github.com';
  var TOKEN_KEY = 'fileroot-gh-token';
  var MAX_UPLOAD = 50 * 1024 * 1024;
  var A = { repo: 'goodlio12/file-studio-downloads', branch: 'main', user: null, busy: false };

  var upModal = document.getElementById('uploadModal');
  var upAuth = document.getElementById('uploadAuth');
  var upForm = document.getElementById('uploadForm');
  var upMsg = document.getElementById('uploadMsg');
  var upQueue = document.getElementById('uploadQueue');
  var upTokenBox = document.getElementById('tokenBox');
  var upTokenInput = document.getElementById('tokenInput');
  var upAuthMsg = document.getElementById('authMsg');
  var whoBox = document.getElementById('whoBox');

  function setMsg(el, text, type) {
    if (!text) { el.hidden = true; return; }
    el.hidden = false;
    el.className = 'msg ' + (type || 'err');
    el.textContent = text;
  }
  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }
  function saveToken(t) {
    try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch (e) {}
  }
  function ghFetch(path, opts) {
    opts = opts || {};
    var headers = Object.assign({ Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, opts.headers || {});
    var token = opts.token !== undefined ? opts.token : getToken();
    if (token) headers.Authorization = 'Bearer ' + token;
    var init = { method: opts.method || 'GET', headers: headers };
    if (opts.body !== undefined) {
      if (typeof opts.body === 'string') init.body = opts.body;
      else { headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
    }
    return fetch(GH_API + path, init).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) {}
        if (!res.ok) {
          var err = new Error((data && data.message) || ('GitHub API ' + res.status));
          err.status = res.status;
          throw err;
        }
        return data;
      });
    });
  }
  function parseRepo() {
    var r = (ctx && ctx.getState ? ctx.getState() : state).repo || '';
    if (!r && (ctx && ctx.getState ? ctx.getState() : state).repoUrl) r = (ctx && ctx.getState ? ctx.getState() : state).repoUrl.replace(/^https?:\/\/github\.com\//, '').replace(/\/$/, '');
    if (!r) r = A.repo;
    A.repo = r.split('/').slice(0, 2).join('/');
    return A.repo;
  }
  function utf8ToB64(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function b64ToUtf8(b64) {
    var bin = atob(String(b64 || '').replace(/\s/g, ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  /* ---- GitHub 登录（OAuth App + PKCE，纯前端；需填 GH_CLIENT_ID） ---- */
  function randStr(n) {
    var a = new Uint8Array(n); crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function b64url(buf) {
    var bytes = new Uint8Array(buf), str = '';
    for (var i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
    return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function startOAuth() {
    if (!GH_CLIENT_ID) {
      setMsg(upAuthMsg, '这个页面还没配置「GitHub 登录」（需要 OAuth App 的 Client ID），请先用「填 Token」方式上传。', 'err');
      upTokenBox.hidden = false;
      return;
    }
    var verifier = randStr(32);
    var st = randStr(12);
    try {
      sessionStorage.setItem('gh-pkce-verifier', verifier);
      sessionStorage.setItem('gh-oauth-state', st);
    } catch (e) {}
    var redirect = location.origin + location.pathname;
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)).then(function (hash) {
      location.href = 'https://github.com/login/oauth/authorize?client_id=' + encodeURIComponent(GH_CLIENT_ID) +
        '&redirect_uri=' + encodeURIComponent(redirect) +
        '&scope=public_repo&state=' + encodeURIComponent(st) +
        '&code_challenge=' + encodeURIComponent(b64url(hash)) + '&code_challenge_method=S256';
    });
  }
  function finishOAuthIfAny() {
    var q = new URLSearchParams(location.search);
    var code = q.get('code');
    var err = q.get('error');
    if (!code && !err) return;
    history.replaceState(null, '', location.pathname);
    if (err) { setMsg(upAuthMsg, 'GitHub 登录被取消或失败：' + (q.get('error_description') || err), 'err'); return; }
    var verifier = '';
    try { verifier = sessionStorage.getItem('gh-pkce-verifier') || ''; } catch (e) {}
    var st = q.get('state') || '';
    var saved = '';
    try { saved = sessionStorage.getItem('gh-oauth-state') || ''; } catch (e) {}
    if (!verifier || (saved && st !== saved)) { setMsg(upAuthMsg, '登录回跳校验失败，请重试', 'err'); return; }
    if (GH_CLIENT_SECRET) {
      // 只有自己把 OAuth App 的 secret 填进来（不推荐公开）才能纯前端换 token
      fetch('https://github.com/login/oauth/access_token', {
        method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: GH_CLIENT_ID, client_secret: GH_CLIENT_SECRET, code: code, redirect_uri: location.origin + location.pathname }),
      }).then(function (r) { return r.json(); }).then(function (d) {
        if (d.access_token) { saveToken(d.access_token); verifyToken().then(function (ok) { if (ok) showUploadForm(); }); }
        else setMsg(upAuthMsg, '换取 Token 失败：' + (d.error_description || d.error || '未知错误'), 'err');
      }).catch(function (e) { setMsg(upAuthMsg, '换取 Token 失败：' + e.message, 'err'); });
    } else {
      setMsg(upAuthMsg, 'GitHub OAuth 已在浏览器完成授权，但没有 Client Secret 无法换取 Token。请改用「填 Token」方式。', 'err');
    }
  }
  function tryGitHubLogin() {
    if (GH_CLIENT_ID) {
      var redirect = location.origin + location.pathname;
      location.href = 'https://github.com/login/oauth/authorize?client_id=' + encodeURIComponent(GH_CLIENT_ID) +
        '&redirect_uri=' + encodeURIComponent(redirect) + '&scope=public_repo';
      return;
    }
    setMsg(upAuthMsg, '这个页面还没配置「GitHub 登录」（需要 OAuth App 的 Client ID）。请先用「填 Token」：在 GitHub → Settings → Developer settings → Fine-grained tokens 里生成一个对 file-studio-downloads 有 Contents 读写权限的 Token。', 'err');
    upTokenBox.hidden = false;
    upTokenInput.focus();
  }

  /* ---- Token 验证 ---- */
  function verifyToken() {
    if (!getToken()) return Promise.resolve(false);
    setMsg(upAuthMsg, '正在验证 Token…', 'ok');
    return ghFetch('/user').then(function (u) {
      return ghFetch('/repos/' + parseRepo()).then(function (repo) {
        A.branch = repo.default_branch || 'main';
        if (!(repo.permissions && repo.permissions.push)) {
          setMsg(upAuthMsg, '这个 Token 对仓库「' + A.repo + '」没有写权限。请生成一个有 Contents 读写权限的 Fine-grained Token（或 classic 的 repo 权限）。', 'err');
          return false;
        }
        A.user = u;
        setMsg(upAuthMsg, '');
        return true;
      });
    }).catch(function (err) {
      setMsg(upAuthMsg, '验证失败：' + err.message + (err.status === 401 ? '（Token 无效或已过期）' : ''), 'err');
      return false;
    });
  }
  function renderWho() {
    if (!A.user) return;
    whoBox.innerHTML = (A.user.avatar_url ? '<img src="' + escAttr2(A.user.avatar_url) + '" alt="">' : '') +
      '<span>已登录为 <b>' + esc2(A.user.login) + '</b> → ' + esc2(A.repo) + '</span>' +
      '<button type="button" class="ghost switch" id="btnSwitch">换一个 Token</button>';
    document.getElementById('btnSwitch').onclick = function () { saveToken(''); A.user = null; showUploadAuth(); };
  }
  function showUploadAuth() { upAuth.hidden = false; upForm.hidden = true; }
  function showUploadForm() { upAuth.hidden = true; upForm.hidden = false; renderWho(); }
  function openUpload() {
    parseRepo();
    upModal.hidden = false;
    document.body.style.overflow = 'hidden';
    setMsg(upMsg, '');
    if (getToken()) verifyToken().then(function (ok) { ok ? showUploadForm() : showUploadAuth(); });
    else showUploadAuth();
  }
  function closeUpload() { upModal.hidden = true; document.body.style.overflow = ''; }
  window.addEventListener('message', function (e) {
    if (e.data && e.data.type === 'gh-oauth' && e.data.token) {
      saveToken(e.data.token);
      verifyToken().then(function (ok) { if (ok) showUploadForm(); });
    }
  });

  /* ---- 上传 ---- */
  function contentTypeOf(name) {
    var m = /\.([a-z0-9]+)$/i.exec(name || '');
    var ext = (m ? m[1] : '').toLowerCase();
    var map = {
      apk: 'application/vnd.android.package-archive', pdf: 'application/pdf', zip: 'application/zip',
      rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed', tar: 'application/x-tar', gz: 'application/gzip',
      png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
      mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav',
      txt: 'text/plain; charset=utf-8', md: 'text/markdown; charset=utf-8', csv: 'text/csv; charset=utf-8',
      json: 'application/json', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    };
    return map[ext] || 'application/octet-stream';
  }
  function assetNameFor(name) {
    return String(name).replace(/[\u0000-\u001f\u007f/\\]/g, '_').replace(/\s+/g, '-') || 'file';
  }
  function stampTag() {
    var d = new Date();
    function p(n) { return String(n).padStart(2, '0'); }
    return 'files-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }
  function getFileSha(file) {
    if (!crypto.subtle || !crypto.subtle.digest) return Promise.resolve('');
    return file.arrayBuffer().then(function (buf) { return crypto.subtle.digest('SHA-256', buf); }).then(function (hash) {
      return Array.prototype.map.call(new Uint8Array(hash), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    }).catch(function () { return ''; });
  }
  function queueRow(file) {
    var row = document.createElement('div');
    row.className = 'qitem';
    row.innerHTML = '<div class="qtop"><span class="qname"></span><span class="qstat">等待上传</span></div><div class="qbar"><i></i></div><div class="qerr" hidden></div>';
    row.querySelector('.qname').textContent = file.name + ' · ' + humanSize(file.size);
    row.querySelector('.qname').title = file.name;
    upQueue.appendChild(row);
    return {
      set: function (pct, text) { row.querySelector('.qbar i').style.width = Math.max(0, Math.min(100, pct)) + '%'; if (text !== undefined) row.querySelector('.qstat').textContent = text; },
      done: function (text) { row.classList.add('done'); row.querySelector('.qbar i').style.width = '100%'; row.querySelector('.qstat').textContent = text || '完成'; },
      fail: function (text) { row.classList.add('fail'); row.querySelector('.qstat').textContent = '失败'; var e = row.querySelector('.qerr'); e.hidden = false; e.textContent = text || '上传失败'; },
    };
  }
  function uploadAll(files) {
    if (!files.length || A.busy) return;
    var note = (document.getElementById('noteInput').value || '').trim();
    var repo = parseRepo();
    var branch = A.branch || 'main';
    var tag = stampTag();
    A.busy = true;
    setMsg(upMsg, '');
    var okCount = 0, failCount = 0;
    var pendingUploads = [];

    function readIndex() {
      return ghFetch('/repos/' + repo + '/contents/files.json?ref=' + encodeURIComponent(branch)).then(function (res) {
        var json = null;
        if (res && res.content) { try { json = JSON.parse(b64ToUtf8(res.content)); } catch (e) {} }
        if (!json || !Array.isArray(json.files)) json = { repo: repo, repoUrl: 'https://github.com/' + repo, releaseTag: '', files: [] };
        return { sha: res ? res.sha : null, json: json };
      });
    }
    function createRelease() {
      var body = '通过下载页上传。\n\n' + files.map(function (f) { return '- ' + f.name + '（' + humanSize(f.size) + '）'; }).join('\n');
      return ghFetch('/repos/' + repo + '/releases', {
        method: 'POST',
        body: { tag_name: tag, name: '文件同步 ' + tag.replace(/^files-/, ''), body: body, draft: false, prerelease: false, make_latest: 'true' },
      });
    }
    function uploadToRelease(rel, file, row) {
      return new Promise(function (resolve) {
        var base = (rel.upload_url || '').split('{')[0];
        var url = base + '?name=' + encodeURIComponent(assetNameFor(file.name));
        var xhr = new XMLHttpRequest();
        xhr.open('POST', url);
        xhr.setRequestHeader('Authorization', 'Bearer ' + getToken());
        xhr.setRequestHeader('Accept', 'application/vnd.github+json');
        xhr.setRequestHeader('Content-Type', contentTypeOf(file.name));
        xhr.upload.onprogress = function (e) {
          if (e.lengthComputable) row.set((e.loaded / e.total) * 96, '上传中 ' + Math.round((e.loaded / e.total) * 100) + '%');
        };
        xhr.onload = function () {
          var data = null;
          try { data = xhr.responseText ? JSON.parse(xhr.responseText) : null; } catch (e) {}
          if (xhr.status >= 200 && xhr.status < 300) resolve({ ok: true, data: data });
          else {
            var msg = (data && data.message) || ('HTTP ' + xhr.status);
            if (xhr.status === 422 && /already_exists/i.test(msg)) msg = '同名文件已存在于本次 Release，换个文件名再试';
            resolve({ ok: false, status: xhr.status, message: msg });
          }
        };
        xhr.onerror = function () { resolve({ ok: false, status: 0, message: '网络错误 / 浏览器拦截（CORS）' }); };
        xhr.send(file);
      });
    }

    function uploadToRepo(file, row) {
      // 浏览器无法直接传到 uploads.github.com（CORS），这里把文件内容写进仓库 files/<name>，
      // 下载地址走 github.com/.../raw/...，不依赖外部服务。
      return file.arrayBuffer().then(function (buf) {
        var bytes = new Uint8Array(buf);
        var bin = '';
        for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        var b64 = btoa(bin);
        var path = 'files/' + encodeURIComponent(assetNameFor(file.name));
        row.set(50, '写入仓库…');
        function put(sha) {
          var body = { message: '上传文件：' + file.name, content: b64, branch: branch };
          if (sha) body.sha = sha;
          return ghFetch('/repos/' + repo + '/contents/' + path, { method: 'PUT', body: body });
        }
        return ghFetch('/repos/' + repo + '/contents/' + path + '?ref=' + encodeURIComponent(branch))
          .then(function (res) { return put(res && res.sha); })
          .catch(function () { return put(null); })
          .then(function () {
            return {
              ok: true,
              url: 'https://github.com/' + repo + '/raw/' + encodeURIComponent(branch) + '/' + path,
            };
          });
      });
    }
    // GitHub 的 release 附件上传接口不支持浏览器跨域（uploads.github.com 不回 CORS 头），
    // 所以直接用 Contents API 把文件写进仓库 files/ 目录，download 走 raw 链接。
    readIndex().then(function (idx) {
      return (window.__forceReleasePath === true ? createRelease() : Promise.resolve(null)).then(function (rel) {
        var chain = Promise.resolve();
        files.forEach(function (file) {
          chain = chain.then(function () {
            var row = queueRow(file);
            if (file.size > MAX_UPLOAD) { row.fail('超过 50 MB 上限：GitHub 仓库文件方式的上限，大文件请用 gh 命令行或网盘'); failCount++; return; }
            row.set(2, '计算校验值…');
            return getFileSha(file).then(function (sha) {
              var uploadPromise = rel ? uploadToRelease(rel, file, row) : Promise.resolve({ ok: false, status: 0, message: 'CORS' });
              return uploadPromise.then(function (r) {
                if (r.ok) {
                  okCount++;
                  var assetName = assetNameFor(file.name);
                  var url = (r.data && r.data.browser_download_url) || ('https://github.com/' + repo + '/releases/download/' + tag + '/' + encodeURIComponent(assetName));
                  pendingUploads.push({ name: file.name, note: note, size: file.size, uploadedAt: Date.now(), sha256: sha, assetName: assetName, url: url });
                  row.done('完成');
                  return;
                }
                // CORS 被拦（或上传端点不可用）→ 回退为写入仓库文件
                if (r.status === 0 || /CORS|Failed to fetch|网络错误/i.test(r.message || '')) {
                  return uploadToRepo(file, row).then(function (rr) {
                    okCount++;
                    var assetName = assetNameFor(file.name);
                    pendingUploads.push({ name: file.name, note: note, size: file.size, uploadedAt: Date.now(), sha256: sha, assetName: assetName, url: rr.url });
                    row.done('完成（已存进仓库）');
                  });
                }
                row.fail(r.message);
                failCount++;
              });
            }).catch(function (err) { row.fail(err.message || '上传失败'); failCount++; });
          });
        });
        return chain;
      });
    }).then(function () {
      if (!okCount) return;
      return readIndex().then(function (latest) {
        // 合并：保留最新索引里的其它文件，并加入本次成功上传的条目
        var byName = {};
        (latest.json.files || []).forEach(function (f) { byName[f.assetName || f.name] = f; });
        (pendingUploads || []).forEach(function (f) { byName[f.assetName || f.name] = f; });
        (latest.json.files || []).forEach(function (f) { byName[f.assetName || f.name] = f; });
        var merged = Object.keys(byName).map(function (k) { return byName[k]; }).sort(function (a, b) { return (b.uploadedAt || 0) - (a.uploadedAt || 0); });
        return ghFetch('/repos/' + repo + '/contents/files.json', {
          method: 'PUT',
          body: {
            message: '更新文件列表（' + tag + '）',
            content: utf8ToB64(JSON.stringify({ updatedAt: Date.now(), repo: repo, repoUrl: 'https://github.com/' + repo, releaseTag: latest.json.releaseTag || tag, files: merged }, null, 2) + '\n'),
            sha: latest.sha || undefined,
            branch: branch,
          },
        });
      });
    }).then(function () {
      A.busy = false;
      if (okCount) {
        setMsg(upMsg, '已上传 ' + okCount + ' 个文件' + (failCount ? '，' + failCount + ' 个失败' : '') + '。页面稍等片刻刷新就能看到新文件。', failCount ? 'err' : 'ok');
        setTimeout(function () { load(); }, 2000);
      } else if (failCount) setMsg(upMsg, '上传失败，共 ' + failCount + ' 个文件未成功。', 'err');
    }).catch(function (err) {
      A.busy = false;
      setMsg(upMsg, '上传失败：' + (err && err.message ? err.message : err), 'err');
    });
  }

  // 绑定上传 UI
  document.getElementById('btnUpload').addEventListener('click', openUpload);
  Array.prototype.forEach.call(document.querySelectorAll('[data-close-upload]'), function (el) { el.addEventListener('click', closeUpload); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !upModal.hidden) closeUpload(); });
  document.getElementById('btnGhLogin').addEventListener('click', tryGitHubLogin);
  document.getElementById('btnShowToken').addEventListener('click', function () { upTokenBox.hidden = !upTokenBox.hidden; if (!upTokenBox.hidden) upTokenInput.focus(); });
  document.getElementById('btnSaveToken').addEventListener('click', function () {
    var t = (upTokenInput.value || '').trim();
    if (!t) return setMsg(upAuthMsg, '请粘贴 Token', 'err');
    saveToken(t);
    verifyToken().then(function (ok) { if (ok) { upTokenInput.value = ''; showUploadForm(); } });
  });
  document.getElementById('btnLogout').addEventListener('click', function () { saveToken(''); A.user = null; showUploadAuth(); });
  document.getElementById('pickBtn').addEventListener('click', function () { document.getElementById('fileInput').click(); });
  document.getElementById('fileInput').addEventListener('change', function (e) {
    var files = Array.prototype.slice.call(e.target.files || []);
    e.target.value = '';
    if (files.length) uploadAll(files);
  });
  (function () {
    var dz = document.getElementById('dropzone');
    dz.addEventListener('dragover', function (e) { e.preventDefault(); dz.classList.add('over'); });
    dz.addEventListener('dragleave', function () { dz.classList.remove('over'); });
    dz.addEventListener('drop', function (e) {
      e.preventDefault(); dz.classList.remove('over');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) uploadAll(Array.prototype.slice.call(e.dataTransfer.files));
    });
  })();
  finishOAuthIfAny();



  window.FileStudioUpload = {
    init: function (c) {
      ctx = c;
      state = c.getState();
    },
    getToken: getToken,
    clearToken: function () { saveToken(''); A.user = null; },
    verifyToken: verifyToken,
    promptToken: function () { openUpload(); },
  };
})();
