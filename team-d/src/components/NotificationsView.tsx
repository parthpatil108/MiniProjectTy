// Team D (UI): Shows real-time outbox events streamed from Team C via the BFF SSE bridge.
import React from 'react';

export interface LiveEventItem {
  sequence: number;
  action: string;
  entity_table: string;
  entity_id: string;
  timestamp: string;
}

export const NotificationsView: React.FC<{ events: LiveEventItem[] }> = ({ events }) => {
  return (
    <div>
      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <h1>Live Outbox Notifications</h1>
        <p className="sub">Real-time events streamed from Team C outbox via Team D SSE bridge.</p>
      </div>
      <div className="card">
        {events.length === 0 ? (
          <p className="muted">No live events received yet in this session.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Seq</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev) => (
                <tr key={ev.sequence}>
                  <td className="mono">#{ev.sequence}</td>
                  <td><span className="badge badge-success">{ev.action}</span></td>
                  <td className="mono">{ev.entity_table}:{ev.entity_id}</td>
                  <td className="mono small">{ev.timestamp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
