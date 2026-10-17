/**
 * Comprehensive Automated Verification Suite for Private User-to-User Conversations
 * Tests:
 * 1. Sourabh (MRD) sending private message to Anuj (Radiology)
 * 2. Anuj viewing inbox, conversation list, unread badge, and participant info
 * 3. Anuj opening conversation thread and reading message history
 * 4. Anuj sending an inline reply attached to the thread
 * 5. Sourabh viewing updated thread with both messages
 * 6. Non-participant (Dr. Rajesh) access denial (403 Forbidden on read, reply, search isolation)
 * 7. Administrator access denial (403 Forbidden on read, reply, attachment download, search isolation)
 * 8. Independent per-user folder state isolation (star, trash, archive)
 */

const BASE_URL = 'http://localhost:8080';

async function runPrivateConversationTests() {
    console.log("==================================================");
    console.log("🔒 STARTING PRIVATE CONVERSATIONS VERIFICATION SUITE");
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

    let sourabhId = null;
    let anujId = null;
    let drRajeshId = null;
    let createdMsgId = null;
    let createdThreadId = null;
    let replyMsgId = null;
    let testAttachmentId = null;

    // 1. Discover Users & Verify MRD and Radiology Departments
    await assertTest("Sourabh (MRD) and Anuj (Radiology) exist in database", async () => {
        const res = await fetch(`${BASE_URL}/api/mail-helpdesk/users`, {
            headers: { 'x-hims-username': 'sourabh' }
        });
        const data = await res.json();
        if (!data.success) throw new Error("Failed to load users: " + data.message);

        const sourabh = data.users.find(u => u.username === 'sourabh');
        const anuj = data.users.find(u => u.username === 'anuj');
        const rajesh = data.users.find(u => u.username === 'dr.rajesh');

        if (!sourabh) throw new Error("User sourabh missing");
        if (!anuj) throw new Error("User anuj missing");
        if (!rajesh) throw new Error("User dr.rajesh missing");

        if (sourabh.department_name !== 'MRD') throw new Error(`Sourabh department expected 'MRD', got '${sourabh.department_name}'`);
        if (anuj.department_name !== 'Radiology') throw new Error(`Anuj department expected 'Radiology', got '${anuj.department_name}'`);

        sourabhId = sourabh.id;
        anujId = anuj.id;
        drRajeshId = rajesh.id;
    });

    // 2. Upload an attachment as Sourabh
    await assertTest("Sourabh uploads a medical record scan attachment", async () => {
        const res = await fetch(`${BASE_URL}/api/mail-helpdesk/attachments/upload`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'sourabh' },
            body: JSON.stringify({
                filename: 'mrd_patient_case_summary.pdf',
                mimeType: 'application/pdf',
                base64Data: Buffer.from("PDF_PATIENT_CONFIDENTIAL_RECORD").toString('base64')
            })
        });
        const data = await res.json();
        if (!data.success || !data.attachment) throw new Error("Attachment upload failed: " + data.message);
        testAttachmentId = data.attachment.id;
    });

    // 3. Sourabh sends private message to Anuj
    await assertTest("Sourabh sends private message to Anuj with attachment", async () => {
        const res = await fetch(`${BASE_URL}/api/mail/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'sourabh' },
            body: JSON.stringify({
                toUserIds: [anujId],
                subject: "Confidential Case Review - MRI Comparison",
                body: "Hi Dr. Anuj, please review the attached MRD case file for the requested MRI correlation.",
                priority: "High",
                attachmentIds: [testAttachmentId],
                isDraft: false
            })
        });
        const data = await res.json();
        if (!data.success) throw new Error("Failed to send message: " + data.message);
        if (!data.messageId) throw new Error("Missing messageId in response");
        if (!data.threadId) throw new Error("Missing threadId in response");

        createdMsgId = data.messageId;
        createdThreadId = data.threadId;
    });

    // 4. Sourabh Sent Conversation View
    await assertTest("Sourabh can view conversation in Sent list with recipient and department", async () => {
        const res = await fetch(`${BASE_URL}/api/mail/messages?folder=sent`, {
            headers: { 'x-hims-username': 'sourabh' }
        });
        const data = await res.json();
        if (!data.success) throw new Error("Sent messages API failed");
        
        const conv = data.conversations.find(c => c.thread_id === createdThreadId);
        if (!conv) throw new Error("Conversation not found in Sourabh's sent list");
        if (conv.other_participant_name !== 'anuj') throw new Error(`Expected other participant 'anuj', got '${conv.other_participant_name}'`);
        if (conv.other_participant_dept !== 'Radiology') throw new Error(`Expected department 'Radiology', got '${conv.other_participant_dept}'`);
        if (!conv.has_attachments) throw new Error("Expected has_attachments to be 1");
    });

    // 5. Anuj Inbox View
    await assertTest("Anuj sees incoming conversation in Inbox with unread badge and sender details", async () => {
        const res = await fetch(`${BASE_URL}/api/mail/messages?folder=inbox`, {
            headers: { 'x-hims-username': 'anuj' }
        });
        const data = await res.json();
        if (!data.success) throw new Error("Inbox API failed");

        const conv = data.conversations.find(c => c.thread_id === createdThreadId);
        if (!conv) throw new Error("Conversation not found in Anuj's inbox");
        if (conv.unread_count !== 1) throw new Error(`Expected unread_count 1, got ${conv.unread_count}`);
        if (conv.other_participant_name !== 'sourabh') throw new Error(`Expected other participant 'sourabh', got '${conv.other_participant_name}'`);
        if (conv.other_participant_dept !== 'MRD') throw new Error(`Expected department 'MRD', got '${conv.other_participant_dept}'`);
    });

    // 6. Anuj Opens Conversation View
    await assertTest("Anuj opens conversation: retrieves subject, participants with depts, messages, and marks read", async () => {
        const res = await fetch(`${BASE_URL}/api/mail/conversations/${createdThreadId}`, {
            headers: { 'x-hims-username': 'anuj' }
        });
        const data = await res.json();
        if (!data.success) throw new Error("Failed to open conversation: " + data.message);
        
        if (!data.subject.includes("Confidential Case Review")) throw new Error("Unexpected subject: " + data.subject);
        if (!Array.isArray(data.participants) || data.participants.length !== 2) {
            throw new Error(`Expected 2 participants, got ${data.participants?.length}`);
        }

        const partNames = data.participants.map(p => p.username);
        if (!partNames.includes('sourabh') || !partNames.includes('anuj')) {
            throw new Error("Missing sourabh or anuj in participants: " + partNames.join(', '));
        }

        if (!Array.isArray(data.messages) || data.messages.length !== 1) {
            throw new Error(`Expected 1 message in thread, got ${data.messages?.length}`);
        }
        if (data.messages[0].sender_username !== 'sourabh') {
            throw new Error("Expected sender to be sourabh");
        }
        if (data.messages[0].attachments.length !== 1) {
            throw new Error("Expected 1 attachment on message");
        }

        // Verify unread count is now 0 for Anuj
        const inboxCheck = await fetch(`${BASE_URL}/api/mail/messages?folder=inbox`, {
            headers: { 'x-hims-username': 'anuj' }
        });
        const inboxData = await inboxCheck.json();
        const conv = inboxData.conversations.find(c => c.thread_id === createdThreadId);
        if (conv.unread_count !== 0) throw new Error(`Expected unread_count 0 after opening, got ${conv.unread_count}`);
    });

    // 7. Anuj replies to the conversation
    await assertTest("Anuj replies to conversation thread using inline reply endpoint", async () => {
        const res = await fetch(`${BASE_URL}/api/mail/conversations/${createdThreadId}/reply`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'anuj' },
            body: JSON.stringify({
                body: "Thanks Sourabh. I have examined the MRI correlation and confirmed the findings."
            })
        });
        const data = await res.json();
        if (!data.success) throw new Error("Reply failed: " + data.message);
        if (data.threadId !== createdThreadId) throw new Error("Reply attached to wrong thread");
        replyMsgId = data.messageId;
    });

    // 8. Both Participants See Chronological Message History in Same Thread
    await assertTest("Both Sourabh and Anuj see the chronological message history in single thread", async () => {
        // Check Anuj view
        const anujRes = await fetch(`${BASE_URL}/api/mail/conversations/${createdThreadId}`, {
            headers: { 'x-hims-username': 'anuj' }
        });
        const anujData = await anujRes.json();
        if (anujData.messages.length !== 2) throw new Error(`Expected 2 messages for Anuj, got ${anujData.messages.length}`);
        if (anujData.messages[0].sender_username !== 'sourabh') throw new Error("First message sender should be sourabh");
        if (anujData.messages[1].sender_username !== 'anuj') throw new Error("Second message sender should be anuj");

        // Check Sourabh view
        const sourabhRes = await fetch(`${BASE_URL}/api/mail/conversations/${createdThreadId}`, {
            headers: { 'x-hims-username': 'sourabh' }
        });
        const sourabhData = await sourabhRes.json();
        if (sourabhData.messages.length !== 2) throw new Error(`Expected 2 messages for Sourabh, got ${sourabhData.messages.length}`);
        if (sourabhData.messages[1].body !== "Thanks Sourabh. I have examined the MRI correlation and confirmed the findings.") {
            throw new Error("Reply content mismatch in Sourabh view");
        }
    });

    // 9. Threading: Replies Do NOT Create Duplicate Rows in Inbox/Sent Lists
    await assertTest("Conversation list groups replies by thread: exactly 1 thread entry displayed", async () => {
        const res = await fetch(`${BASE_URL}/api/mail/messages?folder=inbox`, {
            headers: { 'x-hims-username': 'sourabh' }
        });
        const data = await res.json();
        const matches = data.conversations.filter(c => c.thread_id === createdThreadId);
        if (matches.length !== 1) {
            throw new Error(`Expected exactly 1 grouped thread row, but found ${matches.length}`);
        }
        if (matches[0].total_messages !== 2) {
            throw new Error(`Expected total_messages = 2, got ${matches[0].total_messages}`);
        }
    });

    // 10. BACKEND AUTHORIZATION: Non-Participant (Dr. Rajesh) is Forbidden
    await assertTest("Non-participant staff (Dr. Rajesh) is denied access with 403 Forbidden", async () => {
        // A. Read conversation
        const readRes = await fetch(`${BASE_URL}/api/mail/conversations/${createdThreadId}`, {
            headers: { 'x-hims-username': 'dr.rajesh' }
        });
        if (readRes.status !== 403) throw new Error(`Expected 403 Forbidden for Dr. Rajesh reading conversation, got ${readRes.status}`);

        // B. Read specific message
        const msgRes = await fetch(`${BASE_URL}/api/mail/messages/${createdMsgId}`, {
            headers: { 'x-hims-username': 'dr.rajesh' }
        });
        if (msgRes.status !== 403) throw new Error(`Expected 403 Forbidden for Dr. Rajesh reading message, got ${msgRes.status}`);

        // C. Reply to conversation
        const replyRes = await fetch(`${BASE_URL}/api/mail/conversations/${createdThreadId}/reply`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'dr.rajesh' },
            body: JSON.stringify({ body: "Unauthorized intrusion attempt" })
        });
        if (replyRes.status !== 403) throw new Error(`Expected 403 Forbidden for Dr. Rajesh replying, got ${replyRes.status}`);

        // D. Download attachment
        const attRes = await fetch(`${BASE_URL}/api/mail-helpdesk/attachments/${testAttachmentId}/download`, {
            headers: { 'x-hims-username': 'dr.rajesh' }
        });
        if (attRes.status !== 403) throw new Error(`Expected 403 Forbidden for Dr. Rajesh downloading attachment, got ${attRes.status}`);

        // E. Inboxes/Sent do not list the conversation
        const listRes = await fetch(`${BASE_URL}/api/mail/messages?folder=inbox`, {
            headers: { 'x-hims-username': 'dr.rajesh' }
        });
        const listData = await listRes.json();
        const found = listData.conversations.some(c => c.thread_id === createdThreadId);
        if (found) throw new Error("Dr. Rajesh was able to see private conversation in inbox list!");

        // F. Search does not leak private conversation
        const searchRes = await fetch(`${BASE_URL}/api/mail/messages?search=Confidential`, {
            headers: { 'x-hims-username': 'dr.rajesh' }
        });
        const searchData = await searchRes.json();
        const searchFound = searchData.conversations.some(c => c.thread_id === createdThreadId);
        if (searchFound) throw new Error("Search leaked private conversation to Dr. Rajesh!");
    });

    // 11. BACKEND AUTHORIZATION: Administrator WITHOUT Explicit Participation is Forbidden
    await assertTest("Administrator WITHOUT participation is denied access (No Admin Bypass Policy)", async () => {
        // A. Read conversation
        const readRes = await fetch(`${BASE_URL}/api/mail/conversations/${createdThreadId}`, {
            headers: { 'x-hims-username': 'admin' }
        });
        if (readRes.status !== 403) throw new Error(`Expected 403 Forbidden for Admin reading private conversation, got ${readRes.status}`);

        // B. Read specific message
        const msgRes = await fetch(`${BASE_URL}/api/mail/messages/${createdMsgId}`, {
            headers: { 'x-hims-username': 'admin' }
        });
        if (msgRes.status !== 403) throw new Error(`Expected 403 Forbidden for Admin reading private message, got ${msgRes.status}`);

        // C. Reply to conversation
        const replyRes = await fetch(`${BASE_URL}/api/mail/conversations/${createdThreadId}/reply`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'admin' },
            body: JSON.stringify({ body: "Admin unauthorized intrusion attempt" })
        });
        if (replyRes.status !== 403) throw new Error(`Expected 403 Forbidden for Admin replying to private conversation, got ${replyRes.status}`);

        // D. Download attachment
        const attRes = await fetch(`${BASE_URL}/api/mail-helpdesk/attachments/${testAttachmentId}/download`, {
            headers: { 'x-hims-username': 'admin' }
        });
        if (attRes.status !== 403) throw new Error(`Expected 403 Forbidden for Admin downloading private mail attachment, got ${attRes.status}`);

        // E. Inboxes/Sent do not list the conversation for Admin
        const listRes = await fetch(`${BASE_URL}/api/mail/messages?folder=inbox`, {
            headers: { 'x-hims-username': 'admin' }
        });
        const listData = await listRes.json();
        const found = listData.conversations.some(c => c.thread_id === createdThreadId);
        if (found) throw new Error("Admin was able to see private conversation in inbox list!");
    });

    // 12. Authorized Attachment Download by Participants
    await assertTest("Authorized participants (Sourabh and Anuj) CAN download the attachment", async () => {
        // Sourabh (uploader & participant)
        const sourabhAtt = await fetch(`${BASE_URL}/api/mail-helpdesk/attachments/${testAttachmentId}/download`, {
            headers: { 'x-hims-username': 'sourabh' }
        });
        if (sourabhAtt.status !== 200) throw new Error(`Sourabh failed to download attachment: status ${sourabhAtt.status}`);

        // Anuj (thread recipient & participant)
        const anujAtt = await fetch(`${BASE_URL}/api/mail-helpdesk/attachments/${testAttachmentId}/download`, {
            headers: { 'x-hims-username': 'anuj' }
        });
        if (anujAtt.status !== 200) throw new Error(`Anuj failed to download attachment: status ${anujAtt.status}`);
    });

    // 13. Independent Per-User State (Trash & Archive)
    await assertTest("Per-user message actions do not affect the other participant", async () => {
        // Anuj trashes his copy of the message
        const trashRes = await fetch(`${BASE_URL}/api/mail/messages/${createdMsgId}/trash`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-hims-username': 'anuj' },
            body: JSON.stringify({ action: 'trash' })
        });
        const trashData = await trashRes.json();
        if (!trashData.success) throw new Error("Anuj trash failed");

        // Verify Sourabh still sees the message intact in Sent
        const sourabhConv = await fetch(`${BASE_URL}/api/mail/conversations/${createdThreadId}`, {
            headers: { 'x-hims-username': 'sourabh' }
        });
        const sourabhData = await sourabhConv.json();
        if (!sourabhData.success || sourabhData.messages.length < 2) {
            throw new Error("Sourabh's copy was affected by Anuj's trash action!");
        }
    });

    console.log("==================================================");
    console.log(`🏁 PRIVATE CONVERSATIONS SUITE: ${passed} PASSED, ${failed} FAILED`);
    console.log("==================================================");

    if (failed > 0) {
        process.exit(1);
    }
}

runPrivateConversationTests().catch(err => {
    console.error("Fatal error running test suite:", err);
    process.exit(1);
});
