import { DatePicker, Segmented, Typography } from 'antd'
import type { RangePickerProps } from 'antd/es/date-picker'
import { useCallback, useState, type ReactNode } from 'react'
import {
  type PeriodKey,
  PERIOD_OPTIONS,
  type RangeSelection,
  type ResolvedRange,
  getRememberedSelection,
  rangeLabel,
  rememberSelection,
  resolveSelection,
  todayInTurkey
} from './reports-model'

const DATE_FORMAT = 'DD.MM.YYYY'

type PickerValue = RangePickerProps['value']

/**
 * Özel aralık seçicisinin değeri (antd'nin kendi tarih nesnesi). Sayfadan veya sekmeden çıkıp dönünce
 * seçici boş görünmesin diye seçimle birlikte bellekte tutulur.
 */
let rememberedPickerValue: PickerValue = null

export interface ReportRangeState {
  selection: RangeSelection
  resolved: ResolvedRange
  /** "ab|cd" biçiminde aralık anahtarı; aralık geçersizse null (yükleme yapılmaz). */
  rangeKey: string | null
  pickerValue: PickerValue
  select: (next: RangeSelection, picker?: PickerValue) => void
}

/**
 * Raporlar sayfasının ortak tarih aralığı. Tüm sekmeler aynı hatırlanan seçimi kullanır: bir sekmede
 * dönem değişince diğerine geçildiğinde de aynı dönem görünür.
 */
export function useReportRange(): ReportRangeState {
  const [selection, setSelection] = useState<RangeSelection>(getRememberedSelection)
  const [pickerValue, setPickerValue] = useState<PickerValue>(rememberedPickerValue)
  const resolved = resolveSelection(selection, todayInTurkey())
  const rangeKey = resolved.ok ? `${resolved.range.startDate}|${resolved.range.endDate}` : null
  const select = useCallback((next: RangeSelection, picker?: PickerValue): void => {
    rememberSelection(next)
    setSelection(next)
    if (picker !== undefined) {
      rememberedPickerValue = picker
      setPickerValue(picker)
    }
  }, [])
  return { selection, resolved, rangeKey, pickerValue, select }
}

/**
 * Dönem seçim satırı: hazır dönemler, özel aralık, kapsanan günler; sağda sekmenin eylemleri
 * (ör. "Dışa aktar"). Özel aralık eksik veya tersse altında ne yapılacağını söyler.
 */
export function PeriodBar({
  range,
  children
}: {
  range: ReportRangeState
  children?: ReactNode
}): React.JSX.Element {
  const { selection, resolved, pickerValue, select } = range
  const showHint = selection.period === 'custom' && !resolved.ok
  const customFilled = selection.custom.from !== '' || selection.custom.to !== ''
  return (
    <>
      <section aria-label="Dönem" className="mht-dash-actions">
        <Segmented<PeriodKey>
          options={[...PERIOD_OPTIONS]}
          value={selection.period}
          onChange={(period) => {
            select({ ...selection, period })
          }}
        />
        {selection.period === 'custom' ? (
          <DatePicker.RangePicker
            format={DATE_FORMAT}
            placeholder={['Başlangıç tarihi', 'Bitiş tarihi']}
            aria-label="Tarih aralığı"
            value={pickerValue}
            status={showHint && customFilled ? 'error' : undefined}
            onChange={(dates, [from, to]) => {
              select({ ...selection, custom: { from, to } }, dates)
            }}
          />
        ) : null}
        {/* Hazır dönemin hangi günleri kapsadığı; özel aralıkta tarihler seçicide görünür. */}
        {resolved.ok && selection.period !== 'custom' ? (
          <Typography.Text type="secondary">{rangeLabel(resolved.range)}</Typography.Text>
        ) : null}
        <div style={{ flex: 1 }} />
        {children}
      </section>
      {!resolved.ok && selection.period === 'custom' ? (
        <Typography.Text type={customFilled ? 'danger' : 'secondary'}>
          {resolved.message}
        </Typography.Text>
      ) : null}
    </>
  )
}
