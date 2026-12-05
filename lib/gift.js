/** 礼物的存放位置、大小上限与校验，上传和读取两个接口共用 */
export const LIMIT = 30 * 1024 * 1024;
export const MAX_ITEMS = 24;
export const CAPTION_LIMIT = 20;
export const GREETING_LIMIT = 30;
export const ID = /^[A-Za-z0-9]{12}$/;
export const key = (id) => `shares/${id}.json`;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const MEDIA = /^(image\/(jpeg|png|webp|gif|avif)|video\/(mp4|webm|quicktime))$/;
const AUDIO = /^audio\/[\w.+-]+$/;

export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

const blob = (value, type) =>
  value && typeof value.type === 'string' && type.test(value.type) && typeof value.data === 'string' && BASE64.test(value.data)
    ? { type: value.type, data: value.data }
    : null;

/** 送礼人的设置：只记音乐是否在放；没有就是 null，对方按默认 */
const settings = (value) => (value && typeof value === 'object' ? { music: value.music === true } : null);

/** 祝福语：一行纯文字，去掉控制字符 */
const greeting = (value) =>
  typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, GREETING_LIMIT) : '';

/** 只保留页面认得的字段，其余一律丢掉；不合格返回 null */
export function clean(input, id) {
  if (!input || !Array.isArray(input.items) || input.items.length > MAX_ITEMS) return null;
  const items = [];
  for (const [index, item] of input.items.entries()) {
    const media = blob(item?.blob, MEDIA);
    if (!media) return null;
    const kind = media.type.startsWith('video/') ? 'video' : 'photo';
    const caption = typeof item.caption === 'string' ? item.caption.slice(0, CAPTION_LIMIT) : '';
    const added = Number.isFinite(item.added) ? item.added : index;
    items.push({ id: `${id}-${index}`, kind, caption, added, blob: media });
  }
  const track = input.track ? blob(input.track, AUDIO) : null;
  if (input.track && !track) return null;
  const text = greeting(input.greeting);
  if (!items.length && !track && !text) return null;
  return { id, items, track, greeting: text, settings: settings(input.settings) };
}
