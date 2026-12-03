// 把 src/runtime.js 内联进 public 下的页面，并确保「更多」菜单里有分享链接与导出文件。可重复执行
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const runtime = readFileSync(join(root, 'src', 'runtime.js'), 'utf8');
if (/<\/script|<!--/i.test(runtime)) throw new Error('runtime.js 里不能出现 </script 或 <!--');

const OPEN = '<script id="xmas-gift-runtime">';
const SHARE = '<button type="button" class="pill" data-action="share" data-astro-cid-h63hbiql>分享链接</button>';
const EXPORT = /<button type="button" class="pill" data-action="export" data-astro-cid-h63hbiql>导出(?:文件)?<\/button>/;

for (const page of ['index.html', 'diagnose.html']) {
  const path = join(root, 'public', page);
  let html = readFileSync(path, 'utf8');

  const start = html.indexOf(OPEN);
  if (start < 0) throw new Error(`${page} 里没找到礼物脚本`);
  const end = html.indexOf('</script>', start);
  html = html.slice(0, start) + OPEN + runtime + html.slice(end);

  const exportButton = html.match(EXPORT);
  if (!exportButton) throw new Error(`${page} 里没找到导出按钮`);
  const buttons = (html.includes(SHARE) ? '' : SHARE) + exportButton[0].replace(/导出(?:文件)?</, '导出文件<');
  html = html.replace(EXPORT, () => buttons);
  html = html.replace('<!-- 不常用的操作：手势、保存截图、导出给别人、全屏、隐藏界面、摄像头画面 -->', '<!-- 不常用的操作：手势、保存截图、分享链接、导出文件、全屏、隐藏界面、摄像头画面 -->');

  writeFileSync(path, html);
  console.log(`${page}：${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MB`);
}
