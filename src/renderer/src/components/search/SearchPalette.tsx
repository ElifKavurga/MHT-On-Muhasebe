import { SearchOutlined } from '@ant-design/icons'
import { Input, Modal, Typography } from 'antd'
import type { InputRef } from 'antd'
import { Fragment, useEffect, useRef, useState, type RefObject } from 'react'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import {
  MIN_SEARCH_LENGTH,
  type RecordSearchOutcome,
  type SearchEntry,
  commandEntries,
  moveSelection,
  searchRecords
} from './search-model'
import './search.css'

const DEBOUNCE_MS = 250

interface SearchPaletteProps {
  open: boolean
  onClose: () => void
  onSelect: (entry: SearchEntry) => void
}

/** Ctrl+K penceresi: yazdıkça arar, ↑/↓ ile gezilir, Enter ile açılır, Esc ile kapanır. */
export function SearchPalette({ open, onClose, onSelect }: SearchPaletteProps): React.JSX.Element {
  const inputRef = useRef<InputRef>(null)
  return (
    <Modal
      open={open}
      title="Ara"
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      width={640}
      style={{ top: 72 }}
      afterOpenChange={(visible) => {
        if (visible) inputRef.current?.focus()
      }}
    >
      <PaletteBody inputRef={inputRef} onSelect={onSelect} />
    </Modal>
  )
}

function PaletteBody({
  inputRef,
  onSelect
}: {
  inputRef: RefObject<InputRef | null>
  onSelect: (entry: SearchEntry) => void
}): React.JSX.Element {
  const [text, setText] = useState('')
  const [index, setIndex] = useState(0)
  const [retry, setRetry] = useState(0)
  const [loaded, setLoaded] = useState<{ key: string; outcome: RecordSearchOutcome } | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const query = text.trim()
  const searching = query.length >= MIN_SEARCH_LENGTH
  const requestKey = JSON.stringify([query, retry])

  useEffect(() => {
    if (!searching) return
    let cancelled = false
    const timer = setTimeout(() => {
      void searchRecords(window.api, query).then((outcome) => {
        if (!cancelled) setLoaded({ key: requestKey, outcome })
      })
    }, DEBOUNCE_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, requestKey, searching])

  const outcome = searching && loaded?.key === requestKey ? loaded.outcome : null
  const loading = searching && outcome === null
  // Kayıtlar gelmeden Enter yanlış satırı açmasın diye yüklenirken seçilebilir satır yoktur.
  const entries = loading ? [] : [...(outcome?.ok ? outcome.entries : []), ...commandEntries(query)]
  const selected = Math.min(index, Math.max(entries.length - 1, 0))
  const active = entries[selected]

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  return (
    <>
      <Input
        ref={inputRef}
        autoFocus
        allowClear
        prefix={<SearchOutlined />}
        placeholder="Cari adı, fatura numarası, ürün adı veya barkod"
        aria-label="Genel arama"
        aria-controls="mht-search-results"
        aria-activedescendant={active ? `mht-search-${active.key}` : undefined}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setIndex(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            setIndex(moveSelection(selected, e.key === 'ArrowDown' ? 1 : -1, entries.length))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            if (active) onSelect(active)
          }
        }}
      />
      {loading ? <LoadingState message="Aranıyor" /> : null}
      {outcome && !outcome.ok ? (
        <div style={{ paddingTop: 8 }}>
          <ErrorState
            message={outcome.message}
            onRetry={() => {
              setRetry((n) => n + 1)
            }}
          />
        </div>
      ) : null}
      {outcome?.ok && outcome.entries.length === 0 ? (
        <Typography.Paragraph type="secondary" style={{ margin: '12px 0 0' }}>
          Aramaya uyan cari, fatura veya ürün bulunamadı
        </Typography.Paragraph>
      ) : null}
      <div
        ref={listRef}
        id="mht-search-results"
        role="listbox"
        aria-label="Arama sonuçları"
        className="mht-search-results"
      >
        {entries.map((entry, i) => (
          <Fragment key={entry.key}>
            {entry.group !== entries[i - 1]?.group ? (
              <div role="presentation" className="mht-search-group">
                {entry.group}
              </div>
            ) : null}
            <div
              id={`mht-search-${entry.key}`}
              role="option"
              aria-selected={i === selected}
              className="mht-search-option"
              onMouseMove={() => {
                setIndex(i)
              }}
              onClick={() => {
                onSelect(entry)
              }}
            >
              <span className="mht-search-title" title={entry.title}>
                {entry.title}
              </span>
              <span className="mht-search-detail">{entry.detail}</span>
            </div>
          </Fragment>
        ))}
      </div>
    </>
  )
}
