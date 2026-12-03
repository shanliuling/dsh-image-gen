import { useId, type FC } from 'react'
import type { StudioWatermark, StudioWatermarkCapability } from '../shared.js'
import { pickLocaleText, type AppLanguage } from '../app-language.js'

const REASONS: Record<string, Record<AppLanguage, string>> = {
  'channel-unconfirmed': { zh: '此渠道尚未确认水印支持，可按接口文档配置对应操作的水印字段。', en: 'Watermark support is unconfirmed. Configure the matching operation using the channel documentation.', ru: 'Поддержка водяных знаков в этом канале не подтверждена — поля водяного знака настраиваются по документации канала для нужной операции.' },
  'model-unconfirmed': { zh: '当前模型尚未确认水印支持。', en: 'Watermark support is unconfirmed for this model.', ru: 'Поддержка водяных знаков для этой модели не подтверждена.' },
  'account-unconfirmed': { zh: '此接口的水印参数和账号开通条件尚未确认。', en: 'The watermark parameter and account requirements are unconfirmed for this API.', ru: 'Параметры водяного знака этого эндпоинта и условия подключения аккаунта не подтверждены.' },
  'edit-format': { zh: '当前图生图请求格式不支持已配置的水印字段。', en: 'The configured watermark field is unavailable in this editing format.', ru: 'В выбранном формате правки картинки поле водяного знака недоступно.' },
  'no-api-control': { zh: '此接口没有已确认的可见水印开关。', en: 'No visible-watermark control has been confirmed for this API.', ru: 'Для этого эндпоинта переключатель видимого водяного знака не подтверждён.' },
}

/** All control copy in one locale-keyed table; Chinese is the source language. */
const COPY = {
  zh: {
    label: '可见水印',
    tooltip: '控制生成图片时添加的可见水印。',
    channelDefault: '渠道默认',
    off: '关闭',
    on: '开启',
    supportUnconfirmed: '支持未确认',
    noConfirmedControl: '无已确认开关',
  },
  en: {
    label: 'Visible watermark',
    tooltip: 'Controls the visible watermark added during generation.',
    channelDefault: 'Channel default',
    off: 'Off',
    on: 'On',
    supportUnconfirmed: 'Support unconfirmed',
    noConfirmedControl: 'No confirmed control',
  },
  ru: {
    label: 'Видимый водяной знак',
    tooltip: 'Управляет видимым водяным знаком, который добавляется при генерации.',
    channelDefault: 'Как в канале',
    off: 'Выключен',
    on: 'Включён',
    supportUnconfirmed: 'Поддержка не подтверждена',
    noConfirmedControl: 'Нет подтверждённого переключателя',
  },
} as const

/** Keep the control discoverable while clearly distinguishing confirmed and unknown contracts. */
export const WatermarkControl: FC<{
  capability: StudioWatermarkCapability
  value: StudioWatermark
  onChange(value: StudioWatermark): void
  lang: AppLanguage
}> = ({ capability, value, onChange, lang }) => {
  const noteId = useId()
  const copy = COPY[lang]
  const supported = capability.status === 'supported'
  const reason = pickLocaleText(REASONS[(capability.reason ?? 'channel-unconfirmed') as keyof typeof REASONS] ?? REASONS['channel-unconfirmed']!, lang)
  return <label className="dsh-ig-field-select">
    <span id={`${noteId}-label`}>{copy.label}</span>
    <select value={supported ? value : 'default'} disabled={!supported} aria-labelledby={`${noteId}-label`} aria-describedby={supported ? undefined : noteId}
      title={supported ? copy.tooltip : reason}
      onChange={event => onChange(event.target.value as StudioWatermark)}>
      {supported ? <>
        <option value="default">{copy.channelDefault}</option>
        <option value="off">{copy.off}</option>
        <option value="on">{copy.on}</option>
      </> : <option value="default">{capability.status === 'unknown'
        ? copy.supportUnconfirmed
        : copy.noConfirmedControl}</option>}
    </select>
    {!supported ? <small id={noteId} className="dsh-ig-inline-note">{reason}</small> : null}
  </label>
}
