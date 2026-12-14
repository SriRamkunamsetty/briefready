import type { Analysis, Notice } from '@/domain/analysis';

export function Notices({
  notices,
  injection = [],
}: {
  notices: Notice[];
  injection?: Analysis['injection'];
}) {
  if (notices.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      {notices.map((notice) => (
        <div
          key={notice.code + notice.message}
          role={notice.level === 'warning' ? 'alert' : 'status'}
          data-testid={`notice-${notice.code}`}
          className="card"
          style={{
            borderColor: notice.level === 'warning' ? 'var(--unclear-line)' : 'var(--line)',
            background: notice.level === 'warning' ? 'var(--unclear-bg)' : 'var(--surface)',
            color: notice.level === 'warning' ? 'var(--unclear-fg)' : 'var(--ink)',
          }}
        >
          <p>
            <strong>{notice.level === 'warning' ? 'Please note: ' : 'Note: '}</strong>
            {notice.message}
          </p>
          {notice.code === 'injection' && injection.length > 0 && (
            <ul className="mt-2 list-disc pl-5">
              {injection.slice(0, 5).map((finding) => (
                <li key={finding.start}>
                  <q>{finding.text}</q>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}
