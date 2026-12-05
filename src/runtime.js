// 礼物的分享与读取。由 scripts/build.mjs 内联进页面末尾，先于树的脚本运行
(() => {
  const DB = 'xmas-tree';
  const PHOTOS = 'photos';
  const MUSIC = 'music';
  const TRACK = 'track';
  const GIFT = 'xmas-gift';
  const SETTINGS = 'xmas-gift-settings';
  const RUNTIME = '<script id="xmas-gift-runtime">';
  const SHARE_LIMIT = 30 * 1024 * 1024;
  const online = location.protocol === 'https:' || location.protocol === 'http:';
  // 本地单文件：页面脚本还没跑，这时的 DOM 就是原始文件，分享文件时以它为底
  // 网页版拆开加载，分享文件时改取完整的单文件 /offline.html
  const source = online ? null : '<!DOCTYPE html>' + document.documentElement.outerHTML;
  const offline = async () => {
    const response = await fetch('/offline.html');
    if (!response.ok) throw new Error('单文件取不到 ' + response.status);
    return response.text();
  };

  const open = () =>
    new Promise((ok, fail) => {
      const request = indexedDB.open(DB, 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(PHOTOS)) db.createObjectStore(PHOTOS, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(MUSIC)) db.createObjectStore(MUSIC);
      };
      request.onsuccess = () => ok(request.result);
      request.onerror = () => fail(request.error);
    });
  const read = (db, store, pick) =>
    new Promise((ok, fail) => {
      const request = pick(db.transaction(store, 'readonly').objectStore(store));
      request.onsuccess = () => ok(request.result);
      request.onerror = () => fail(request.error);
    });
  const encode = (blob) =>
    new Promise((ok, fail) => {
      const reader = new FileReader();
      reader.onload = () => ok({ type: blob.type, data: reader.result.slice(reader.result.indexOf(',') + 1) });
      reader.onerror = () => fail(reader.error);
      reader.readAsDataURL(blob);
    });
  const decode = async ({ type, data }) => {
    const bytes = await (await fetch('data:application/octet-stream;base64,' + data)).arrayBuffer();
    return new Blob([bytes], { type });
  };

  const recall = (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const remember = (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch {}
  };

  let timer = 0;
  const note = (text, stay = false) => {
    const tree = document.querySelector('xmas-tree');
    const toast = tree?.querySelector('[data-toast]');
    if (!toast) return;
    toast.textContent = text;
    tree.dataset.notice = '';
    clearTimeout(timer);
    if (!stay) timer = setTimeout(() => delete tree.dataset.notice, 2800);
  };

  /** 礼物来自文件里内嵌的一份，或者链接上的 ?g= 编号 */
  async function incoming() {
    const embedded = document.getElementById(GIFT);
    if (embedded) return JSON.parse(embedded.textContent);
    const id = online && new URLSearchParams(location.search).get('g');
    if (!id) return null;
    const response = await fetch('/api/share/' + encodeURIComponent(id));
    if (response.status === 404) {
      note('这份礼物已经过期了');
      return null;
    }
    if (!response.ok) throw new Error('礼物读取失败 ' + response.status);
    return response.json();
  }

  // 第一次打开一份礼物时，先把照片和音乐放进这台浏览器，树再去读；之后的改动归对方自己
  // 送礼人的设置记在本地，再打开同一份礼物不用重新下载也能还原
  const settled = (gift) => {
    remember(SETTINGS, JSON.stringify(gift.settings ?? null));
    return gift.settings ?? null;
  };
  const ready = (async () => {
    const id = document.getElementById(GIFT) ? null : online && new URLSearchParams(location.search).get('g');
    if (id && recall(GIFT) === id) return JSON.parse(recall(SETTINGS) ?? 'null');
    const gift = await incoming();
    if (!gift) return null;
    if (recall(GIFT) === gift.id) return settled(gift);
    const photos = await Promise.all(gift.items.map(async (item) => ({ ...item, blob: await decode(item.blob) })));
    const music = gift.track && (await decode(gift.track));
    const db = await open();
    try {
      const tx = db.transaction([PHOTOS, MUSIC], 'readwrite');
      const shelf = tx.objectStore(PHOTOS);
      shelf.clear();
      for (const photo of photos) shelf.put(photo);
      if (music) tx.objectStore(MUSIC).put(music, TRACK);
      else tx.objectStore(MUSIC).delete(TRACK);
      await new Promise((ok, fail) => {
        tx.oncomplete = ok;
        tx.onerror = tx.onabort = () => fail(tx.error);
      });
    } finally {
      db.close();
    }
    remember(GIFT, gift.id);
    return settled(gift);
  })().catch((error) => {
    console.error('礼物没能挂上树', error);
    note('礼物没能打开，刷新再试一次');
    return null;
  });
  globalThis.__xmasGiftReady = ready;

  const tree = document.querySelector('xmas-tree');
  const button = (action) => tree?.querySelector('[data-action="' + action + '"]');
  const pressed = (action) => button(action)?.getAttribute('aria-pressed') === 'true';
  const treeReady = () =>
    new Promise((ok) => {
      if (!tree) return;
      const check = () => 'ready' in tree.dataset && (watch.disconnect(), ok());
      const watch = new MutationObserver(check);
      watch.observe(tree, { attributes: true, attributeFilter: ['data-ready'] });
      check();
    });

  /** 按送礼人的设置还原：音效、散成星河、音乐。浏览器不许网页自己出声，音乐等对方第一次点屏幕时再放 */
  async function restore(settings) {
    await treeReady();
    if (pressed('effects') !== settings.effects) button('effects')?.click();
    if (settings.mode === 'galaxy' && tree.dataset.mode !== 'galaxy') button('mode')?.click();
    if (!settings.music || pressed('music')) return;
    note('点一下屏幕播放音乐', true);
    const events = ['pointerup', 'keydown'];
    const play = (event) => {
      for (const type of events) removeEventListener(type, play, true);
      delete tree.dataset.notice;
      // 对方点的正好是音乐相关的按钮，就照对方的意思来
      if (event.target instanceof Element && event.target.closest('[data-action="music"], [data-action="track"], [data-action="default-track"]')) return;
      if (!pressed('music')) button('music')?.click();
    };
    for (const type of events) addEventListener(type, play, true);
  }
  ready.then((settings) => settings && restore(settings));

  /** 把树上的照片、视频、字、音乐和当前设置打包成礼物；空树返回 null */
  async function pack() {
    await globalThis.__xmasGiftReady;
    const db = await open();
    let photos, music;
    try {
      [photos, music] = await Promise.all([read(db, PHOTOS, (s) => s.getAll()), read(db, MUSIC, (s) => s.get(TRACK))]);
    } finally {
      db.close();
    }
    if (!photos.length && !music) return null;
    const items = await Promise.all(
      photos.map(async ({ id, kind, caption, added, blob }) => ({ id, kind: kind ?? 'photo', caption, added, blob: await encode(blob) })),
    );
    const settings = { music: pressed('music'), effects: pressed('effects'), mode: tree?.dataset.mode === 'galaxy' ? 'galaxy' : 'tree' };
    return { items, track: music ? await encode(music) : null, settings };
  }

  async function exportFile() {
    note('正在打包这棵树', true);
    const gift = await pack();
    if (!gift) return note('先挂上照片再分享');
    gift.id = Date.now().toString(36) + Math.random().toString(36).slice(2);
    const json = JSON.stringify(gift).replace(/</g, '\\u003c');
    const base = (source ?? (await offline())).replace(/<script type="application\/json" id="xmas-gift">[^<]*<\/script>/, '');
    const at = base.indexOf(RUNTIME);
    const html = base.slice(0, at) + '<script type="application/json" id="' + GIFT + '">' + json + '<\/script>' + base.slice(at);
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'merry-christmas-' + new Date().getFullYear() + '-礼物.html';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    note('文件已生成，发给对方直接打开就能看到');
  }

  async function shareLink() {
    note('正在上传这棵树', true);
    const gift = await pack();
    if (!gift) return note('先挂上照片再分享');
    const body = JSON.stringify(gift);
    if (body.length > SHARE_LIMIT) return note('照片和视频太大了，去掉几个再分享');
    const response = await fetch('/api/share', { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    if (response.status === 413) return note('照片和视频太大了，去掉几个再分享');
    if (!response.ok) throw new Error('上传失败 ' + response.status);
    const { id } = await response.json();
    const url = location.origin + '/?g=' + id;
    try {
      await navigator.clipboard.writeText(url);
      note('链接已复制，30 天内有效，发给对方就能看到');
    } catch {
      // 上传太久，浏览器不再允许静默写剪贴板；微信里也常常没有剪贴板权限，交给对方手动复制
      note('链接 30 天内有效', false);
      prompt('复制这个链接发给对方', url);
    }
  }

  let busy = false;
  const run = (task) => async () => {
    if (busy) return;
    busy = true;
    try {
      await task();
    } catch (error) {
      console.error(error);
      note('没成功，再试一次');
    } finally {
      busy = false;
    }
  };
  const actions = { export: run(exportFile), share: run(shareLink) };

  // 本地双击打开时没有服务器，收起分享链接
  if (!online) document.querySelector('[data-action="share"]')?.remove();

  document.addEventListener('click', (event) => {
    const button = event.target instanceof Element && event.target.closest('[data-action="export"], [data-action="share"]');
    if (button) actions[button.dataset.action]();
  });
})();
