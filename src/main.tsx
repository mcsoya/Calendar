import { useRef, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from 'date-fns'
import { ko } from 'date-fns/locale'
import { holidaysByYear } from './koreanHolidays'
import styles from './calendar.module.css'

const storageKey = 'personal-calendar.records'
const colors = [
  { value: 'mint', label: '민트' },
  { value: 'gold', label: '금색' },
  { value: 'rose', label: '분홍' },
] as const
type RecordColor = typeof colors[number]['value']
type CalendarRecord = { id: string; day: string; title: string; note: string; color: RecordColor; tags?: string[]; time?: string; important?: boolean }
const dateKey = (day: Date) => format(day, 'yyyy-MM-dd')
const dateLabel = (day: Date) => format(day, 'M월 d일 EEEE', { locale: ko })
const holidayFor = (day: Date) => holidaysByYear[day.getFullYear()]?.[format(day, 'MM-dd')]
function readRecords(): { records: CalendarRecord[]; error: string } {
  try {
    const raw = localStorage.getItem(storageKey)
    const records: unknown = raw === null ? [] : JSON.parse(raw)
    if (!Array.isArray(records) || !records.every((record) =>
      record && ['id', 'day', 'title', 'note'].every((key) => typeof record[key] === 'string') &&
      colors.some(({ value }) => value === record.color) &&
      (record.important === undefined || typeof record.important === 'boolean') &&
      (record.time === undefined || (typeof record.time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(record.time))) &&
      (record.tags === undefined || (Array.isArray(record.tags) && record.tags.every((tag: unknown) => typeof tag === 'string'))),
    )) throw new Error('Invalid records')
    return { records, error: '' }
  } catch {
    return { records: [], error: '저장한 기록을 불러오지 못했습니다. 페이지를 새로고침해 주세요.' }
  }
}

function App() {
  const today = new Date()
  const [month, setMonth] = useState(() => startOfMonth(today))
  const [selected, setSelected] = useState(today)
  const [initial] = useState(readRecords)
  const [records, setRecords] = useState(initial.records)
  const [error, setError] = useState(initial.error)
  const [draft, setDraft] = useState<CalendarRecord>()
  const [deleting, setDeleting] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const days = eachDayOfInterval({ start: startOfWeek(month), end: endOfWeek(endOfMonth(month)) })
  const recordsByDay = Map.groupBy(records, (record) => record.day)
  for (const entries of recordsByDay.values()) {
    entries.sort((a, b) => (a.time ?? '24:00').localeCompare(b.time ?? '24:00'))
  }
  const selectedRecords = recordsByDay.get(dateKey(selected)) ?? []
  const selectedHoliday = holidayFor(selected)
  function selectDate(day: Date) {
    setSelected(day)
    setMonth(startOfMonth(day))
  }

  function openEditor(record?: CalendarRecord) {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setDeleting(false)
    setError(initial.error)
    setDraft(record ?? { id: '', day: dateKey(selected), title: '', note: '', color: 'mint' })
    dialog.current?.showModal()
    requestAnimationFrame(() => dialog.current?.querySelector('input')?.focus())
  }

  function persist(next: CalendarRecord[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      setRecords(next)
      setError('')
      dialog.current?.close()
    } catch {
      setError('기록을 저장하지 못했습니다. 브라우저의 저장 공간 설정을 확인해 주세요.')
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft || initial.error) return
    const title = draft.title.trim()
    if (!title) {
      setError('제목을 입력해 주세요.')
      dialog.current?.querySelector('input')?.focus()
      return
    }
    const updated = { ...draft, title, note: draft.note.trim() }
    persist(draft.id
      ? records.map((record) => record.id === draft.id ? updated : record)
      : [...records, { ...updated, id: crypto.randomUUID() }])
  }

  return (
    <main className={styles.shell}>
      <header className={styles.hero}>
        <div className={styles.brand}><span className={styles.mark} aria-hidden="true" /> CALENDAR</div>
        <h1>나의 달력</h1>
        <p>날짜를 선택하고 기억하고 싶은 일을 남겨보세요.</p>
      </header>
      {initial.error && <p role="alert" className={styles.error}>{initial.error}</p>}
      <div className={styles.layout}>
        <section className={styles.calendar} aria-label="월간 달력">
          <header className={styles.toolbar}>
            <h2 aria-live="polite">{format(month, 'yyyy년 M월')}</h2>
            <div className={styles.controls}>
              <button type="button" onClick={() => selectDate(today)}>오늘</button>
              <button type="button" aria-label="이전 달" onClick={() => setMonth(addMonths(month, -1))}>‹</button>
              <button type="button" aria-label="다음 달" onClick={() => setMonth(addMonths(month, 1))}>›</button>
            </div>
          </header>
          <div className={styles.weekdays} aria-hidden="true">
            {['일', '월', '화', '수', '목', '금', '토'].map((day) => <span key={day}>{day}</span>)}
          </div>
          <div className={styles.grid}>
            {days.map((day) => {
              const key = dateKey(day)
              const entries = recordsByDay.get(key) ?? []
              const holiday = holidayFor(day)
              const importantCount = entries.filter((record) => record.important).length
              return (
                <button key={key} type="button" className={styles.day}
                  data-outside={!isSameMonth(day, month)}
                  data-red-day={day.getDay() === 0 || !!holiday}
                  aria-current={key === dateKey(today) ? 'date' : undefined}
                  aria-pressed={key === dateKey(selected)}
                  aria-label={[
                    dateLabel(day),
                    ...(holiday ? [holiday] : []),
                    `기록 ${entries.length}개`,
                    ...(importantCount ? [`중요 일정 ${importantCount}개`] : []),
                    ...entries.slice(0, 2).map(({ time, title }) => time ? `${time} ${title}` : title),
                  ].join(', ')}
                  onClick={() => selectDate(day)}>
                  <span className={styles.dayHeader} data-holiday={!!holiday} data-has-records={entries.length > 0}>
                    <span className={styles.number}>{day.getDate()}</span>
                    {holiday && <span className={styles.holidayName} title={holiday}>{holiday.split(' (')[0]}</span>}
                  </span>
                  {entries.slice(0, 2).map((record) =>
                    <span className={styles.chip} data-color={record.color} data-timed={!!record.time}
                      data-important={!!record.important} key={record.id}>
                      {record.time && <time className={styles.chipTime} dateTime={record.time}>{record.time}</time>}
                      <span className={styles.chipTitle}>
                        {record.important && <span className={styles.priorityStar} aria-hidden="true">★ </span>}
                        {record.title}
                      </span>
                    </span>,
                  )}
                  {entries.length > 2 && <span className={styles.more}>
                    +{entries.length - 2}
                    {entries.slice(2).some((record) => record.important) && <span className={styles.priorityStar} aria-hidden="true"> ★</span>}
                  </span>}
                </button>
              )
            })}
          </div>
          {!holidaysByYear[month.getFullYear()] && <p className={styles.holidayNotice}>공휴일 자료는 2026~2027년을 지원해요.</p>}
        </section>
        <section className={styles.details} aria-labelledby="selected-date">
          <header className={styles.detailHeader}>
            <h2 id="selected-date" aria-live="polite">{dateLabel(selected)}</h2>
            <span>{selectedRecords.length}개의 기록</span>
          </header>
          {selectedHoliday && <p className={styles.selectedHoliday}>{selectedHoliday}</p>}
          <button className={styles.primary} type="button" id="add-record" disabled={!!initial.error} onClick={() => openEditor()}>+ 기록 추가</button>
          {selectedRecords.length ? (
            <ul className={styles.records}>
              {selectedRecords.map((record) => (
                <li key={record.id}>
                  <button type="button" className={styles.record} data-important={!!record.important} onClick={() => openEditor(record)}>
                    <span className={styles.recordDot} data-color={record.color} />
                    <span>
                      <span className={styles.recordHeading}>
                        {record.time && <time className={styles.recordTime} dateTime={record.time}>{record.time}</time>}
                        <strong>{record.title}</strong>
                        {record.important && <span className={styles.priorityLabel}>★ 중요</span>}
                      </span>
                      {record.note && <small>{record.note}</small>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className={styles.empty}>이 날에 남긴 기록이 없어요.</p>}
        </section>
      </div>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby="editor-title" onClose={() => {
        setDraft(undefined)
        setDeleting(false)
        const previous = trigger.current
        requestAnimationFrame(() => {
          if (previous?.isConnected) previous.focus()
          else document.getElementById('add-record')?.focus()
        })
      }}>
        {draft && <form onSubmit={save}>
          <header className={styles.editorHeader}>
            <div>
              <time className={styles.editorDate} dateTime={draft.day}>
                {format(selected, 'yyyy년 M월 d일 EEEE', { locale: ko })}
              </time>
              <h2 id="editor-title">{deleting ? '기록을 삭제할까요?' : draft.id ? '기록 수정' : '기록 추가'}</h2>
            </div>
            <button className={styles.closeEditor} type="button" aria-label="편집 창 닫기" onClick={() => dialog.current?.close()}>
              <span aria-hidden="true">×</span>
            </button>
          </header>
          {deleting ? <>
            <div className={styles.editorBody}>
              <p className={styles.deleteTitle}>{draft.title}</p>
              {error && <p className={styles.error} role="alert">{error}</p>}
            </div>
            <div className={styles.actions}>
              <button type="button" onClick={() => setDeleting(false)}>돌아가기</button>
              <button type="button" className={styles.danger} onClick={() => persist(records.filter(({ id }) => id !== draft.id))}>삭제 확인</button>
            </div>
          </> : <>
            <div className={styles.editorBody}>
              <div className={styles.editorFields}>
                <label className={styles.field}>제목
                  <input required maxLength={100} placeholder="예: 책 반납" value={draft.title}
                    onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
                </label>
                <label className={styles.field}>
                  <span>시작 시간 <span className={styles.optional}>선택</span></span>
                  <input type="time" value={draft.time ?? ''} onChange={(event) =>
                    setDraft({ ...draft, time: event.target.value || undefined })
                  } />
                </label>
                <label className={`${styles.field} ${styles.noteField}`}>
                  <span>메모 <span className={styles.optional}>선택</span></span>
                  <textarea maxLength={2000} rows={3} placeholder="기억해 둘 내용을 적어보세요" value={draft.note}
                    onChange={(event) => setDraft({ ...draft, note: event.target.value })} />
                </label>
              </div>
              <div className={styles.recordOptions}>
                <label className={styles.field}>
                  색상
                  <span className={styles.colorPicker} data-color={draft.color}>
                    <span className={styles.swatch} aria-hidden="true" />
                    <select value={draft.color} onChange={(event) => {
                      const color = colors.find(({ value }) => value === event.target.value)
                      if (color) setDraft({ ...draft, color: color.value })
                    }}>
                      {colors.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </span>
                </label>
                <label className={styles.priorityOption}>
                  <input type="checkbox" checked={!!draft.important}
                    onChange={(event) => setDraft({ ...draft, important: event.target.checked })} />
                  중요 일정
                </label>
              </div>
              {error && <p className={styles.error} role="alert">{error}</p>}
            </div>
            <div className={styles.actions}>
              {draft.id && <button type="button" className={styles.danger} onClick={() => setDeleting(true)}>삭제</button>}
              <button type="button" onClick={() => dialog.current?.close()}>취소</button>
              <button className={styles.primary} type="submit">{draft.id ? '변경 사항 저장' : '기록 저장'}</button>
            </div>
          </>}
        </form>}
      </dialog>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
