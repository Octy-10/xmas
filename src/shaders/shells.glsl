/** 每 CYCLE 秒放一场烟花 */
const float CYCLE = 25.0;

/** 一朵烟花。kind：0 牡丹 1 金柳 2 爱心 3 星 4 带环的球 5 江面喷花；age 是炸开后的秒数，升空时为负 */
struct Shell {
  vec2 at;
  float age;
  float life;
  float size;
  int kind;
  vec3 hue;
  vec3 heart;
  float seed;
  float side;
};

const int SHELLS = 21;
const float RISE = 1.1;
/** 星点熄灭以后，留在空中的余烬最多再亮这么久 */
const float EMBER = 1.6;

/** 一场烟花的编排：写完年份先一朵一朵放，接着江面喷花、连发，最后一朵巨大的金柳从树后垂下来 */
bool shell(int i, out Shell s) {
  float fi = float(i);
  float id = floor(uTime / CYCLE);
  bool mine = i >= 14 && i < 20;
  bool last = i == 20;
  float start = last ? 18.6 : mine ? 14.6 + 0.4 * abs(fi - 16.5) : i < 5 ? 6.6 + 1.5 * fi : 14.6 + 0.46 * (fi - 5.0);
  float r0 = hash(vec2(id, fi + 2.0));
  float r1 = hash(vec2(id + 5.0, fi + 8.0));
  s.seed = r0;
  s.side = i % 2 == 0 ? -1.0 : 1.0;
  s.kind = last ? 1 : mine ? 5 : int(mod(fi * 2.0 + id, 5.0));
  s.life = last ? 5.2 : mine ? 2.3 : s.kind == 1 ? 3.8 : 2.7;
  float rise = mine ? 0.0 : RISE;
  float t = uTime - id * CYCLE - start;
  // 上一轮的压轴可以拖到下一轮开头，慢慢熄灭
  if (t < 0.0 && last) t += CYCLE;
  if (t < 0.0 || t > rise + s.life + EMBER) return false;
  s.age = t - rise;

  float sx = fract(fi * 0.382 + 0.3 * r0);
  float sy = fract(fi * 0.618 + 0.25 * r1);
  bool wide = uAspect > 0.95;
  s.at = vec2(s.side * (wide ? 0.21 + 0.2 * sx : 0.14 + 0.24 * sx) * uAspect, wide ? 0.27 + 0.25 * sy : 0.24 + 0.3 * sy);
  if (mine) s.at = vec2((fi - 16.5) * 0.17 * uAspect, 0.004);
  if (last) s.at = vec2(0.0, wide ? 0.52 : 0.46);

  bool shape = s.kind == 2 || s.kind == 3;
  s.size = last ? 0.46 : mine ? 0.3 + 0.06 * r1 : (s.kind == 1 ? 0.22 : shape ? 0.13 : 0.18) + 0.05 * r1;
  s.size *= min(1.0, 0.4 + 0.6 * uAspect);
  s.hue = r0 < 0.35 ? mix(ROSE, BLUSH, 0.3) : r0 < 0.65 ? mix(NEBULA, BLUSH, 0.3) : mix(AURORA, PLATINUM, 0.2);
  s.heart = r1 < 0.5 ? CHAMPAGNE : BLUSH;
  if (s.kind == 1 || s.kind == 5) { s.hue = mix(GOLD, CHAMPAGNE, 0.45); s.heart = IVORY; }
  if (s.kind == 2) { s.hue = mix(ROSE, BLUSH, 0.3); s.heart = BLUSH; }
  if (s.kind == 3) { s.hue = mix(CHAMPAGNE, GOLD, 0.4); s.heart = IVORY; }
  return true;
}

/** 整朵花此刻有多亮：炸开一闪，之后烧着烧着暗下去 */
float blaze(Shell s) {
  if (s.age <= 0.0) return 0.0;
  float burnt = s.age / s.life;
  return 1.4 * exp(-s.age * 6.0) + exp(-burnt * 1.6) * (1.0 - smoothstep(0.35, 1.0, burnt));
}
