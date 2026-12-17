/** Official multi-unit prices that cannot be applied to an undifferentiated
 * token count. Keep them out of the settlement defaults and tool updates. */
import type { catalogWriter } from './billing-catalog.ts'

export function addReferenceCards(writer: ReturnType<typeof catalogWriter>) {
  const gpt = writer('openai')
  const images = '每百万 Token · 图像输入 $8，命中 $2，输出 $30 · 文本输入 $5，命中 $1.25'
  gpt('gpt-image-2.6-sunburst gpt-image-2.6-flare gpt-image-2.5-sunburst gpt-image-2.5-flare', null, images)
  gpt('gpt-image-2 gpt-image-2-2026-04-21', null, images, '2027-02-10')
  const live = '每分钟 · 活跃 $0.05，待机 $0.02，按秒结算 · 后端模型和工具另计'
  gpt('gpt-live-1.1', null, live)
  gpt('gpt-live-1', null, live, '2027-06-01')
  const full = '每百万 Token（输入 / 命中 / 输出）· 音频 $32 / $0.40 / $64 · 文本 $4 / $0.40 / $24 · 图像输入 $5，命中 $0.50'
  const mini = '每百万 Token（输入 / 命中 / 输出）· 音频 $10 / $0.30 / $20 · 文本 $0.60 / $0.06 / $2.40 · 图像输入 $0.80，命中 $0.08'
  const classic = full.replace('$24', '$16')
  gpt('gpt-realtime-2.1', null, full)
  gpt('gpt-realtime-2.1-mini', null, mini)
  gpt('gpt-realtime-2', null, full, '2027-06-01')
  gpt('gpt-realtime-1.5', null, classic)
  gpt('gpt-realtime gpt-realtime-2025-08-28', null, classic, '2027-01-20')
  gpt('gpt-realtime-mini gpt-realtime-mini-2025-12-15', null, mini, '2027-01-20')
  gpt('gpt-realtime-translate', null, '官网估算 $0.034 / 分钟')
  gpt('gpt-live-transcribe gpt-realtime-whisper', null, '官网估算 $0.017 / 分钟')
  gpt('gpt-transcribe', null, '官网估算 $0.0045 / 分钟')
  const transcribe = '每百万 Token · 音频输入 $6，文本输入 $2.50，文本输出 $10 · 估算 $0.006 / 分钟'
  const short = '每百万 Token · 音频输入 $3，文本输入 $1.25，文本输出 $5 · 估算 $0.003 / 分钟'
  gpt('gpt-4o-transcribe gpt-4o-transcribe-diarize', null, transcribe, '2027-02-26')
  gpt('gpt-4o-mini-transcribe gpt-4o-mini-transcribe-2025-12-15', null, short, '2027-02-26')
  gpt('gpt-4o-mini-transcribe-2025-03-20', null, short, '2027-01-20')
  gpt('whisper-1', null, '官网估算 $0.006 / 分钟', '2027-02-26')
  const audio = '每百万 Token（输入 / 输出）· 音频 $32 / $64 · 文本 $2.50 / $10'
  gpt('gpt-audio-1.5', null, audio)
  gpt('gpt-audio gpt-audio-2025-08-28', null, audio, '2027-01-20')
  gpt('gpt-audio-mini gpt-audio-mini-2025-12-15', null, '每百万 Token（输入 / 输出）· 音频 $10 / $20 · 文本 $0.60 / $2.40', '2027-01-20')
  gpt('tts-1', null, '$15 / 百万字符', '2027-01-06')
  gpt('tts-1-hd', null, '$30 / 百万字符', '2027-01-06')

  const gemini = writer('google')
  const livePrice = '每百万 Token · 输入文本 $0.75、音频 $3、图像和视频 $1 · 输出文本 $4.50、音频 $12'
  gemini('gemini-live-1', null, livePrice + ' · 隐式缓存命中文本 $0.0375、音频 $0.15、图像和视频 $0.05')
  gemini('gemini-live-duplex-1', null, '按秒结算 · 音频 $0.09 / 分钟，音视频 $0.105 / 分钟 · 每百万思考 Token 输入 $1.5，命中 $0.075，输出 $7.5')
  gemini('gemini-4-live gemini-3.8-live gemini-3.8-live-extended-thinking gemini-3.1-flash-live-preview', null, livePrice)
  gemini('gemini-2.5-flash-native-audio-preview-12-2025', null, '每百万 Token · 输入文本 $0.50、音视频 $3 · 输出文本 $2、音频 $12', '2027-03-31')
  gemini('gemini-nano-banana-3 gemini-nano-banana-2.1', null, '每百万 Token · 输入 $1.50 · 输出文本和思考 $7.50、图像 $30')
  gemini('gemini-3.1-flash-image', null, '每百万 Token · 输入 $0.50 · 输出文本和思考 $3、图像 $60')
  gemini('gemini-3.1-flash-lite-image', null, '每百万 Token · 输入 $0.25 · 输出文本和思考 $1.50、图像 $30')
  gemini('gemini-3-pro-image', null, '每百万 Token · 输入 $2 · 输出文本和思考 $12、图像 $120')
  gemini('gemini-2.5-flash-image', null, '输入 $0.30 / 百万 Token · 输出 $0.039 / 张', '2027-03-15')
  gemini('gemini-omni-1.2-flash', null, '每百万 Token · 输入 $1.50 · 输出文本 $9、视频 $12')
  gemini('genie-4', null, '每百万 Token · 输入 $1.50 · 输出文本 $9、视频（含音频）$17.50')
  gemini('deep-research-preview-04-2026 deep-research-max-preview-04-2026', null, '按实际底层模型标准价收取各轮推理费用，工具另计')
  gemini('lyria-4', null, '$0.10 / 首')
  gemini('lyria-3.5 lyria-3-pro-preview', null, '$0.08 / 首')
  gemini('lyria-3-clip-preview', null, '$0.04 / 首（30 秒）')

  const grok = writer('xai')
  grok('grok-imagine-image-2.0', null, '输入 $0.01 / 张 · 输出 1K / 1.5K / 2K，每张 Low $0.04 / $0.05 / $0.06，Medium $0.06 / $0.07 / $0.08')
  grok('grok-imagine-image grok-imagine-image-2026-03-02', null, '输入 $0.002 / 张 · 输出 1K、2K 均为 $0.02 / 张')
  grok('grok-imagine-video-1.5 grok-imagine-video-1.5-preview grok-imagine-video-1.5-2026-05-30', null, '输入 $0.01 / 张 · 输出 480p / 720p / 1080p 每秒 $0.08 / $0.14 / $0.25')
  grok('grok-imagine-video-1.5-lite', null, '输入 $0.01 / 张 · 输出 480p / 720p / 1080p 每秒 $0.02 / $0.03 / $0.14')
  grok('grok-imagine-video', null, '输入 $0.002 / 张、视频 $0.01 / 秒 · 输出 480p / 720p 每秒 $0.05 / $0.07')
  grok('grok-voice-3.0', null, '语音 $0.08 / 分钟 · 文本输入 $0.004 / 次')
  grok('grok-voice-2.0', null, '已弃用 · 语音 $0.08 / 分钟 · 文本输入 $0.004 / 次')

  grok('speech-to-text', null, '语音识别 · REST $0.10 / 小时，流式 $0.20 / 小时')
  grok('text-to-speech', null, '语音合成 · $15 / 百万字符')

  writer('xiaomi')('mimo-v2.5-asr', null, '中国内地 · 语音识别 ¥0.50 / 小时')
  const glm = writer('zhipu')
  glm('glm-image', null, '图片生成 ¥0.10 / 次')
  glm('cogvideox-3', null, '视频生成 ¥1 / 次')
  glm('glm-tts', null, '合成语音 ¥2 / 万字符')
  glm('glm-tts-clone', null, '音色克隆 ¥6 / 次')
  const qwen = writer('qwen')
  qwen('qwen3.8-omni-flash-realtime', null, '每百万 Token · 输入图文视频 ¥1.50、音频 ¥6 · 输出文本 ¥4.50、音频 ¥12')
  qwen('qwen3.5-omni-plus qwen3.5-omni-plus-2026-03-15', null, '每百万 Token · 输入图文视频 ¥7、音频 ¥53 · 输出文本 ¥40、音频 ¥213')
  qwen('qwen3.5-omni-flash qwen3.5-omni-flash-2026-03-15', null, '每百万 Token · 输入图文视频 ¥2.20、音频 ¥18 · 输出文本 ¥13.30、音频 ¥72')
  qwen('qwen3.5-omni-plus-realtime qwen3.5-omni-plus-realtime-2026-03-15', null, '每百万 Token · 输入图文 ¥10、音频 ¥80 · 输出文本 ¥60、音频 ¥300')
  qwen('qwen3.5-omni-flash-realtime qwen3.5-omni-flash-realtime-2026-03-15', null, '每百万 Token · 输入图文 ¥3.30、音频 ¥27 · 输出文本 ¥20、音频 ¥107')
  qwen('qwen3-vl-embedding qwen2.5-vl-embedding', null, '每百万输入 Token · 文本 ¥0.70、图片和视频 ¥1.80')
}
