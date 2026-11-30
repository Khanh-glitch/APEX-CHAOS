import React, { useEffect, useRef } from 'react';
import './appErrorBoundary.css';

export default function BootRecovery() {
  const button = useRef(null);
  const vietnamese = window.APEX_I18N?.getLanguage?.() === 'vie';
  useEffect(() => { button.current?.focus(); }, []);
  return (
    <main className="apex-fatal-error apex-boot-recovery" role="alert" aria-labelledby="apex-boot-error-title">
      <section className="apex-fatal-card">
        <div className="apex-fatal-mark">APEX CHAOS</div>
        <p className="apex-fatal-kicker">{vietnamese ? 'KẾT NỐI BỊ GIÁN ĐOẠN' : 'LOADING INTERRUPTED'}</p>
        <h1 id="apex-boot-error-title">{vietnamese ? 'Không thể tải trò chơi.' : 'The arena could not load.'}</h1>
        <p className="apex-fatal-body">{vietnamese
          ? 'Kiểm tra kết nối rồi tải lại để thử tiếp. Tiến trình đã lưu trên thiết bị vẫn được giữ.'
          : 'Check your connection and reload to try again. Your saved local progress is kept.'}</p>
        <button ref={button} type="button" className="apex-fatal-reload" onClick={() => window.location.reload()}>
          {vietnamese ? 'TẢI LẠI TRÒ CHƠI' : 'RELOAD GAME'}
        </button>
      </section>
    </main>
  );
}
