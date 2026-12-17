import { Info, ShieldAlert, TriangleAlert } from 'lucide-react';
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
      {notices.map((notice) => {
        const warning = notice.level === 'warning';
        const Icon = notice.code === 'injection' ? ShieldAlert : warning ? TriangleAlert : Info;
        return (
          <div
            key={notice.code + notice.message}
            role={warning ? 'alert' : 'status'}
            data-testid={`notice-${notice.code}`}
            className="flex gap-3 rounded-2xl border p-4"
            style={{
              borderColor: warning ? 'var(--unclear-line)' : 'var(--border)',
              background: warning ? 'var(--unclear-bg)' : 'var(--surface)',
              color: warning ? 'var(--unclear-fg)' : 'var(--ink)',
            }}
          >
            <Icon size={20} aria-hidden="true" className="mt-0.5 flex-none" />
            <div>
              <p>
                <strong>{warning ? 'Please note: ' : 'Note: '}</strong>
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
          </div>
        );
      })}
    </div>
  );
}
