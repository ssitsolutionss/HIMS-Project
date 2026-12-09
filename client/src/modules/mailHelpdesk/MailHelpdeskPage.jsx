import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

export default function MailHelpdeskPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [tab, setTab] = useState('mail');
  const [messages, setMessages] = useState([]);
  const [tickets, setTickets] = useState([]);

  useEffect(() => {
    Promise.all([
      apiFetch('/api/mail/messages?folder=inbox&limit=100'),
      apiFetch('/api/helpdesk/tickets/my?domain=IT&limit=100')
    ]).then(([mailRes, ticketRes]) => {
      if (mailRes.success) setMessages(mailRes.conversations || mailRes.messages || []);
      else showToast(mailRes.message || 'Could not load inbox.', 'error');
      if (ticketRes.success) setTickets(ticketRes.tickets || []);
      else showToast(ticketRes.message || 'Could not load your helpdesk tickets.', 'error');
    }).catch(() => showToast('Could not connect to mail and helpdesk services.', 'error'));
  }, [showToast]);

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" onClick={() => setTab('mail')} style={{ padding: '4px 12px', background: tab === 'mail' ? '#1565c0' : '#e2e8f0', color: tab === 'mail' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
            Mail Inbox ({messages.length})
          </button>
          <button type="button" onClick={() => setTab('tickets')} style={{ padding: '4px 12px', background: tab === 'tickets' ? '#1565c0' : '#e2e8f0', color: tab === 'tickets' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
            Helpdesk Tickets ({tickets.length})
          </button>
        </div>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>
      <div className="hims-workspace">
        <WindowFrame title="Internal Mail & Helpdesk" iconClass="fa-solid fa-envelope">
          {tab === 'mail' ? (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <thead>
                <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>From</th>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Subject</th>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Date</th>
                </tr>
              </thead>
              <tbody>
                {messages.map((m, i) => (
                  <tr key={m.id || i}>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{m.sender_username || m.from || '-'}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{m.subject || '-'}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{m.latest_date || m.sent_at || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <thead>
                <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Ticket No</th>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Title</th>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((t, i) => (
                  <tr key={t.id || i}>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{t.ticket_no || t.id}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{t.title || t.subject || '-'}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{t.status || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </WindowFrame>
      </div>
      <div className="hims-statusbar"><span>Mail &amp; Helpdesk — React</span><span>MGU Hospital HIMS</span></div>
    </div>
  );
}
