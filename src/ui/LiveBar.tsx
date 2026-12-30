import type { LiveCount } from '../useLiveCount'

/** Starts and steers the simulated election night. */
export function LiveBar({ live, counted }: { live: LiveCount; counted: number }) {
  const { state } = live
  if (!state) {
    return (
      <button type="button" className="live-start" onClick={live.start}>
        <Icon d="M8 5l11 7-11 7z" />
        จำลองนับสด
      </button>
    )
  }
  const share = Math.floor(counted * 100)
  return (
    <div className="live" role="group" aria-label="จำลองนับสด">
      <div className="live-status">
        <span>
          นับแล้ว <strong>{share}%</strong>
        </span>
        <span
          className="live-track"
          role="progressbar"
          aria-label="นับคะแนนแล้ว"
          aria-valuenow={share}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span style={{ width: `${counted * 100}%` }} />
        </span>
      </div>
      <button type="button" aria-label={state.playing ? 'หยุดชั่วคราว' : 'นับต่อ'} onClick={live.toggle}>
        <Icon d={state.playing ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M8 5l11 7-11 7z'} />
      </button>
      <button type="button" aria-label="ข้ามไปผลสุดท้าย" onClick={live.stop}>
        <Icon d="M5 5l9 7-9 7zM16 5h3v14h-3z" />
      </button>
    </div>
  )
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path d={d} fill="currentColor" />
    </svg>
  )
}
