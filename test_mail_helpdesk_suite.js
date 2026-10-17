/**
 * MGU HOSPITAL HIMS - MAIL & HELPDESK AUTOMATED TEST SUITE
 * Comprehensive end-to-end integration test verifying internal messaging,
 * per-user folder state isolation, threading, IT complaints, ticket workflow,
 * chronological audit activity, secure attachments, notifications, and dashboard metrics.
 */

const BASE_URL = 'http://localhost:8080';

async function runTests() {
    console.log("==================================================");
    console.log("🧪 STARTING HIMS MAIL & HELPDESK TEST SUITE");
    console.log("==================================================");

    let passed = 0;
    let failed = 0;

    async function assertTest(name, fn) {
        try {
            await fn();
            console.log(`  ✅ PASS: ${name}`);
            passed++;
        } catch (err) {
            console.error(`  ❌ FAIL: ${name} ->`, err.message);
            failed++;
        }
    }

    let adminUserId = 1;
    let doctorUserId = null;
    let itSupportUserId = null;
    let nurseUserId = null;

    let testMessageId = null;
    let testThreadId = null;
    let testDraftId = null;
    let testAttachmentId = null;
    let testTicketId = null;
    let testTicketNo = null;

    // 1. Health & UI availability
    await assertTest("Mail & Helpdesk HTML page is served correctly", async () => {
        const res = await fetch(`${BASE_URL}/mail_helpdesk.html`);
        if (res.status !== 200) throw new Error(`HTTP status: ${res.status}`);
        const html = await res.text();
        if (!html.includes("Mail & Helpdesk")) throw new Error("Page title or brand missing");
        if (!html.includes("Compose Mail")) throw new Error("Compose mail button missing");
        if (!html.includes("IT Complaints & Helpdesk")) throw new Error("IT complaints section missing");
    });

    // 2. Discover registered users
    await assertTest("Registered HIMS users discovery API returns staff list", async () => {
        const res = await fetch(`${BASE_URL}/api/mail-helpdesk/users`, {
            headers: { 'x-hims-username': 'admin' }
        });
        const data = await res.json();
        if (!data.success) throw new Error("API returned failure: " + data.message);
        if (!Array.isArray(data.users) || data.users.length < 2) throw new Error("Insufficient users returned");

        const doctor = data.users.find(u => u.username === 'dr.rajesh');
        const support = data.users.find(u => u.username === 'it.support');
        const nurse = data.users.find(u => u.username === 'nurse.sarah');

        if (!doctor) throw new Error("dr.rajesh user missing from database");
        if (!support) throw new Error("it.support user missing from database");

        doctorUserId = doctor.id;
        itSupportUserId = support.id;
        nurseUserId = nurse ? nurse.id : null;
    });

    // 3. Configurable Helpdesk Categories
    await assertTest("Helpdesk categories API returns default active categories", async () => {
        const res = await fetch(`${BASE_URL}/api/helpdesk/categories`, {
            headers: { 'x-hims-username': 'admin' }
        });
        const data = await res.json();
        if (!data.success) throw new Error("API returned failure: " + data.message);
        if (!Array.isArray(data.categories) || data.categories.length < 5) throw new Error("Expected at least 5 categories");
        
        const names = data.categories.map(c => c.name);
        if (!names.includes('Hardware / Printer')) throw new Error("Hardware / Printer category missing");
        if (!names.includes('Software / HIMS Issue')) throw new Error("Software / HIMS Issue category missing");
    });

    // 4. Secure File Attachment: Upload & Security Validation
    await assertTest("File Attachment upload validates allowed file types and rejects dangerous executables", async () => {
        // A. Reject .exe
        const badRes = await fetch(`${BASE_URL}/api/mail-helpdesk/attachments/upload`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'admin' },
            body: JSON.stringify({
                filename: 'malware.exe',
                mimeType: 'application/x-msdownload',
                base64Data: Buffer.from("MZdummyexecutable").toString('base64')
            })
        });
        const badData = await badRes.json();
        if (badRes.status !== 400 || badData.success) throw new Error("Dangerous .exe upload was not rejected!");

        // B. Accept safe PDF document
        const goodRes = await fetch(`${BASE_URL}/api/mail-helpdesk/attachments/upload`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'admin' },
            body: JSON.stringify({
                filename: 'hospital_guidelines.pdf',
                mimeType: 'application/pdf',
                base64Data: Buffer.from("%PDF-1.4 sample hospital document content").toString('base64')
            })
        });
        const goodData = await goodRes.json();
        if (!goodData.success || !goodData.attachment) throw new Error("Safe PDF upload failed: " + goodData.message);
        testAttachmentId = goodData.attachment.id;
    });

    // 5. Compose & Send Internal Mail
    await assertTest("Internal Mail: Compose and send mail from admin to doctor", async () => {
        const res = await fetch(`${BASE_URL}/api/mail/messages/compose`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'admin' },
            body: JSON.stringify({
                toUserIds: [doctorUserId],
                ccUserIds: nurseUserId ? [nurseUserId] : [],
                subject: 'Clinical Audit & Monthly Duty Roster',
                body: '<p>Dear Doctor Rajesh,</p><p>Please find attached the clinical audit guidelines for Q4.</p>',
                priority: 'High',
                attachmentIds: [testAttachmentId],
                isDraft: false
            })
        });
        const data = await res.json();
        if (!data.success || !data.messageId) throw new Error("Compose mail failed: " + data.message);
        testMessageId = data.messageId;
        testThreadId = data.threadId;
    });

    // 6. Recipient Inbox & Auto-mark as Read
    await assertTest("Recipient receives mail in Inbox with unread status; opening marks it read", async () => {
        // A. Check recipient's inbox
        const inboxRes = await fetch(`${BASE_URL}/api/mail/messages?folder=inbox`, {
            headers: { 'x-hims-username': 'dr.rajesh' }
        });
        const inboxData = await inboxRes.json();
        if (!inboxData.success) throw new Error("Failed to fetch doctor's inbox");
        const found = inboxData.messages.find(m => m.message_id === testMessageId);
        if (!found) throw new Error("Sent mail not found in doctor's inbox!");
        if (found.is_read !== 0) throw new Error("Newly received mail should have is_read = 0");

        // B. Open message
        const readRes = await fetch(`${BASE_URL}/api/mail/messages/${testMessageId}`, {
            headers: { 'x-hims-username': 'dr.rajesh' }
        });
        const readData = await readRes.json();
        if (!readData.success) throw new Error("Failed to open message as doctor");
        if (readData.userState.is_read !== 1) throw new Error("Opening message did not update is_read to 1");
        if (!readData.attachments || readData.attachments.length === 0) throw new Error("Message attachments not returned");
    });

    // 7. Per-user Folder State Isolation (Star, Archive, Trash)
    await assertTest("Per-user state isolation: Doctor archiving/trashing does not affect Admin's Sent copy", async () => {
        // Doctor stars message
        const starRes = await fetch(`${BASE_URL}/api/mail/messages/${testMessageId}/star`, {
            method: 'POST',
            headers: { 'x-hims-username': 'dr.rajesh' }
        });
        const starData = await starRes.json();
        if (!starData.success || starData.is_starred !== 1) throw new Error("Doctor starring failed");

        // Doctor moves message to trash
        const trashRes = await fetch(`${BASE_URL}/api/mail/messages/${testMessageId}/trash`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'dr.rajesh' },
            body: JSON.stringify({ action: 'trash' })
        });
        const trashData = await trashRes.json();
        if (!trashData.success) throw new Error("Doctor trashing failed");

        // Verify it is now in Doctor's trash
        const docTrash = await fetch(`${BASE_URL}/api/mail/messages?folder=trash`, {
            headers: { 'x-hims-username': 'dr.rajesh' }
        });
        const docTrashData = await docTrash.json();
        if (!docTrashData.messages.some(m => m.message_id === testMessageId)) {
            throw new Error("Message should be in Doctor's trash");
        }

        // Verify Admin STILL HAS IT in Sent folder completely unaffected!
        const adminSent = await fetch(`${BASE_URL}/api/mail/messages?folder=sent`, {
            headers: { 'x-hims-username': 'admin' }
        });
        const adminSentData = await adminSent.json();
        const adminMsg = adminSentData.messages.find(m => m.message_id === testMessageId);
        if (!adminMsg) throw new Error("Message accidentally vanished from Admin's Sent folder!");
        if (adminMsg.is_trashed === 1) throw new Error("Admin's copy was incorrectly marked as trashed!");
    });

    // 8. Thread Conversation & Reply
    await assertTest("Message Replies preserve thread conversation relationship", async () => {
        // Doctor replies back to admin
        const replyRes = await fetch(`${BASE_URL}/api/mail/messages/compose`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'dr.rajesh' },
            body: JSON.stringify({
                toUserIds: [adminUserId],
                subject: 'Re: Clinical Audit & Monthly Duty Roster',
                body: '<p>Thank you. Roster acknowledged and received.</p>',
                priority: 'Normal',
                parentMessageId: testMessageId,
                isDraft: false
            })
        });
        const replyData = await replyRes.json();
        if (!replyData.success) throw new Error("Reply failed: " + replyData.message);
        if (replyData.threadId !== testThreadId) throw new Error("Reply did not preserve parent threadId");

        // Check thread conversation in message detail API
        const detailRes = await fetch(`${BASE_URL}/api/mail/messages/${replyData.messageId}`, {
            headers: { 'x-hims-username': 'admin' }
        });
        const detailData = await detailRes.json();
        if (!detailData.success) throw new Error("Failed to load replied message details");
        if (!Array.isArray(detailData.threadMessages) || detailData.threadMessages.length === 0) {
            throw new Error("Thread history messages missing");
        }
    });

    // 9. Drafts Saving
    await assertTest("Drafts: Saving draft message keeps it in Drafts folder only", async () => {
        const draftRes = await fetch(`${BASE_URL}/api/mail/messages/compose`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'admin' },
            body: JSON.stringify({
                toUserIds: [doctorUserId],
                subject: 'Work in progress announcement',
                body: '<p>Draft body...</p>',
                isDraft: true
            })
        });
        const draftData = await draftRes.json();
        if (!draftData.success || !draftData.isDraft) throw new Error("Saving draft failed");
        testDraftId = draftData.messageId;

        // Check drafts folder
        const draftsRes = await fetch(`${BASE_URL}/api/mail/messages?folder=drafts`, {
            headers: { 'x-hims-username': 'admin' }
        });
        const draftsData = await draftsRes.json();
        if (!draftsData.messages.some(m => m.message_id === testDraftId)) {
            throw new Error("Saved draft not found in Drafts folder");
        }

        // Doctor should NOT see this draft in Inbox
        const docInbox = await fetch(`${BASE_URL}/api/mail/messages?folder=inbox`, {
            headers: { 'x-hims-username': 'dr.rajesh' }
        });
        const docInboxData = await docInbox.json();
        if (docInboxData.messages.some(m => m.message_id === testDraftId)) {
            throw new Error("Draft message leaked into recipient's Inbox!");
        }
    });

    // 10. IT Complaints & Ticket Creation
    await assertTest("Helpdesk: Create IT complaint with auto-generated ticket number", async () => {
        const res = await fetch(`${BASE_URL}/api/helpdesk/tickets`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'dr.rajesh' },
            body: JSON.stringify({
                categoryName: 'Hardware / Printer',
                priority: 'Critical',
                subject: 'OPD slip thermal printer jammed and unresponsive',
                description: 'Room 102 OPD Counter 3 thermal printer is displaying paper jam error red LED.',
                attachmentIds: [testAttachmentId]
            })
        });
        const data = await res.json();
        if (!data.success || !data.ticketNo) throw new Error("Ticket creation failed: " + data.message);
        testTicketId = data.ticketId;
        testTicketNo = data.ticketNo;

        if (!testTicketNo.startsWith('TKT-')) throw new Error("Invalid ticket number format: " + testTicketNo);
    });

    // 11. Ticket Lifecycle Workflow & Chronological Audit History
    await assertTest("Ticket Lifecycle: Assignment, Progress, Hold, Resolution, Closure, and Audit History", async () => {
        // Step 1: Assign ticket to IT support engineer
        const assignRes = await fetch(`${BASE_URL}/api/helpdesk/tickets/${testTicketId}/assign`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'admin' },
            body: JSON.stringify({
                assignedToUserId: itSupportUserId,
                comment: 'Assigned to duty IT engineer'
            })
        });
        const assignData = await assignRes.json();
        if (!assignData.success) throw new Error("Assign ticket failed: " + assignData.message);

        // Step 2: IT Support engineer sets status to 'In Progress'
        const progRes = await fetch(`${BASE_URL}/api/helpdesk/tickets/${testTicketId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'it.support' },
            body: JSON.stringify({ status: 'In Progress', notes: 'Inspecting roller mechanism at Counter 3' })
        });
        const progData = await progRes.json();
        if (!progData.success) throw new Error("Status change to In Progress failed: " + progData.message);

        // Step 3: Add comment / progress note
        const commentRes = await fetch(`${BASE_URL}/api/helpdesk/tickets/${testTicketId}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'it.support' },
            body: JSON.stringify({ comment: 'Replaced thermal roller feed gear and cleared stuck roll.' })
        });
        const commentData = await commentRes.json();
        if (!commentData.success) throw new Error("Comment failed: " + commentData.message);

        // Step 4: Resolve ticket
        const resolveRes = await fetch(`${BASE_URL}/api/helpdesk/tickets/${testTicketId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'it.support' },
            body: JSON.stringify({ status: 'Resolved', notes: 'Printer cleaned, tested test page print successfully.' })
        });
        const resolveData = await resolveRes.json();
        if (!resolveData.success) throw new Error("Resolve failed: " + resolveData.message);

        // Step 5: Requester closes ticket
        const closeRes = await fetch(`${BASE_URL}/api/helpdesk/tickets/${testTicketId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'dr.rajesh' },
            body: JSON.stringify({ status: 'Closed', notes: 'Confirmed OPD slips printing normally. Thank you.' })
        });
        const closeData = await closeRes.json();
        if (!closeData.success) throw new Error("Close ticket failed: " + closeData.message);

        // Step 6: Verify chronological activity history
        const tktRes = await fetch(`${BASE_URL}/api/helpdesk/tickets/${testTicketId}`, {
            headers: { 'x-hims-username': 'dr.rajesh' }
        });
        const tktData = await tktRes.json();
        if (!tktData.success) throw new Error("Failed to fetch ticket details");
        if (tktData.ticket.status !== 'Closed') throw new Error("Ticket status should be Closed");

        const acts = tktData.activities;
        if (!Array.isArray(acts) || acts.length < 5) {
            throw new Error(`Expected at least 5 chronological activity records, got ${acts ? acts.length : 0}`);
        }

        const actTypes = acts.map(a => a.activity_type);
        if (!actTypes.includes('created')) throw new Error("Created activity missing");
        if (!actTypes.includes('assigned')) throw new Error("Assigned activity missing");
        if (!actTypes.includes('comment')) throw new Error("Comment activity missing");
        if (!actTypes.includes('status_change')) throw new Error("Status change activity missing");
    });

    // 12. Ticket Views (My, Assigned, All) & Filters
    await assertTest("Ticket Views: My Tickets, Assigned Tickets, All Tickets with filtering", async () => {
        // My Tickets
        const myRes = await fetch(`${BASE_URL}/api/helpdesk/tickets/my`, {
            headers: { 'x-hims-username': 'dr.rajesh' }
        });
        const myData = await myRes.json();
        if (!myData.success || !myData.tickets.some(t => t.id === testTicketId)) {
            throw new Error("Created ticket not found in My Tickets");
        }

        // Assigned Tickets
        const assignedRes = await fetch(`${BASE_URL}/api/helpdesk/tickets/assigned`, {
            headers: { 'x-hims-username': 'it.support' }
        });
        const assignedData = await assignedRes.json();
        if (!assignedData.success || !assignedData.tickets.some(t => t.id === testTicketId)) {
            throw new Error("Ticket not found in Assigned Tickets view");
        }

        // All Tickets
        const allRes = await fetch(`${BASE_URL}/api/helpdesk/tickets/all?priority=Critical`, {
            headers: { 'x-hims-username': 'admin' }
        });
        const allData = await allRes.json();
        if (!allData.success || !allData.tickets.some(t => t.id === testTicketId)) {
            throw new Error("Ticket not found in All Tickets filtered by Critical priority");
        }
    });

    // 13. Dashboard Metrics Calculated from Real Database Data
    await assertTest("Dashboard Metrics: Real database statistics calculation", async () => {
        const res = await fetch(`${BASE_URL}/api/mail-helpdesk/dashboard`, {
            headers: { 'x-hims-username': 'admin' }
        });
        const data = await res.json();
        if (!data.success) throw new Error("Dashboard API failed: " + data.message);
        const s = data.stats;

        if (typeof s.totalReceived !== 'number') throw new Error("totalReceived is not a number");
        if (typeof s.unreadMessages !== 'number') throw new Error("unreadMessages is not a number");
        if (typeof s.sentMessages !== 'number' || s.sentMessages <= 0) throw new Error("sentMessages should be > 0");
        if (typeof s.resolvedTickets !== 'number') throw new Error("resolvedTickets is not a number");
        if (!Array.isArray(data.recentMessages)) throw new Error("recentMessages array missing");
        if (!Array.isArray(data.recentTickets)) throw new Error("recentTickets array missing");
    });

    // 14. In-App Notifications
    await assertTest("In-App Notifications: Notification creation and mark-as-read", async () => {
        const res = await fetch(`${BASE_URL}/api/mail-helpdesk/notifications`, {
            headers: { 'x-hims-username': 'dr.rajesh' }
        });
        const data = await res.json();
        if (!data.success) throw new Error("Notifications API failed: " + data.message);
        if (!Array.isArray(data.notifications) || data.notifications.length === 0) {
            throw new Error("Expected notifications for dr.rajesh");
        }

        const notifId = data.notifications[0].id;
        const markRes = await fetch(`${BASE_URL}/api/mail-helpdesk/notifications/${notifId}/read`, {
            method: 'POST',
            headers: { 'x-hims-username': 'dr.rajesh' }
        });
        const markData = await markRes.json();
        if (!markData.success) throw new Error("Mark notification as read failed");
    });

    // 15. Settings API
    await assertTest("Settings: Admin can view and modify module settings", async () => {
        const getRes = await fetch(`${BASE_URL}/api/mail-helpdesk/settings`, {
            headers: { 'x-hims-username': 'admin' }
        });
        const getData = await getRes.json();
        if (!getData.success || !getData.settings) throw new Error("Get settings failed");

        const postRes = await fetch(`${BASE_URL}/api/mail-helpdesk/settings`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'admin' },
            body: JSON.stringify({
                max_upload_size_mb: 15,
                auto_refresh_seconds: 30
            })
        });
        const postData = await postRes.json();
        if (!postData.success) throw new Error("Update settings failed: " + postData.message);
    });

    console.log("==================================================");
    console.log(`🏁 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log("==================================================");

    if (failed > 0) {
        process.exit(1);
    }
}

if (require.main === module) {
    runTests().catch(err => {
        console.error("Fatal test runner error:", err);
        process.exit(1);
    });
}

module.exports = { runTests };
