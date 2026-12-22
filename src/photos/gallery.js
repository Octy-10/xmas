// 树上的照片：读出来、画成相纸、交给舞台和渲染器，并与本地存储保持一致
import { MAX_CARDS } from '../scene/layout.js';
import { FACE, FOCUS_FACE, GREETINGS, drawCard, loadHandwriting } from './card-face.js';
import { deletePhoto, loadPhotos, savePhoto } from './storage.js';
import { Videos } from './videos.js';

const REPAINTS_PER_FRAME = 2;
const videoFace = (video, caption) => ({ kind: 'photo', image: video, width: video.videoWidth, height: video.videoHeight, caption, video: true });
const discard = (face) => {
  if (face.image instanceof ImageBitmap) face.image.close();
};

export class Gallery {
  #stage;
  #renderer;
  #videos;
  #small = Object.assign(document.createElement('canvas'), FACE);
  #large = Object.assign(document.createElement('canvas'), FOCUS_FACE);
  /** 与舞台上的顺序一致。layer 是贴图数组里的第几层 */
  #cards = [];
  #queue = Promise.resolve();
  /** 拿起放下会让还在准备的大图作废 */
  #ticket = 0;

  constructor(stage, renderer, videoLimit) {
    this.#stage = stage;
    this.#renderer = renderer;
    this.#videos = new Videos(videoLimit);
  }

  get audible() {
    return this.#videos.audible;
  }

  /** 还能挂几张 */
  get room() {
    return MAX_CARDS - (this.#hasPhotos() ? this.#cards.length : 0);
  }

  kindAt(index) {
    return this.#cards[index]?.kind;
  }

  captionAt(index) {
    return this.#cards[index]?.media?.caption;
  }

  /** 增删改按顺序一件件来 */
  enqueue(task) {
    this.#queue = this.#queue.then(task).catch((error) => console.error(error));
  }

  async setCaption(layer, caption) {
    const index = this.#cards.findIndex((card) => card.layer === layer);
    const card = this.#cards[index];
    if (!card?.media) return;
    card.media.caption = caption;
    this.#videos.caption(layer, caption);
    savePhoto(card.media).catch(() => {});
    const face = await this.#faceOf(card);
    this.#paintSmall(layer, face);
    if (this.#stage.sharpFace && this.#stage.focused === index) this.#paintLarge(face);
    discard(face);
  }

  /** 换主题后，贺词的配色要重画 */
  retheme() {
    this.enqueue(async () => {
      if (this.#hasPhotos()) return;
      this.#clear();
      await this.#hangGreetings();
    });
  }

  async restore() {
    const photos = await loadPhotos().catch(() => []);
    for (const media of photos.slice(0, MAX_CARDS)) await this.#hang({ kind: media.kind, media }).catch(() => {});
    if (!this.#cards.length) await this.#hangGreetings();
  }

  /** 返回挂上了几张 */
  async add(photos) {
    const accepted = photos.slice(0, this.room);
    if (!this.#hasPhotos()) this.#clear();
    let hung = 0;
    for (const media of accepted) {
      try {
        await this.#hang({ kind: media.kind, media });
      } catch {
        continue;
      }
      hung++;
      savePhoto(media).catch(() => {});
    }
    if (!this.#cards.length) await this.#hangGreetings();
    return hung;
  }

  async remove(layer) {
    const index = this.#cards.findIndex((card) => card.layer === layer);
    const card = this.#cards[index];
    if (!card?.media) return;
    this.#cards.splice(index, 1);
    this.#stage.remove(index);
    this.#videos.remove(layer);
    deletePhoto(card.media.id).catch(() => {});
    if (this.#hasPhotos()) return;
    this.#clear();
    await this.#hangGreetings();
  }

  async focus(index) {
    const card = this.#cards[index];
    if (!card) return;
    this.#stage.focus(index);
    this.#videos.focus(card.kind === 'video' ? card.layer : null);
    const ticket = ++this.#ticket;
    const face = await this.#faceOf(card);
    if (ticket === this.#ticket) {
      this.#paintLarge(face);
      this.#stage.sharpFace = true;
    }
    discard(face);
  }

  release() {
    this.#ticket++;
    this.#stage.release();
    this.#videos.focus(null);
  }

  /** 每帧调用，让视频动起来 */
  refresh(time) {
    this.#videos.refresh(time, REPAINTS_PER_FRAME, (layer, video, caption) => {
      const face = videoFace(video, caption);
      if (this.#stage.sharpFace && this.#cards[this.#stage.focused]?.layer === layer) this.#paintLarge(face);
      else this.#paintSmall(layer, face);
    });
  }

  suspend(suspended) {
    this.#videos.suspend(suspended);
  }

  #hasPhotos() {
    return this.#cards.some((card) => card.media);
  }

  #paintSmall(layer, face) {
    drawCard(this.#small, face);
    this.#renderer.setFace(layer, this.#small);
  }

  #paintLarge(face) {
    drawCard(this.#large, face);
    this.#renderer.setFocusFace(this.#large);
  }

  async #faceOf(card) {
    if (!card.media) return card;
    const { blob, caption } = card.media;
    await loadHandwriting(caption);
    const video = card.kind === 'video' && this.#videos.get(card.layer);
    if (video) return videoFace(video, caption);
    const image = await createImageBitmap(blob);
    return { kind: 'photo', image, width: image.width, height: image.height, caption, video: false };
  }

  async #hang(content) {
    const taken = new Set(this.#cards.map((card) => card.layer));
    const layer = Array.from({ length: MAX_CARDS }, (_, i) => i).find((i) => !taken.has(i));
    if (layer === undefined) return;
    if (content.kind === 'video') await this.#videos.add(layer, content.media.blob, content.media.caption);
    const card = { ...content, layer };
    const face = await this.#faceOf(card);
    this.#paintSmall(layer, face);
    discard(face);
    this.#cards.push(card);
    this.#stage.add(layer);
  }

  async #hangGreetings() {
    for (const index of GREETINGS.keys()) await this.#hang({ kind: 'greeting', index });
  }

  #clear() {
    this.release();
    this.#videos.clear();
    this.#stage.clear();
    this.#cards = [];
  }
}
