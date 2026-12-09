import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

const tableStyle = { width: '100%', borderCollapse: 'collapse', fontSize: '12px' };
const cellStyle = { padding: '6px', border: '1px solid #cbd5e1' };

export default function MailHelpdeskWorkspace() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [tab, setTab] = useState('mail');
  const [messages, setMessages] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [mailSearch, setMailSearch] = useState('');
  const [ticketSearch, setTicketSearch] = useState('');
  const [ticketMode, setTicketMode] = useState('my');
  const [ticketDomain, setTicketDomain] = useState('IT');
  const [conversation, setConversation] = useState(null);
  const [ticketDetail, setTicketDetail] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [commentText, setCommentText] = useState('');
  const [composeOpen, setComposeOpen] = useState(false);
  const [recipientQuery, setRecipientQuery] = useState('');
  const [recipientResults, setRecipientResults] = useState([]);
  const [recipientIds, setRecipientIds] = useState([]);
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [ticketFormOpen, setTicketFormOpen] = useState(false);
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketDescription, setTicketDescription] = useState('');
  const [priority, setPriority] = useState('Normal');
  const [busy, setBusy] = useState(false);

  const loadInbox = async (query = mailSearch) => {
    setBusy(true);
    try {
      const params = new URLSearchParams({ folder: 'inbox', search: query.trim(), limit: '100' });
      const res = await apiFetch(`/api/mail/messages?${params.toString()}`);
      if (!res.success) {
        showToast(res.message || 'Could not load inbox.', 'error');
        return;
      }
      setMessages(res.conversations || res.messages || []);
    } catch {
      showToast('Could not connect to mail services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const loadTickets = async (mode = ticketMode, query = ticketSearch, domain = ticketDomain) => {
    setBusy(true);
    try {
      const params = new URLSearchParams({ domain, search: query.trim(), limit: '100' });
      const res = await apiFetch(`/api/helpdesk/tickets/${mode}?${params.toString()}`);
      if (!res.success) {
        showToast(res.message || 'Could not load helpdesk tickets.', 'error');
        return;
      }
      setTickets(res.tickets || []);
    } catch {
      showToast('Could not connect to helpdesk services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    loadInbox('');
    loadTickets('my', '', 'IT');
  }, []);

  const openConversation = async (threadId) => {
    const res = await apiFetch(`/api/mail/conversations/${encodeURIComponent(threadId)}`);
    if (!res.success) {
      showToast(res.message || 'Could not open conversation.', 'error');
      return;
    }
    setConversation(res);
  };

  const performMessageAction = async (messageId, action) => {
    const res = await apiFetch(`/api/mail/messages/${messageId}/${action}`, { method: 'POST', body: {} });
    if (!res.success) {
      showToast(res.message || `Could not ${action} message.`, 'error');
      return;
    }
    showToast(action === 'star' ? 'Star status updated.' : `Message ${action}d.`, 'success');
    setConversation(null);
    await loadInbox();
  };

  const sendReply = async () => {
    if (!conversation || !replyText.trim()) return;
    const res = await apiFetch(`/api/mail/conversations/${encodeURIComponent(conversation.threadId)}/reply`, {
      method: 'POST', body: { body: replyText.trim() }
    });
    if (!res.success) {
      showToast(res.message || 'Reply could not be sent.', 'error');
      return;
    }
    setReplyText('');
    showToast('Reply sent.', 'success');
    await openConversation(conversation.threadId);
    await loadInbox();
  };

  const searchRecipients = async () => {
    const res = await apiFetch(`/api/mail-helpdesk/users?q=${encodeURIComponent(recipientQuery.trim())}`);
    if (!res.success) {
      showToast(res.message || 'Could not search recipients.', 'error');
      return;
    }
    setRecipientResults((res.users || []).filter((user) => String(user.id) !== String(res.currentUser?.id)));
  };

  const toggleRecipient = (userId) => {
    setRecipientIds((ids) => ids.includes(userId) ? ids.filter((id) => id !== userId) : [...ids, userId]);
  };

  const sendMessage = async (event) => {
    event.preventDefault();
    if (recipientIds.length === 0 || !composeSubject.trim() || !composeBody.trim()) {
      showToast('Add a recipient, subject, and message.', 'warning');
      return;
    }
    const res = await apiFetch('/api/mail/messages/compose', {
      method: 'POST', body: { toUserIds: recipientIds, subject: composeSubject.trim(), body: composeBody, isDraft: false }
    });
    if (!res.success) {
      showToast(res.message || 'Message could not be sent.', 'error');
      return;
    }
    showToast('Message sent.', 'success');
    setComposeOpen(false);
    setRecipientIds([]);
    setComposeSubject('');
    setComposeBody('');
    await loadInbox();
  };

  const openTicket = async (ticketId) => {
    const res = await apiFetch(`/api/helpdesk/tickets/${ticketId}`);
    if (!res.success) {
      showToast(res.message || 'Could not open ticket.', 'error');
      return;
    }
    setTicketDetail(res);
  };

  const createTicket = async (event) => {
    event.preventDefault();
    const res = await apiFetch('/api/helpdesk/tickets', {
      method: 'POST',
      body: { subject: ticketSubject.trim(), description: ticketDescription.trim(), priority, domain: ticketDomain }
    });
    if (!res.success) {
      showToast(res.message || 'Ticket could not be created.', 'error');
      return;
    }
    showToast(`Ticket ${res.ticketNo || ''} created.`, 'success');
    setTicketFormOpen(false);
    setTicketSubject('');
    setTicketDescription('');
    await loadTickets();
  };

  const addTicketComment = async () => {
    if (!ticketDetail?.ticket || !commentText.trim()) return;
    const res = await apiFetch(`/api/helpdesk/tickets/${ticketDetail.ticket.id}/comments`, {
      method: 'POST', body: { comment: commentText.trim() }
    });
    if (!res.success) {
      showToast(res.message || 'Comment could not be added.', 'error');
      return;
    }
    setCommentText('');
    await openTicket(ticketDetail.ticket.id);
  };

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" className="menu-btn" onClick={() => setTab('mail')}>Mail ({messages.length})</button>
          <button type="button" className="menu-btn" onClick={() => setTab('tickets')}>Helpdesk ({tickets.length})</button>
        </div>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}><i className="fa-solid fa-xmark" /> Close</button>
      </div>
      <div className="hims-workspace">
        {tab === 'mail' ? (
          <WindowFrame title="Internal Mail" iconClass="fa-solid fa-envelope">
            <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
              <form onSubmit={(event) => { event.preventDefault(); loadInbox(); }} style={{ display: 'flex', gap: '6px', flex: 1 }}><input value={mailSearch} onChange={(event) => setMailSearch(event.target.value)} placeholder="Search inbox..." style={{ flex: 1, padding: '6px 8px' }} /><button type="submit" disabled={busy}>Search</button></form>
              <button type="button" onClick={() => setComposeOpen(true)}>Compose</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: conversation ? 'minmax(280px, 0.8fr) minmax(360px, 1.2fr)' : '1fr', gap: '10px' }}>
              <div style={{ overflow: 'auto', maxHeight: '480px' }}><table style={tableStyle}><thead><tr style={{ background: '#e2e8f0', textAlign: 'left' }}><th style={cellStyle}>From</th><th style={cellStyle}>Subject</th><th style={cellStyle}>Date</th><th style={cellStyle}>Actions</th></tr></thead><tbody>
                {messages.map((message) => <tr key={message.thread_id}><td style={cellStyle}>{message.sender_username || message.other_participant_name || '-'}</td><td style={cellStyle}><button type="button" onClick={() => openConversation(message.thread_id)} style={{ border: 0, background: 'none', color: '#1d4ed8', cursor: 'pointer', textAlign: 'left' }}>{message.subject || '(No subject)'}<br /><small>{message.snippet}</small></button></td><td style={cellStyle}>{message.latest_date || '-'}</td><td style={cellStyle}><button type="button" title="Star" onClick={() => performMessageAction(message.message_id, 'star')}>★</button> <button type="button" onClick={() => performMessageAction(message.message_id, 'archive')}>Archive</button> <button type="button" onClick={() => performMessageAction(message.message_id, 'trash')}>Trash</button></td></tr>)}
                {messages.length === 0 && <tr><td colSpan={4} style={{ ...cellStyle, textAlign: 'center', color: '#64748b' }}>{busy ? 'Loading inbox...' : 'No inbox messages.'}</td></tr>}
              </tbody></table></div>
              {conversation && <section style={{ border: '1px solid #cbd5e1', padding: '10px', maxHeight: '480px', overflowY: 'auto' }}><h3 style={{ margin: '0 0 8px' }}>{conversation.subject}</h3>{(conversation.messages || []).map((message) => <article key={message.id} style={{ borderTop: '1px solid #e2e8f0', padding: '9px 0' }}><strong>{message.sender_username}</strong><small style={{ marginLeft: '8px', color: '#64748b' }}>{message.created_at}</small><div style={{ whiteSpace: 'pre-wrap', marginTop: '6px' }}>{message.body}</div></article>)}<textarea rows={3} value={replyText} onChange={(event) => setReplyText(event.target.value)} placeholder="Write a reply..." style={{ width: '100%', padding: '8px', boxSizing: 'border-box' }} /><div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}><button type="button" onClick={sendReply}>Send Reply</button><button type="button" onClick={() => setConversation(null)}>Close</button></div></section>}
            </div>
          </WindowFrame>
        ) : (
          <WindowFrame title="Helpdesk Tickets" iconClass="fa-solid fa-ticket">
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
              {['my', 'assigned', 'all'].map((mode) => <button key={mode} type="button" aria-pressed={ticketMode === mode} onClick={() => { setTicketMode(mode); loadTickets(mode); }}>{mode === 'my' ? 'My Tickets' : mode === 'assigned' ? 'Assigned' : 'All Tickets'}</button>)}
              <select value={ticketDomain} onChange={(event) => { const domain = event.target.value; setTicketDomain(domain); loadTickets(ticketMode, ticketSearch, domain); }}><option>IT</option><option>Maintenance</option></select>
              <form onSubmit={(event) => { event.preventDefault(); loadTickets(); }} style={{ display: 'flex', gap: '6px', flex: 1 }}><input value={ticketSearch} onChange={(event) => setTicketSearch(event.target.value)} placeholder="Search tickets..." style={{ flex: 1, padding: '5px 8px' }} /><button type="submit">Search</button></form>
              <button type="button" onClick={() => setTicketFormOpen(true)}>New Ticket</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: ticketDetail ? 'minmax(280px, 0.8fr) minmax(360px, 1.2fr)' : '1fr', gap: '10px' }}>
              <div style={{ overflow: 'auto', maxHeight: '480px' }}><table style={tableStyle}><thead><tr style={{ background: '#e2e8f0', textAlign: 'left' }}><th style={cellStyle}>Ticket</th><th style={cellStyle}>Subject</th><th style={cellStyle}>Status</th><th style={cellStyle}>Priority</th></tr></thead><tbody>
                {tickets.map((ticket) => <tr key={ticket.id}><td style={cellStyle}>{ticket.ticket_no}</td><td style={cellStyle}><button type="button" onClick={() => openTicket(ticket.id)} style={{ border: 0, background: 'none', color: '#1d4ed8', cursor: 'pointer' }}>{ticket.subject}</button></td><td style={cellStyle}>{ticket.status}</td><td style={cellStyle}>{ticket.priority}</td></tr>)}
                {tickets.length === 0 && <tr><td colSpan={4} style={{ ...cellStyle, textAlign: 'center', color: '#64748b' }}>{busy ? 'Loading tickets...' : 'No tickets found.'}</td></tr>}
              </tbody></table></div>
              {ticketDetail && <section style={{ border: '1px solid #cbd5e1', padding: '10px', maxHeight: '480px', overflowY: 'auto' }}><h3 style={{ margin: '0 0 6px' }}>{ticketDetail.ticket.ticket_no} · {ticketDetail.ticket.subject}</h3><div>Status: <strong>{ticketDetail.ticket.status}</strong> · Priority: {ticketDetail.ticket.priority}</div><p style={{ whiteSpace: 'pre-wrap' }}>{ticketDetail.ticket.description}</p><div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '8px' }}>{(ticketDetail.activities || []).map((activity) => <article key={activity.id} style={{ padding: '5px 0' }}><strong>{activity.username || 'Staff'}</strong> · {activity.activity_type}<div style={{ whiteSpace: 'pre-wrap' }}>{activity.comment || activity.new_value || ''}</div></article>)}</div><textarea rows={3} value={commentText} onChange={(event) => setCommentText(event.target.value)} placeholder="Add a comment..." style={{ width: '100%', padding: '8px', boxSizing: 'border-box' }} /><button type="button" onClick={addTicketComment} style={{ marginTop: '6px' }}>Add Comment</button></section>}
            </div>
          </WindowFrame>
        )}
      </div>
      <div className="hims-statusbar"><span>Mail &amp; Helpdesk — React</span><span>MGU Hospital HIMS</span></div>

      {composeOpen && <div role="presentation" onClick={() => setComposeOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.35)', display: 'grid', placeItems: 'center', padding: '16px' }}><form onSubmit={sendMessage} onClick={(event) => event.stopPropagation()} style={{ background: '#fff', width: 'min(640px, 100%)', padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px', border: '1px solid #94a3b8' }}><h3 style={{ margin: 0 }}>Compose Message</h3><div style={{ display: 'flex', gap: '6px' }}><input value={recipientQuery} onChange={(event) => setRecipientQuery(event.target.value)} placeholder="Find recipients by name, role, or department" style={{ flex: 1, padding: '6px' }} /><button type="button" onClick={searchRecipients}>Find</button></div><div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>{recipientResults.map((user) => <label key={user.id} style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}><input type="checkbox" checked={recipientIds.includes(user.id)} onChange={() => toggleRecipient(user.id)} /> {user.displayName}</label>)}</div><input value={composeSubject} onChange={(event) => setComposeSubject(event.target.value)} placeholder="Subject" style={{ padding: '7px' }} /><textarea rows={8} value={composeBody} onChange={(event) => setComposeBody(event.target.value)} placeholder="Message" style={{ padding: '7px' }} /><div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}><button type="button" onClick={() => setComposeOpen(false)}>Cancel</button><button type="submit">Send</button></div></form></div>}

      {ticketFormOpen && <div role="presentation" onClick={() => setTicketFormOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.35)', display: 'grid', placeItems: 'center', padding: '16px' }}><form onSubmit={createTicket} onClick={(event) => event.stopPropagation()} style={{ background: '#fff', width: 'min(560px, 100%)', padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px', border: '1px solid #94a3b8' }}><h3 style={{ margin: 0 }}>New Helpdesk Ticket</h3><select value={ticketDomain} onChange={(event) => setTicketDomain(event.target.value)}><option>IT</option><option>Maintenance</option></select><input value={ticketSubject} onChange={(event) => setTicketSubject(event.target.value)} placeholder="Subject" required style={{ padding: '7px' }} /><textarea rows={6} value={ticketDescription} onChange={(event) => setTicketDescription(event.target.value)} placeholder="Describe the issue" required style={{ padding: '7px' }} /><label>Priority <select value={priority} onChange={(event) => setPriority(event.target.value)}><option>Low</option><option>Normal</option><option>High</option><option>Urgent</option></select></label><div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}><button type="button" onClick={() => setTicketFormOpen(false)}>Cancel</button><button type="submit">Create Ticket</button></div></form></div>}
    </div>
  );
}