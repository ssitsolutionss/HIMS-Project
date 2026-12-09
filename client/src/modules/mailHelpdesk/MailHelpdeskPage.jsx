import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

export default function MailHelpdeskPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [tab, setTab] = useState('mail');
  const [folder, setFolder] = useState('inbox');
  const [mailSearch, setMailSearch] = useState('');
  const [messages, setMessages] = useState([]);
  const [conversation, setConversation] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [users, setUsers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState([]);
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composePriority, setComposePriority] = useState('Normal');
  const [ticketMode, setTicketMode] = useState('my');
  const [ticketDomain, setTicketDomain] = useState('IT');
  const [ticketSearch, setTicketSearch] = useState('');
  const [tickets, setTickets] = useState([]);
  const [ticketDetails, setTicketDetails] = useState(null);
  const [ticketComment, setTicketComment] = useState('');
  const [ticketCreateOpen, setTicketCreateOpen] = useState(false);
  const [ticketForm, setTicketForm] = useState({ categoryId: '', categoryName: '', subject: '', description: '', priority: 'Normal' });

  const loadMessages = async () => {
    const params = new URLSearchParams({ folder, search: mailSearch.trim(), limit: '100' });
    const res = await apiFetch(`/api/mail/messages?${params.toString()}`);
    if (!res.success) {
      showToast(res.message || 'Could not load messages.', 'error');
      return;
    }
    setMessages(res.conversations || res.messages || []);
  };

  const loadTickets = async () => {
    const params = new URLSearchParams({ domain: ticketDomain, search: ticketSearch.trim(), limit: '100' });
    const res = await apiFetch(`/api/helpdesk/tickets/${ticketMode}?${params.toString()}`);
    if (!res.success) {
      setTickets([]);
      showToast(res.message || 'Could not load tickets for this view.', 'error');
      return;
    }
    setTickets(res.tickets || []);
  };

  useEffect(() => { loadMessages().catch(() => showToast('Could not connect to mail services.', 'error')); }, [folder]);
  useEffect(() => { loadTickets().catch(() => showToast('Could not connect to helpdesk services.', 'error')); }, [ticketMode, ticketDomain]);
  useEffect(() => {
    Promise.all([apiFetch('/api/mail-helpdesk/users'), apiFetch('/api/helpdesk/categories?all=true')]).then(([userRes, categoryRes]) => {
      if (userRes.success) setUsers(userRes.users || []);
      if (categoryRes.success) setCategories(categoryRes.categories || []);
    }).catch(() => showToast('Could not load mail recipients and helpdesk categories.', 'error'));
  }, [showToast]);

  const openConversation = async (item) => {
    const res = await apiFetch(`/api/mail/conversations/${encodeURIComponent(item.thread_id || item.message_id)}`);
    if (!res.success) {
      showToast(res.message || 'Could not open conversation.', 'error');
      return;
    }
    setConversation(res);
    setReplyText('');
    loadMessages();
  };

  const sendReply = async () => {
    if (!conversation || !replyText.trim()) return;
    const res = await apiFetch(`/api/mail/conversations/${encodeURIComponent(conversation.threadId)}/reply`, { method: 'POST', body: { body: replyText.trim() } });
    if (!res.success) {
      showToast(res.message || 'Reply failed.', 'error');
      return;
    }
    setReplyText('');
    showToast('Reply sent.', 'success');
    await openConversation({ thread_id: conversation.threadId });
  };

  const actOnMessage = async (action) => {
    const message = conversation?.messages?.[conversation.messages.length - 1];
    if (!message?.id) return;
    const res = await apiFetch(`/api/mail/messages/${message.id}/${action}`, { method: 'POST', body: {} });
    if (!res.success) {
      showToast(res.message || `Could not ${action} message.`, 'error');
      return;
    }
    showToast(`Message ${action}d.`, 'success');
    setConversation(null);
    await loadMessages();
  };

  const sendMail = async (isDraft = false) => {
    if (!composeSubject.trim() || (!isDraft && composeTo.length === 0)) {
      showToast('Subject and at least one recipient are required to send.', 'warning');
      return;
    }
    const res = await apiFetch('/api/mail/messages/compose', {
      method: 'POST',
      body: { toUserIds: composeTo.map(Number), subject: composeSubject.trim(), body: composeBody, priority: composePriority, isDraft }
    });
    if (!res.success) {
      showToast(res.message || 'Could not send message.', 'error');
      return;
    }
    setComposeOpen(false);
    setComposeTo([]);
    setComposeSubject('');
    setComposeBody('');
    showToast(res.message || 'Message sent.', 'success');
    await loadMessages();
  };

  const openTicket = async (ticket) => {
    const res = await apiFetch(`/api/helpdesk/tickets/${ticket.id}`);
    if (!res.success) {
      showToast(res.message || 'Could not open ticket.', 'error');
      return;
    }
    setTicketDetails(res);
  };

  const createTicket = async (event) => {
    event.preventDefault();
    const category = categories.find((item) => String(item.id) === String(ticketForm.categoryId));
    const res = await apiFetch('/api/helpdesk/tickets', {
      method: 'POST',
      body: { ...ticketForm, categoryId: ticketForm.categoryId || null, categoryName: category?.name || ticketForm.categoryName, domain: ticketDomain }
    });
    if (!res.success) {
      showToast(res.message || 'Could not create ticket.', 'error');
      return;
    }
    setTicketCreateOpen(false);
    setTicketForm({ categoryId: '', categoryName: '', subject: '', description: '', priority: 'Normal' });
    showToast(`Ticket ${res.ticketNo} created.`, 'success');
    await loadTickets();
  };

  const addTicketComment = async () => {
    if (!ticketDetails || !ticketComment.trim()) return;
    const res = await apiFetch(`/api/helpdesk/tickets/${ticketDetails.ticket.id}/comments`, { method: 'POST', body: { comment: ticketComment.trim() } });
    if (!res.success) {
      showToast(res.message || 'Could not add comment.', 'error');
      return;
    }
    setTicketComment('');
    await openTicket(ticketDetails.ticket);
  };

  const updateTicketStatus = async (status) => {
    if (!ticketDetails) return;
    const res = await apiFetch(`/api/helpdesk/tickets/${ticketDetails.ticket.id}/status`, { method: 'PUT', body: { status } });
    if (!res.success) {
      showToast(res.message || 'Could not update ticket status.', 'error');
      return;
    }
    await openTicket(ticketDetails.ticket);
    await loadTickets();
  };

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
          {tab === 'mail' ? <button type="button" onClick={() => setComposeOpen(true)} style={{ padding: '4px 12px', background: '#15803d', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}><i className="fa-solid fa-pen" /> Compose</button> : <button type="button" onClick={() => setTicketCreateOpen(true)} style={{ padding: '4px 12px', background: '#15803d', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}><i className="fa-solid fa-plus" /> New Ticket</button>}
        </div>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>
      <div className="hims-workspace">
        <WindowFrame title="Internal Mail & Helpdesk" iconClass="fa-solid fa-envelope">
          {tab === 'mail' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px' }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>{['inbox', 'sent', 'drafts', 'starred', 'archive', 'trash'].map((name) => <button key={name} type="button" onClick={() => { setFolder(name); setConversation(null); }} style={{ padding: '4px 9px', background: folder === name ? '#dbeafe' : '#fff', border: '1px solid #cbd5e1', cursor: 'pointer', textTransform: 'capitalize' }}>{name}</button>)}<input value={mailSearch} onChange={(event) => setMailSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') loadMessages(); }} placeholder="Search messages..." style={{ marginLeft: 'auto', padding: '4px 7px' }} /><button type="button" onClick={loadMessages}>Search</button></div>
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
                  <tr key={m.thread_id || m.id || i} onClick={() => openConversation(m)} style={{ cursor: 'pointer', background: m.unread_count ? '#eff6ff' : '#fff' }}>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{m.other_participant_name || m.sender_username || m.from || '-'}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{m.subject || '-'}{m.unread_count ? ` (${m.unread_count} unread)` : ''}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{m.latest_date || m.sent_at || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {conversation && <section style={{ borderTop: '1px solid #94a3b8', paddingTop: '10px' }}><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}><strong>{conversation.subject}</strong><div style={{ display: 'flex', gap: '5px' }}><button type="button" onClick={() => actOnMessage('star')}>Star</button><button type="button" onClick={() => actOnMessage('archive')}>Archive</button><button type="button" onClick={() => actOnMessage('trash')}>Trash</button></div></div>{conversation.messages?.map((message) => <article key={message.id} style={{ borderBottom: '1px solid #e2e8f0', padding: '8px 0' }}><strong>{message.sender_username || 'User'}</strong><div>{message.body}</div></article>)}<div style={{ display: 'flex', gap: '6px', marginTop: '8px' }}><textarea value={replyText} onChange={(event) => setReplyText(event.target.value)} placeholder="Write a reply..." rows={2} style={{ flex: 1 }} /><button type="button" onClick={sendReply}>Reply</button></div></section>}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px' }}>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}><select value={ticketDomain} onChange={(event) => setTicketDomain(event.target.value)}><option>IT</option><option>Maintenance</option></select><select value={ticketMode} onChange={(event) => setTicketMode(event.target.value)}><option value="my">My Tickets</option><option value="assigned">Assigned</option><option value="all">All Tickets</option></select><input value={ticketSearch} onChange={(event) => setTicketSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') loadTickets(); }} placeholder="Search tickets..." /><button type="button" onClick={loadTickets}>Search</button></div>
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
                  <tr key={t.id || i} onClick={() => openTicket(t)} style={{ cursor: 'pointer' }}>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{t.ticket_no || t.id}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{t.subject || t.title || '-'}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{t.status || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {ticketDetails && <section style={{ borderTop: '1px solid #94a3b8', paddingTop: '10px' }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}><strong>{ticketDetails.ticket.ticket_no} · {ticketDetails.ticket.subject}</strong><span>{ticketDetails.ticket.status} · {ticketDetails.ticket.priority}</span></div><p>{ticketDetails.ticket.description}</p>{ticketDetails.activities?.map((activity) => <div key={activity.id} style={{ padding: '5px 0', borderBottom: '1px solid #e2e8f0' }}><strong>{activity.username || 'Staff'}:</strong> {activity.comment || activity.new_value}</div>)}<div style={{ display: 'flex', gap: '6px', marginTop: '8px' }}><textarea value={ticketComment} onChange={(event) => setTicketComment(event.target.value)} placeholder="Add comment..." rows={2} style={{ flex: 1 }} /><button type="button" onClick={addTicketComment}>Comment</button>{ticketDetails.permissions?.canChangeStatus && <select value={ticketDetails.ticket.status} onChange={(event) => updateTicketStatus(event.target.value)}>{['Open', 'Assigned', 'In Progress', 'On Hold', 'Resolved', 'Closed', 'Reopened'].map((status) => <option key={status}>{status}</option>)}</select>}</div></section>}
            </div>
          )}
        </WindowFrame>
      </div>
      <div className="hims-statusbar"><span>Mail &amp; Helpdesk — React</span><span>MGU Hospital HIMS</span></div>
      {composeOpen && <div role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setComposeOpen(false); }} style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(15,23,42,.55)', display: 'grid', placeItems: 'center', padding: '16px' }}><div role="dialog" aria-modal="true" style={{ width: 'min(680px, 100%)', background: '#fff', padding: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}><strong>Compose Message</strong><label>To<select multiple value={composeTo.map(String)} onChange={(event) => setComposeTo(Array.from(event.target.selectedOptions, (option) => option.value))} style={{ display: 'block', width: '100%', minHeight: '100px' }}>{users.map((user) => <option key={user.id} value={user.id}>{user.displayName || user.username}</option>)}</select></label><input value={composeSubject} onChange={(event) => setComposeSubject(event.target.value)} placeholder="Subject" /><select value={composePriority} onChange={(event) => setComposePriority(event.target.value)}><option>Normal</option><option>High</option><option>Low</option></select><textarea value={composeBody} onChange={(event) => setComposeBody(event.target.value)} placeholder="Message" rows={8} /><div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}><button type="button" onClick={() => sendMail(true)}>Save Draft</button><button type="button" onClick={() => sendMail(false)}>Send</button></div></div></div>}
      {ticketCreateOpen && <div role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setTicketCreateOpen(false); }} style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(15,23,42,.55)', display: 'grid', placeItems: 'center', padding: '16px' }}><form onSubmit={createTicket} style={{ width: 'min(620px, 100%)', background: '#fff', padding: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}><strong>New {ticketDomain} Ticket</strong><select value={ticketForm.categoryId} onChange={(event) => setTicketForm({ ...ticketForm, categoryId: event.target.value })}><option value="">Other</option>{categories.filter((category) => category.domain === ticketDomain).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select><input required value={ticketForm.subject} onChange={(event) => setTicketForm({ ...ticketForm, subject: event.target.value })} placeholder="Subject" /><select value={ticketForm.priority} onChange={(event) => setTicketForm({ ...ticketForm, priority: event.target.value })}><option>Low</option><option>Normal</option><option>High</option><option>Urgent</option></select><textarea required value={ticketForm.description} onChange={(event) => setTicketForm({ ...ticketForm, description: event.target.value })} placeholder="Describe the issue..." rows={6} /><div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}><button type="button" onClick={() => setTicketCreateOpen(false)}>Cancel</button><button type="submit">Create Ticket</button></div></form></div>}
    </div>
  );
}
