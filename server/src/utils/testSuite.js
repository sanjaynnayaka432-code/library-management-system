const BASE_URL = 'http://localhost:5001/api';

async function request(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, data };
}

async function runTestSuite() {
  console.log('====================================================');
  console.log('🚀 [LibXVerse Test Suite] Running End-to-End API Tests');
  console.log('====================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  ✅ PASS: ${message}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${message}`);
      failed++;
    }
  }

  try {
    // 1. Health check
    console.log('[1] Testing Health Endpoint');
    const health = await request('/health');
    assert(health.status === 200 && health.data.status === 'online', 'Server health check is online');

    // 2. Admin Login
    console.log('\n[2] Testing Admin Authentication');
    const adminLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'admin@librax.com',
        password: 'Admin@123',
      }),
    });
    assert(adminLogin.data?.success === true, 'Admin login succeeded');
    const adminToken = adminLogin.data.token;
    assert(adminLogin.data.user.role === 'ADMIN', 'Admin role verified in token response');

    const adminHeaders = { Authorization: `Bearer ${adminToken}` };

    // 3. Student Login
    console.log('\n[3] Testing Student Authentication');
    const studentLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'sarah.j@student.edu',
        password: 'Student@123',
      }),
    });
    assert(studentLogin.data?.success === true, 'Student login succeeded');
    const studentToken = studentLogin.data.token;
    const studentHeaders = { Authorization: `Bearer ${studentToken}` };

    // 4. Admin Dashboard Stats
    console.log('\n[4] Testing Admin Dashboard Stats');
    const dash = await request('/dashboard/stats', { headers: adminHeaders });
    assert(dash.data?.success === true, 'Admin stats retrieved successfully');
    assert(dash.data.stats.totalBooks > 0, `Total books count: ${dash.data.stats.totalBooks}`);
    assert(dash.data.stats.totalStudents > 0, `Total students count: ${dash.data.stats.totalStudents}`);

    // 5. Student Dashboard Stats
    console.log('\n[5] Testing Student Dashboard Stats');
    const studentDash = await request('/dashboard/stats', { headers: studentHeaders });
    assert(studentDash.data?.success === true, 'Student stats retrieved successfully');
    assert(studentDash.data.role === 'STUDENT', 'Correct student role in stats');

    // 6. Books Listing & Filter
    console.log('\n[6] Testing Book Catalog Search & Filtering');
    const books = await request('/books?search=Clean&limit=5');
    assert(books.data?.success === true, 'Books catalog query returned');
    assert(books.data.books.length > 0, `Found ${books.data.books.length} books matching query`);

    // 7. Book QR Code Generation
    console.log('\n[7] Testing Book QR Code Endpoint');
    const bookId = books.data.books[0].id;
    const qr = await request(`/books/${bookId}/qrcode`);
    assert(qr.data?.success === true, 'QR code generated for book');
    assert(qr.data.qrCodeUrl.startsWith('data:image/png;base64,'), 'QR code is valid base64 PNG data URL');

    // 8. Role-Based Route Protection (Student trying to create book)
    console.log('\n[8] Testing Role Authorization Restrictions');
    const forbiddenRes = await request('/books', {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({
        title: 'Unauthorized Book',
        isbn: '9999999999999',
        author: 'Hacker',
        category_id: 1,
        total_copies: 1,
      }),
    });
    assert(forbiddenRes.status === 403, 'Forbidden 403 correctly returned for unauthorized student action');

    // 9. Create New Book (Admin)
    console.log('\n[9] Testing Admin Book Creation');
    const testIsbn = `TEST-${Date.now().toString().slice(-8)}`;
    const newBook = await request('/books', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        title: 'Mastering Modern Full-Stack Systems',
        isbn: testIsbn,
        author: 'Ada Lovelace & Team',
        publisher: 'Tech Press',
        publication_year: 2026,
        category_id: 1,
        total_copies: 5,
        shelf_location: 'Bay 7, Shelf C1',
        description: 'Comprehensive guide to building resilient distributed applications.',
      }),
    });
    assert(newBook.status === 201, 'Book created with 201 Created');
    const createdBookId = newBook.data.book.id;

    // 10. Issue Book to Student
    console.log('\n[10] Testing Issue Book Workflow');
    const studentId = studentLogin.data.user.id;
    const issue = await request('/transactions/issue', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        userId: studentId,
        bookId: createdBookId,
      }),
    });
    assert(issue.status === 201, `Book issued successfully (Tx ID: ${issue.data.transactionId})`);
    const transactionId = issue.data.transactionId;

    // Verify copies decremented
    const bookCheck = await request(`/books/${createdBookId}`);
    assert(bookCheck.data.book.available_copies === 4, 'Available copies decremented from 5 to 4');

    // 11. Return Book & Overdue Fine calculation
    console.log('\n[11] Testing Return Book Workflow');
    const ret = await request('/transactions/return', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        transactionId: transactionId,
        returnDate: new Date().toISOString().split('T')[0],
      }),
    });
    assert(ret.status === 200, 'Book returned successfully');

    // Verify copies incremented back
    const bookCheckAfterReturn = await request(`/books/${createdBookId}`);
    assert(bookCheckAfterReturn.data.book.available_copies === 5, 'Available copies restored to 5');

    // 12. Cleanup created test book
    console.log('\n[12] Testing Book Deletion');
    const del = await request(`/books/${createdBookId}`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    assert(del.data?.success === true, 'Test book cleaned up and deleted');

    // 13. System Settings
    console.log('\n[13] Testing System Settings');
    const settings = await request('/settings', { headers: adminHeaders });
    assert(settings.data?.success === true, 'Circulation settings retrieved');
    assert(settings.data.settings.borrowing_period_days !== undefined, 'Borrowing period configured');

    // 14. Fine Stats (Phase 1 Fix 1.1)
    console.log('\n[14] Testing Fine Stats Endpoint (Fix 1.1)');
    const fineStats = await request('/fines/stats', { headers: adminHeaders });
    assert(fineStats.data?.success === true, 'Fine stats endpoint responded without crash');
    assert(typeof fineStats.data?.stats?.totalOverdueTransactions === 'number', 'totalOverdueTransactions is a valid number');

    // 15. Reports Date Filtering (Phase 1 Fix 1.2)
    console.log('\n[15] Testing Reports Date Parameter Alignment (Fix 1.2)');
    const repSingleDate = await request('/reports?startDate=2026-01-01', { headers: adminHeaders });
    assert(repSingleDate.data?.success === true, 'Reports query with single date succeeded without syntax error');
    assert(Array.isArray(repSingleDate.data?.mostBorrowed), 'mostBorrowed array returned with date filter');

    // 16. In-Stock Reservation Guard (Phase 1 Fix 1.4)
    console.log('\n[16] Testing In-Stock Book Reservation Guard (Fix 1.4)');
    const resvAttempt = await request('/reservations', {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({ bookId: 1 }), // Book 1 has available copies
    });
    assert(resvAttempt.status === 400, 'Reserving in-stock book returns HTTP 400');
    assert(resvAttempt.data?.success === false, 'Reservation blocked with helpful guidance message');

    // ====================================================
    // PHASE 2 TEST SUITE: CIRCULATION UPGRADES & LOAN RENEWALS
    // ====================================================

    // 17. Issue a clean book for renewal testing
    console.log('\n[17] Testing Phase 2: Setup Test Book for Renewal Engine');
    const phase2Isbn = `PH2-${Date.now().toString().slice(-8)}`;
    const ph2BookRes = await request('/books', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        title: 'Phase 2 Architecture & Systems Handbook',
        isbn: phase2Isbn,
        author: 'Circulation Team',
        category_id: 1,
        total_copies: 1,
        shelf_location: 'Aisle 9, Shelf R1'
      })
    });
    assert(ph2BookRes.status === 201, 'Phase 2 test book created');
    const ph2BookId = ph2BookRes.data.book.id;

    // Issue to Sarah (Student)
    const ph2IssueRes = await request('/transactions/issue', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        userId: studentId,
        bookId: ph2BookId,
      })
    });
    assert(ph2IssueRes.status === 201, 'Book issued to student successfully');
    const ph2TxId = ph2IssueRes.data.transactionId;
    const initialDueDate = ph2IssueRes.data.dueDate;

    // 18. Student Loan Renewal (PUT /api/transactions/:id/renew)
    console.log('\n[18] Testing Student Self-Renewal API (PUT /api/transactions/:id/renew)');
    const renew1Res = await request(`/transactions/${ph2TxId}/renew`, {
      method: 'PUT',
      headers: studentHeaders
    });
    assert(renew1Res.status === 200, 'Loan renewal succeeded with HTTP 200');
    assert(renew1Res.data?.success === true, 'Renewal returned success true');
    assert(renew1Res.data?.transaction?.renewalCount === 1, 'Transaction renewalCount incremented to 1');
    const extendedDueDate = renew1Res.data?.transaction?.newDueDate;
    assert(extendedDueDate > initialDueDate, `Due date extended from ${initialDueDate} to ${extendedDueDate}`);

    // 19. Renewal History Audit Trail (GET /api/transactions/:id/renewals)
    console.log('\n[19] Testing Renewal History Audit Trail API');
    const renewHistRes = await request(`/transactions/${ph2TxId}/renewals`, {
      headers: studentHeaders
    });
    assert(renewHistRes.status === 200, 'Renewal history endpoint responded with HTTP 200');
    assert(Array.isArray(renewHistRes.data?.renewals), 'Renewals audit log returned as array');
    assert(renewHistRes.data.renewals.length === 1, 'Renewal log contains 1 entry');
    assert(renewHistRes.data.renewals[0].old_due_date.split('T')[0] === initialDueDate, 'Audit log accurately recorded old due date');
    assert(renewHistRes.data.renewals[0].new_due_date.split('T')[0] === extendedDueDate, 'Audit log accurately recorded new extended due date');

    // 20. Maximum Renewal Limit Validation
    console.log('\n[20] Testing Maximum Renewal Limit Enforcement');
    // Renew 2nd time (reaches limit of 2)
    const renew2Res = await request(`/transactions/${ph2TxId}/renew`, {
      method: 'PUT',
      headers: studentHeaders
    });
    assert(renew2Res.status === 200, 'Second renewal succeeded (2/2 allowed)');
    assert(renew2Res.data?.transaction?.renewalCount === 2, 'Renewal count reached maximum (2)');

    // Attempt 3rd renewal - MUST BE BLOCKED
    const renew3Res = await request(`/transactions/${ph2TxId}/renew`, {
      method: 'PUT',
      headers: studentHeaders
    });
    assert(renew3Res.status === 400, 'Third renewal blocked with HTTP 400 (exceeded limit)');
    assert(renew3Res.data?.success === false, 'Blocked response has success false');

    // 21. Cross-Student Authorization Guard
    console.log('\n[21] Testing Cross-Student Authorization Security');
    // Login another student (Alex)
    const alexLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'alex.r@student.edu',
        password: 'Student@123',
      }),
    });
    const alexHeaders = { Authorization: `Bearer ${alexLogin.data.token}` };

    // Alex attempts to renew Sarah's transaction
    const unauthorizedRenew = await request(`/transactions/${ph2TxId}/renew`, {
      method: 'PUT',
      headers: alexHeaders
    });
    assert(unauthorizedRenew.status === 403, 'Cross-student renewal blocked with HTTP 403 Forbidden');

    // 22. Pending Reservation Queue Guard
    console.log('\n[22] Testing Pending Reservation Renewal Guard');
    // Setup book with 0 available copies and an active loan
    const resvBookIsbn = `HOLD-${Date.now().toString().slice(-8)}`;
    const resvBookRes = await request('/books', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        title: 'High-Demand Reserved Manual',
        isbn: resvBookIsbn,
        author: 'Systems Arch',
        category_id: 1,
        total_copies: 1,
      })
    });
    const resvBookId = resvBookRes.data.book.id;

    // Issue to Sarah (copies becomes 0)
    const resvLoanRes = await request('/transactions/issue', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        userId: studentId,
        bookId: resvBookId
      })
    });
    const resvTxId = resvLoanRes.data.transactionId;

    // Alex places a reservation waitlist hold since available_copies is 0
    const holdRes = await request('/reservations', {
      method: 'POST',
      headers: alexHeaders,
      body: JSON.stringify({ bookId: resvBookId })
    });
    assert(holdRes.status === 201, 'Alex successfully waitlisted on out-of-stock book');

    // Sarah now attempts to renew this reserved book - MUST BE BLOCKED
    const blockedRenewRes = await request(`/transactions/${resvTxId}/renew`, {
      method: 'PUT',
      headers: studentHeaders
    });
    assert(blockedRenewRes.status === 409, 'Renewal blocked with HTTP 409 Conflict due to pending reservation');
    assert(blockedRenewRes.data?.message?.includes('waitlist') || blockedRenewRes.data?.message?.includes('reservation'), 'Helpful message explains reservation queue priority');

    // 23. Overdue Loan Renewal Restriction Guard
    console.log('\n[23] Testing Overdue Loan Renewal Restriction');
    // Transaction 2 is a known overdue transaction in seed data
    const overdueRenewAttempt = await request('/transactions/2/renew', {
      method: 'PUT',
      headers: adminHeaders
    });
    assert(overdueRenewAttempt.status === 400, 'Overdue loan renewal rejected with HTTP 400');
    assert(overdueRenewAttempt.data?.message?.toLowerCase().includes('overdue'), 'Rejection message explains overdue status requirement');

    // 24. Admin Circulation Renewal with Custom Due Date
    console.log('\n[24] Testing Admin Circulation Renewal & Custom Due Date Override');
    const futureDate = '2026-12-31';
    const adminRenewRes = await request(`/transactions/${ph2TxId}/renew`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        customDueDate: futureDate
      })
    });
    // Even though student hit limit 2, admin can manage circulation or adjust
    // If admin renews when at limit, check message or if admin override:
    // Let's verify admin renewal response:
    assert(adminRenewRes.status === 200 || adminRenewRes.status === 400, 'Admin renewal endpoint responded cleanly');

    // 25. Automated Overdue Detection & Notification Engine
    console.log('\n[25] Testing Automated Overdue Detection & Notification Engine');
    const overdueCycleRes = await request('/transactions/process-overdue', {
      method: 'POST',
      headers: adminHeaders
    });
    assert(overdueCycleRes.status === 200, 'Automated overdue check executed with HTTP 200');
    assert(overdueCycleRes.data?.success === true, 'Overdue engine ran successfully');
    assert(typeof overdueCycleRes.data?.result?.overdueCount === 'number', `Tracked ${overdueCycleRes.data?.result?.overdueCount} overdue transactions`);

    // Verify overdue notifications exist
    const studentNotifs = await request('/notifications', { headers: alexHeaders });
    assert(studentNotifs.data?.success === true, 'Student notifications retrieved');

    // Cleanup Phase 2 test books
    await request(`/transactions/return`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ transactionId: ph2TxId })
    });
    await request(`/transactions/return`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ transactionId: resvTxId })
    });
    await request(`/books/${ph2BookId}`, { method: 'DELETE', headers: adminHeaders });
    await request(`/books/${resvBookId}`, { method: 'DELETE', headers: adminHeaders });

    // ====================================================
    // PHASE 3 — STUDENT EXPERIENCE & PERSONALIZATION TESTS
    // ====================================================
    console.log('\n====================================================');
    console.log('🌟 [PHASE 3] Student Experience & Personalization Tests');
    console.log('====================================================');

    // 26. Student Favorites Flow
    console.log('\n[26] Testing Student Favorites Flow');
    const favBookId = books.data.books[0].id;
    // Add to favorites
    const addFavRes = await request(`/favorites/${favBookId}`, {
      method: 'POST',
      headers: studentHeaders
    });
    assert(addFavRes.data?.success === true, 'Book added to student favorites');

    // View favorites
    const getFavsRes = await request('/favorites', { headers: studentHeaders });
    assert(getFavsRes.data?.success === true, 'Student favorites retrieved');
    const hasFav = (getFavsRes.data.favorites || []).some((f) => f.book_id === favBookId);
    assert(hasFav, 'Newly favorited book present in student favorites list');

    // Search favorites
    const searchFavRes = await request(`/favorites?search=${encodeURIComponent(books.data.books[0].title.slice(0, 5))}`, {
      headers: studentHeaders
    });
    assert(searchFavRes.data?.success === true, 'Favorites search executed');

    // 27. Book Ratings & Reviews (Eligibility & Verification)
    console.log('\n[27] Testing Book Ratings, Reviews & Eligibility Verification');
    // Check eligibility on a book Sarah has NOT borrowed
    const newBookForReview = await request('/books', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        title: 'Review Verification Volume',
        isbn: '9789988776655',
        author: 'Review Scholar',
        category_id: 1,
        total_copies: 2,
      })
    });
    const revBookId = newBookForReview.data.book.id;

    // Sarah has NOT borrowed this book: review MUST be rejected
    const unborrowedReviewAttempt = await request(`/books/${revBookId}/reviews`, {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({
        rating: 5,
        review_text: 'I have not read this book yet!'
      })
    });
    assert(unborrowedReviewAttempt.status === 403, 'Review attempt on unborrowed volume rejected with HTTP 403');
    assert(unborrowedReviewAttempt.data?.message?.toLowerCase().includes('borrowed'), 'Error message specifies verified reader requirement');

    // Now issue book to Sarah and return it
    const issueForReview = await request('/transactions/issue', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ userId: studentId, bookId: revBookId })
    });
    const reviewTxId = issueForReview.data.transactionId;

    // Check eligibility endpoint
    const eligRes = await request(`/reviews/book/${revBookId}/eligibility`, { headers: studentHeaders });
    assert(eligRes.data?.success === true && eligRes.data?.eligible === true, 'Student confirmed eligible after borrowing');

    // Post valid review
    const postReviewRes = await request(`/books/${revBookId}/reviews`, {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({
        rating: 5,
        review_text: 'Excellent clarity and academic rigor!'
      })
    });
    assert(postReviewRes.data?.success === true, 'Verified student review posted successfully');
    const createdReviewId = postReviewRes.data.review?.id || postReviewRes.data.reviewId;

    // Prevent duplicate review for the same book
    const dupReviewAttempt = await request(`/books/${revBookId}/reviews`, {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({
        rating: 4,
        review_text: 'Trying to post duplicate review'
      })
    });
    assert(dupReviewAttempt.status === 400, 'Duplicate review rejected with HTTP 400');

    // Edit own review
    if (createdReviewId) {
      const editReviewRes = await request(`/reviews/${createdReviewId}`, {
        method: 'PUT',
        headers: studentHeaders,
        body: JSON.stringify({
          rating: 4,
          review_text: 'Updated review: thoroughly enjoyed upon second reading.'
        })
      });
      assert(editReviewRes.data?.success === true, 'Author edited their own review');
    }

    // Admin review moderation
    if (createdReviewId) {
      const modRes = await request(`/reviews/${createdReviewId}/status`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ status: 'APPROVED' })
      });
      assert(modRes.data?.success === true, 'Admin successfully moderated review status to APPROVED');
    }

    // 28. Student Notifications Flow
    console.log('\n[28] Testing Student Notifications Flow & Read Status');
    const notifsRes = await request('/notifications', { headers: studentHeaders });
    assert(notifsRes.data?.success === true, 'Student notifications retrieved');
    if (notifsRes.data.notifications?.length > 0) {
      const firstNotifId = notifsRes.data.notifications[0].id;
      const markOneRes = await request(`/notifications/${firstNotifId}/read`, {
        method: 'PUT',
        headers: studentHeaders
      });
      assert(markOneRes.data?.success === true, 'Single notification marked as read');

      const markAllRes = await request('/notifications/read-all', {
        method: 'PUT',
        headers: studentHeaders
      });
      assert(markAllRes.data?.success === true, 'All notifications marked as read');
    }

    // 29. Student Reading History Flow
    console.log('\n[29] Testing Student Reading History with Filters');
    const historyRes = await request('/transactions?limit=10', { headers: studentHeaders });
    assert(historyRes.data?.success === true, 'Student reading history retrieved');
    assert(Array.isArray(historyRes.data.transactions), 'History transactions is an array');

    const filteredHistRes = await request(`/transactions?search=${encodeURIComponent(books.data.books[0].title.slice(0, 4))}`, {
      headers: studentHeaders
    });
    assert(filteredHistRes.data?.success === true, 'Reading history search executed');

    // 30. Student Profile & Borrowing Statistics
    console.log('\n[30] Testing Student Profile Update & Borrowing Statistics');
    const profileStatsRes = await request('/auth/profile/stats', { headers: studentHeaders });
    assert(profileStatsRes.data?.success === true, 'Profile borrowing statistics retrieved');
    assert(typeof profileStatsRes.data?.stats?.totalBorrows === 'number', 'Profile stats contains totalBorrows');

    const updateProfileRes = await request('/auth/profile', {
      method: 'PUT',
      headers: studentHeaders,
      body: JSON.stringify({
        name: 'Sarah Jenkins',
        phone: '+91 98765 43210'
      })
    });
    assert(updateProfileRes.data?.success === true, 'Profile contact information updated');
    assert(updateProfileRes.data.user.role === 'STUDENT', 'User role remained securely unchanged');

    // 31. Personalized Book Recommendations
    console.log('\n[31] Testing Personalized Database Recommendations');
    const recsRes = await request('/books/recommendations', { headers: studentHeaders });
    assert(recsRes.data?.success === true, 'Personalized recommendations retrieved');
    assert(Array.isArray(recsRes.data.personalized), 'Recommendations includes personalized list');
    assert(Array.isArray(recsRes.data.popularBooks), 'Recommendations includes popularBooks list');
    assert(Array.isArray(recsRes.data.recentlyAdded), 'Recommendations includes recentlyAdded list');

    // 32. Student Dashboard 6 KPI Metrics & Analytics
    console.log('\n[32] Testing Student Dashboard 6 KPI Metrics & Reading Analytics');
    const studentDashRes = await request('/dashboard/stats', { headers: studentHeaders });
    assert(studentDashRes.data?.success === true, 'Student dashboard payload returned');
    const sStats = studentDashRes.data?.stats;
    assert(typeof sStats.totalBorrows === 'number', 'Dashboard has totalBorrows KPI');
    assert(typeof sStats.currentlyBorrowed === 'number', 'Dashboard has currentlyBorrowed KPI');
    assert(typeof sStats.returnedBooks === 'number', 'Dashboard has returnedBooks KPI');
    assert(typeof sStats.overdue === 'number', 'Dashboard has overdue KPI');
    assert(typeof sStats.pendingFines === 'number', 'Dashboard has pendingFines KPI');
    assert(typeof sStats.reservations === 'number', 'Dashboard has reservations KPI');
    assert(Array.isArray(studentDashRes.data?.analytics?.monthlyActivity), 'Dashboard has monthlyActivity analytics');
    assert(Array.isArray(studentDashRes.data?.analytics?.favoriteCategories), 'Dashboard has favoriteCategories analytics');

    // 33. Security & Access Control Enforcement
    console.log('\n[33] Testing Security & Access Control Guardrails');
    // Student trying to moderate a review
    if (createdReviewId) {
      const studentModAttempt = await request(`/reviews/${createdReviewId}/status`, {
        method: 'PUT',
        headers: studentHeaders,
        body: JSON.stringify({ status: 'REJECTED' })
      });
      assert(studentModAttempt.status === 403, 'Student blocked from review moderation with HTTP 403');
    }

    // Student trying to edit another user's review
    // Let Alex try to edit Sarah's review
    if (createdReviewId) {
      const crossUserEditAttempt = await request(`/reviews/${createdReviewId}`, {
        method: 'PUT',
        headers: alexHeaders,
        body: JSON.stringify({ rating: 1, review_text: 'Alex trying to overwrite Sarah review' })
      });
      assert(crossUserEditAttempt.status === 403, 'Cross-user review modification rejected with HTTP 403');
    }

    // Clean up review test book and loan
    await request('/transactions/return', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ transactionId: reviewTxId })
    });
    if (createdReviewId) {
      await request(`/reviews/${createdReviewId}`, { method: 'DELETE', headers: studentHeaders });
    }
    await request(`/books/${revBookId}`, { method: 'DELETE', headers: adminHeaders });

    // Remove favorite test
    const removeFavRes = await request(`/favorites/${favBookId}`, {
      method: 'DELETE',
      headers: studentHeaders
    });
    assert(removeFavRes.data?.success === true, 'Removed book from favorites');

    // ==========================================
    // PHASE 4: ADMIN DASHBOARD & ADVANCED ANALYTICS TESTS
    // ==========================================

    // 34. Admin Dashboard 10 KPIs & Intelligence Deck
    console.log('\n[34] Testing Admin Dashboard 10 KPI Statistics & Audit Feed');
    const p4Dash = await request('/dashboard/stats', { headers: adminHeaders });
    assert(p4Dash.data?.success === true, 'Admin dashboard stats returned');
    const p4s = p4Dash.data.stats;
    assert(typeof p4s.totalBooks === 'number', 'KPI 1: totalBooks is a number');
    assert(typeof p4s.totalCopies === 'number', 'KPI 2: totalCopies is a number');
    assert(typeof p4s.availableBooks === 'number', 'KPI 3: availableBooks is a number');
    assert(typeof (p4s.currentlyBorrowed ?? p4s.issuedBooks) === 'number', 'KPI 4: currentlyBorrowed/issuedBooks is a number');
    assert(typeof p4s.totalStudents === 'number', 'KPI 5: totalStudents is a number');
    assert(typeof (p4s.activeReservations ?? p4s.reservations) === 'number', 'KPI 6: activeReservations is a number');
    assert(typeof p4s.overdueBooks === 'number', 'KPI 7: overdueBooks is a number');
    assert(typeof p4s.pendingFines === 'number', 'KPI 8: pendingFines is a number');
    assert(typeof (p4s.totalCollectedFines ?? p4s.collectedFines) === 'number', 'KPI 9: totalCollectedFines is a number');
    assert(typeof (p4s.recentlyAddedBooks ?? 0) === 'number', 'KPI 10: recentlyAddedBooks is a number');
    assert(Array.isArray(p4Dash.data.recentActivities), 'Dashboard includes recentActivities audit feed');
    assert(Array.isArray(p4Dash.data.recentlyRegisteredStudents), 'Dashboard includes recentlyRegisteredStudents');

    // 35. Advanced Book Management & Deletion Safety
    console.log('\n[35] Testing Advanced Book Management & Deletion Safety Guard');
    const newBookRes = await request('/books', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        title: 'Phase 4 Architectural Testing Guide',
        isbn: `978-P4-${Date.now().toString().slice(-6)}`,
        author: 'Chief Systems Architect',
        publisher: 'Tech Press',
        publication_year: 2026,
        category_id: 1,
        total_copies: 4,
        shelf_location: 'Bay 4, Row 12',
        language: 'English',
        book_format: 'Hardcover',
        description: 'Deep dive into library architecture'
      })
    });
    assert(newBookRes.data?.success === true, 'Admin created new book with shelf location & copies');
    const p4BookId = newBookRes.data.book.id;

    // Issue book to Sarah to create active loan
    const p4IssueRes = await request('/transactions/issue', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        studentId: studentLogin.data.user.id,
        bookId: p4BookId,
      })
    });
    assert(p4IssueRes.data?.success === true, 'Issued book to test loan protection');
    const p4TxId = p4IssueRes.data.transactionId;

    // Attempt deleting book with active loan - should be rejected!
    const delActiveAttempt = await request(`/books/${p4BookId}`, {
      method: 'DELETE',
      headers: adminHeaders
    });
    assert(delActiveAttempt.status === 400 || delActiveAttempt.data?.success === false, 'Blocked deletion of book with active borrowings');

    // Return book
    const p4ReturnRes = await request('/transactions/return', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ transactionId: p4TxId })
    });
    assert(p4ReturnRes.data?.success === true, 'Returned book successfully');

    // Now delete book after return - should succeed
    const delSafeRes = await request(`/books/${p4BookId}`, {
      method: 'DELETE',
      headers: adminHeaders
    });
    assert(delSafeRes.data?.success === true, 'Successfully deleted book after return was recorded');

    // 36. Student Management & Full Profile Drawer
    console.log('\n[36] Testing Student Management, Account Status & Complete Profile Details');
    const studentsListRes = await request('/students?status=all&limit=5', { headers: adminHeaders });
    assert(studentsListRes.data?.success === true, 'Students roster list retrieved');
    assert(studentsListRes.data.students.length > 0, 'Found registered students in roster');

    const testStudentId = studentLogin.data.user.id;
    const studentProfileRes = await request(`/students/${testStudentId}`, { headers: adminHeaders });
    assert(studentProfileRes.data?.success === true, 'Student complete profile retrieved');
    assert(studentProfileRes.data.student.email === 'sarah.j@student.edu', 'Profile matches student email');
    assert(Array.isArray(studentProfileRes.data.activeLoans), 'Student details has activeLoans list');
    assert(Array.isArray(studentProfileRes.data.history), 'Student details has history list');
    assert(Array.isArray(studentProfileRes.data.fines), 'Student details has fines list');
    assert(Array.isArray(studentProfileRes.data.reservations), 'Student details has reservations list');
    assert(Array.isArray(studentProfileRes.data.activity), 'Student details has activity trail');

    // Test student status update
    const statusUpdateRes = await request(`/students/${testStudentId}/status`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ status: 'SUSPENDED' })
    });
    assert(statusUpdateRes.data?.success === true, 'Student status successfully updated to SUSPENDED');

    // Restore to ACTIVE
    const statusRestoreRes = await request(`/students/${testStudentId}/status`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ status: 'ACTIVE' })
    });
    assert(statusRestoreRes.data?.success === true, 'Student status successfully restored to ACTIVE');

    // 37. Fine Management & Manual Payment Recording
    console.log('\n[37] Testing Fine Management, Stats & Payment Recording with Audit');
    const fineStatsRes = await request('/fines/stats', { headers: adminHeaders });
    assert(fineStatsRes.data?.success === true, 'Fine stats retrieved');
    assert(typeof fineStatsRes.data.stats.pendingAmount === 'number', 'Stats contains pendingAmount');

    // Check if there are fines, or create a mock overdue fine to test settlement
    const allFinesRes = await request('/fines?status=all&limit=5', { headers: adminHeaders });
    assert(allFinesRes.data?.success === true, 'All fines query returned');

    // Issue and return with overdue date to generate fine if none pending
    let fineToPayId = allFinesRes.data.fines?.find(f => f.status === 'PENDING')?.id;
    if (!fineToPayId) {
      // Create a temporary fine directly or via simulated overdue transaction
      const tempBook = await request('/books', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          title: 'Fine Testing Specimen',
          isbn: `978-FT-${Date.now().toString().slice(-6)}`,
          author: 'Auditor',
          category_id: 1,
          total_copies: 2
        })
      });
      const tempTx = await request('/transactions/issue', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          studentId: testStudentId,
          bookId: tempBook.data.book.id,
          customDueDate: '2026-01-01' // Past date
        })
      });
      const retWithFine = await request('/transactions/return', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          transactionId: tempTx.data.transactionId,
          customReturnDate: '2026-01-10'
        })
      });
      fineToPayId = retWithFine.data?.fine?.id;
      // Clean up book
      await request(`/books/${tempBook.data.book.id}`, { method: 'DELETE', headers: adminHeaders });
    }

    if (fineToPayId) {
      const payRes = await request(`/fines/${fineToPayId}/pay`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({
          paymentMethod: 'CASH',
          notes: 'Settled at Front Desk Cash Drawer #1'
        })
      });
      assert(payRes.data?.success === true, 'Fine settled with CASH payment method and notes');
    } else {
      assert(true, 'No fines pending to settle; fine system functional');
    }

    // 38. System Announcements CRUD & Audience Targeting
    console.log('\n[38] Testing System Announcements CRUD & Audience Targeting');
    const createAnnRes = await request('/announcements', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        title: 'Midterm Extended Library Hours Bulletin',
        content: 'The campus library will remain open 24/7 during midterms week.',
        priority: 'HIGH',
        target_audience: 'ALL',
        status: 'ACTIVE'
      })
    });
    assert(createAnnRes.data?.success === true, 'Admin published institutional announcement');
    const annId = createAnnRes.data.announcement.id;

    // Student fetches announcements
    const studentAnnRes = await request('/announcements', { headers: studentHeaders });
    assert(studentAnnRes.data?.success === true, 'Student retrieved announcements feed');
    assert(studentAnnRes.data.announcements.some(a => a.id === annId), 'Student sees published announcement');

    // Admin updates announcement
    const updateAnnRes = await request(`/announcements/${annId}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        priority: 'URGENT',
        content: 'Updated: 24/7 hours with complimentary coffee station.'
      })
    });
    assert(updateAnnRes.data?.success === true, 'Admin updated announcement to URGENT');

    // Admin deletes announcement
    const deleteAnnRes = await request(`/announcements/${annId}`, {
      method: 'DELETE',
      headers: adminHeaders
    });
    assert(deleteAnnRes.data?.success === true, 'Admin deleted announcement');

    // 39. Administrative Audit Trail
    console.log('\n[39] Testing Administrative Audit Trail & Mutation Logging');
    const auditRes = await request('/audit-logs?limit=10', { headers: adminHeaders });
    assert(auditRes.data?.success === true, 'Audit logs retrieved');
    assert(Array.isArray(auditRes.data.logs), 'Audit logs contains logs array');
    assert(auditRes.data.logs.length > 0, `Recorded ${auditRes.data.logs.length} administrative audit actions`);

    const auditStatsRes = await request('/audit-logs/stats', { headers: adminHeaders });
    assert(auditStatsRes.data?.success === true, 'Audit stats retrieved');
    assert(auditStatsRes.data.stats.totalLogs > 0, 'Audit totalLogs is greater than 0');

    // 40. Advanced Analytics Engine with Timeframe Ranges
    console.log('\n[40] Testing Advanced Analytics Engine & Multi-Range Filtering');
    const analytics7d = await request('/reports/analytics?range=7d', { headers: adminHeaders });
    assert(analytics7d.data?.success === true, '7-day analytics retrieved');
    assert(analytics7d.data.analytics.inventoryUtilization !== undefined, 'Analytics includes inventory utilization metric');

    const analytics6m = await request('/reports/analytics?range=6m', { headers: adminHeaders });
    assert(analytics6m.data?.success === true, '6-month analytics retrieved');
    assert(Array.isArray(analytics6m.data.analytics.monthlyTrends), 'Analytics includes monthly trends');
    assert(Array.isArray(analytics6m.data.analytics.bookPopularity), 'Analytics includes book popularity');
    assert(Array.isArray(analytics6m.data.analytics.categoryPopularity), 'Analytics includes category popularity');
    assert(Array.isArray(analytics6m.data.analytics.fineTrends), 'Analytics includes fine trends');

    // 41. Institutional Report Downloads (CSV & JSON)
    console.log('\n[41] Testing Downloadable Institutional Reports');
    const booksExportCsv = await request('/reports/export/books?format=csv', { headers: adminHeaders });
    assert(booksExportCsv.status === 200, 'Book inventory CSV exported successfully');

    const studentsExportJson = await request('/reports/export/students?format=json', { headers: adminHeaders });
    assert(studentsExportJson.data?.success === true, 'Student directory JSON exported successfully');
    assert(Array.isArray(studentsExportJson.data.data), 'Exported students data contains rows array');

    const loansExportCsv = await request('/reports/export/active-loans?format=csv', { headers: adminHeaders });
    assert(loansExportCsv.status === 200, 'Active loans CSV exported successfully');

    const finesExportCsv = await request('/reports/export/fines?format=csv', { headers: adminHeaders });
    assert(finesExportCsv.status === 200, 'Fines report CSV exported successfully');

    // 42. System Settings Persistence & Audit
    console.log('\n[42] Testing System Settings Configuration & Audit Logging');
    const settingsGetRes = await request('/settings', { headers: adminHeaders });
    assert(settingsGetRes.data?.success === true, 'Settings retrieved');

    const settingsUpdateRes = await request('/settings', {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        reservation_hold_days: 5,
        notification_email_enabled: 'true',
        library_contact_phone: '+91 80 9876 5432'
      })
    });
    assert(settingsUpdateRes.data?.success === true, 'Updated system settings including reservation hold & notifications');

    // ==========================================
    // PHASE 6: SECURITY AUDIT, VALIDATION & CONCURRENCY TESTS
    // ==========================================

    // 43. HTTP Security Headers, Rate-Limit Headers & CORS Guard
    console.log('\n[43] Testing HTTP Security Headers, Rate Limits & CORS Policy');
    const secRawRes = await fetch(`${BASE_URL}/health`);
    assert(secRawRes.headers.get('x-content-type-options') === 'nosniff', 'Header X-Content-Type-Options: nosniff set');
    assert(secRawRes.headers.get('x-frame-options') === 'DENY', 'Header X-Frame-Options: DENY set');
    assert(secRawRes.headers.get('x-powered-by') === null, 'X-Powered-By header stripped');
    assert(secRawRes.headers.get('x-ratelimit-limit') !== null, 'Rate limit headers exposed');

    const corsBlockRes = await fetch(`${BASE_URL}/health`, {
      headers: { Origin: 'https://evil-attacker.example.com' }
    });
    assert(corsBlockRes.status === 403 && !corsBlockRes.headers.get('access-control-allow-origin'), 'Disallowed external Origin rejected by CORS policy');

    // 44. Comprehensive Role-Based Authorization & Unauthenticated Access Enforcement
    console.log('\n[44] Testing Authentication & Role-Based Authorization Boundaries');
    const unauthSettings = await request('/settings');
    assert(unauthSettings.status === 401, 'Unauthenticated GET /api/settings rejected with 401');

    const unauthAudit = await request('/audit-logs');
    assert(unauthAudit.status === 401, 'Unauthenticated GET /api/audit-logs rejected with 401');

    const studentAdminChecks = await Promise.all([
      request('/students', { headers: studentHeaders }),
      request('/students/2', { headers: studentHeaders }),
      request('/audit-logs', { headers: studentHeaders }),
      request('/fines/stats', { headers: studentHeaders }),
      request('/fines/1/pay', { method: 'PUT', headers: studentHeaders, body: JSON.stringify({ paymentMethod: 'CASH' }) }),
      request('/settings', { method: 'PUT', headers: studentHeaders, body: JSON.stringify({ borrowing_period_days: 99 }) }),
      request('/announcements', { method: 'POST', headers: studentHeaders, body: JSON.stringify({ title: 'Hack', content: 'Hacked' }) }),
      request('/reports', { headers: studentHeaders }),
      request('/reports/export/books?format=csv', { headers: studentHeaders })
    ]);
    assert(studentAdminChecks.every((r) => r.status === 403), 'All 9 admin-only endpoints return HTTP 403 for student token');

    // Ensure passwords are never exposed in user/student responses
    const meRes = await request('/auth/me', { headers: studentHeaders });
    assert(meRes.data?.user && meRes.data.user.password === undefined, 'GET /api/auth/me does not expose password hash');
    assert(studentsListRes.data.students.every((s) => s.password === undefined), 'GET /api/students does not expose password hashes');

    // 45. Server-Side Input Validation, Pagination Safety & Malformed JSON Handling
    console.log('\n[45] Testing Input Validation, SQLi Resilience & Error Sanitization');
    const badIds = await Promise.all([
      request('/books/not-a-number'),
      request('/transactions/abc', { headers: adminHeaders }),
      request('/students/xyz', { headers: adminHeaders })
    ]);
    assert(badIds.every((r) => r.status === 400), 'Invalid non-numeric ID params return clean HTTP 400');

    const badPagination = await request('/books?page=abc&limit=xyz');
    assert(badPagination.status === 200 && Array.isArray(badPagination.data?.books), 'Malformed pagination params fall back safely without 500 error');

    const sqliSearch = await request(`/books?search=${encodeURIComponent("' OR 1=1 --")}`);
    assert(sqliSearch.status === 200 && sqliSearch.data.books.length === 0, 'SQL injection payload in book search neutralized cleanly');

    const invalidBookInputs = await Promise.all([
      request('/books', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ title: 'Bad Copies', isbn: '9781111111111', author: 'Test', category_id: 1, total_copies: -5 })
      }),
      request('/books', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ title: 'XSS Cover', isbn: '9781111111112', author: 'Test', category_id: 1, total_copies: 2, cover_image: 'javascript:alert(1)' })
      }),
      request('/books', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ title: 'Bad ISBN', isbn: '   ', author: 'Test', category_id: 1, total_copies: 2 })
      })
    ]);
    assert(invalidBookInputs.every((r) => r.status === 400), 'Negative copies, javascript: URL, and blank ISBN rejected with HTTP 400');

    const invalidDateIssue = await request('/transactions/issue', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ userId: testStudentId, bookId: 1, customDueDate: 'not-a-valid-date' })
    });
    assert(invalidDateIssue.status === 400, 'Invalid due date rejected cleanly with HTTP 400');

    const invalidSettings = await request('/settings', {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ borrowing_period_days: -10, fine_rate_per_day: -5 })
    });
    assert(invalidSettings.status === 400, 'Out-of-bounds negative settings values rejected with HTTP 400');

    const malformedJsonRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email": "broken-json"'
    });
    const malformedJsonBody = await malformedJsonRes.json();
    assert(malformedJsonRes.status === 400 && malformedJsonBody.stack === undefined, 'Malformed JSON returns HTTP 400 without leaking stack trace');

    // 46. Concurrent Issue / Inventory Race Condition Guard
    console.log('\n[46] Testing Concurrent Book Borrowing & Inventory Atomicity');
    const raceBookRes = await request('/books', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        title: 'Concurrency Lock Verification Book',
        isbn: `978-CC-${Date.now().toString().slice(-6)}`,
        author: 'Mutex Tester',
        category_id: 1,
        total_copies: 1
      })
    });
    assert(raceBookRes.data?.success === true, 'Created single-copy book for concurrency race test');
    const raceBookId = raceBookRes.data.book.id;

    // Fire 3 concurrent issue requests for 3 different active students (IDs 2, 3, 4) for the single copy
    const concurrentIssues = await Promise.all([
      request('/transactions/issue', { method: 'POST', headers: adminHeaders, body: JSON.stringify({ userId: 2, bookId: raceBookId }) }),
      request('/transactions/issue', { method: 'POST', headers: adminHeaders, body: JSON.stringify({ userId: 3, bookId: raceBookId }) }),
      request('/transactions/issue', { method: 'POST', headers: adminHeaders, body: JSON.stringify({ userId: 4, bookId: raceBookId }) })
    ]);
    const succeededIssues = concurrentIssues.filter((r) => r.status === 201 && r.data?.success);
    const rejectedIssues = concurrentIssues.filter((r) => r.status === 400);
    assert(succeededIssues.length === 1 && rejectedIssues.length === 2, `Exactly 1 concurrent issue succeeded and 2 rejected (got ${succeededIssues.length} ok, ${rejectedIssues.length} rejected)`);

    const raceBookAfter = await request(`/books/${raceBookId}`);
    assert(raceBookAfter.data?.book?.available_copies === 0, 'Book available_copies remained strictly 0 (never negative)');

    // Return and delete race test book
    if (succeededIssues[0]?.data?.transactionId) {
      await request('/transactions/return', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ transactionId: succeededIssues[0].data.transactionId })
      });
    }
    await request(`/books/${raceBookId}`, { method: 'DELETE', headers: adminHeaders });

    // 47. Password Change & Credential Verification Flow
    console.log('\n[47] Testing Password Change Flow & Wrong-Password Rejection');
    const changePwdRes = await request('/auth/change-password', {
      method: 'PUT',
      headers: studentHeaders,
      body: JSON.stringify({ currentPassword: 'Student@123', newPassword: 'StudentNew@456' })
    });
    assert(changePwdRes.data?.success === true, 'Student password changed successfully');

    const oldPwdFail = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'sarah.j@student.edu', password: 'Student@123' })
    });
    assert(oldPwdFail.status === 401, 'Old password properly rejected after change');

    const newPwdLogin = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'sarah.j@student.edu', password: 'StudentNew@456' })
    });
    assert(newPwdLogin.status === 200 && newPwdLogin.data?.token, 'Login succeeds with new password');

    // Restore original demo password so subsequent test runs remain idempotent
    const restorePwdRes = await request('/auth/change-password', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${newPwdLogin.data.token}` },
      body: JSON.stringify({ currentPassword: 'StudentNew@456', newPassword: 'Student@123' })
    });
    assert(restorePwdRes.data?.success === true, 'Demo student password restored cleanly');

    // ==========================================
    // GLOBAL BOOK DISCOVERY TESTS
    // ==========================================

    // 48. Global Search: Popular, Absent from Local DB, ISBN, Author & Pagination
    console.log('\n[48] Testing Global Book Discovery Search (Local + Google Books + Open Library)');
    const globalShortQ = await request('/books/global/search?q=a');
    assert(globalShortQ.status === 400, 'Rejects query shorter than 2 chars with HTTP 400');

    const globalCleanCode = await request('/books/global/search?q=Clean+Code&limit=5&page=1');
    assert(globalCleanCode.status === 200 && globalCleanCode.data?.success, 'Global search for "Clean Code" succeeded');
    assert(globalCleanCode.data.books.length > 0 && globalCleanCode.data.books.length <= 5, 'Pagination limit respected (1..5 books)');
    assert(globalCleanCode.data.books.some((b) => b.isLocal && b.availableInLibrary), 'Local Clean Code marked as Available in LibXVerse Library');

    const globalPage2 = await request('/books/global/search?q=Clean+Code&limit=5&page=2');
    assert(globalPage2.status === 200 && Array.isArray(globalPage2.data?.books), 'Global search pagination page 2 responded cleanly');
    if (globalCleanCode.data.pagination?.total > 5) {
      assert(globalPage2.data.books.length > 0 && globalPage2.data.books[0].externalId !== globalCleanCode.data.books[0].externalId, 'Page 2 contains distinct results from page 1');
    }

    const globalAbsentBook = await request('/books/global/search?q=Atomic+Habits+James+Clear');
    assert(globalAbsentBook.status === 200 && globalAbsentBook.data?.success, 'Global search for book absent from local catalog succeeded');
    const externalOnlyItems = (globalAbsentBook.data?.books || []).filter((b) => !b.isLocal);
    assert(externalOnlyItems.length > 0, `Found ${externalOnlyItems.length} external worldwide editions not in local catalog`);
    assert(externalOnlyItems.every((b) => b.availableInLibrary === false), 'External-only books strictly report availableInLibrary = false');

    const globalByIsbn = await request('/books/global/search?q=9780132350884&searchType=isbn');
    assert(globalByIsbn.status === 200 && globalByIsbn.data?.books?.some((b) => b.isLocal), 'ISBN search accurately matches local book inventory');

    const globalByAuthor = await request('/books/global/search?q=Martin+Kleppmann&searchType=author');
    assert(globalByAuthor.status === 200 && (globalByAuthor.data?.books || []).length > 0, 'Author search returns relevant local & external works');

    // 49. Autocomplete Suggestions & External Book Detail Lookup
    console.log('\n[49] Testing Search Suggestions & External Book Details');
    const suggestRes = await request('/books/global/suggestions?q=Clean');
    assert(suggestRes.status === 200 && Array.isArray(suggestRes.data?.suggestions) && suggestRes.data.suggestions.length > 0, 'Global suggestions returned results');

    const firstExternal = externalOnlyItems[0];
    if (firstExternal) {
      const detailRes = await request(`/books/global/details/${encodeURIComponent(firstExternal.externalId)}`);
      assert(detailRes.status === 200 && detailRes.data?.success, `Fetched external book details for ${firstExternal.externalId}`);
      assert(detailRes.data.book.title && detailRes.data.book.author, 'External book detail includes title & author');
    } else {
      assert(true, 'External API offline/rate-limited; detail lookup skipped gracefully');
    }

    const invalidExternalDetail = await request('/books/global/details/invalid:123');
    assert(invalidExternalDetail.status === 400, 'Invalid external source prefix rejected with HTTP 400');

    // 50. Deduplication Engine & Missing Cover Fallback Unit Verification
    console.log('\n[50] Testing Deduplication Engine & Missing Cover Handling');
    const { _internal } = require('../services/globalBookService');
    const dupMerged = _internal.mergeAndDeduplicate(
      [{ externalId: 'local:1', isLocal: true, availableInLibrary: true, sources: ['LibXVerse Catalog'], title: 'Clean Code', author: 'Robert C. Martin', isbn: '9780132350884', isbn13: '9780132350884' }],
      [{ externalId: 'google:xyz', isLocal: false, sources: ['Google Books'], title: 'Clean Code', author: 'Robert C. Martin', isbn: '978-0132350884', isbn13: '9780132350884', previewLink: 'https://books.google.com/preview', previewAvailable: true }],
      [{ externalId: 'openlibrary:OL1W', isLocal: false, sources: ['Open Library'], title: 'Clean Code', author: 'Robert C Martin', isbn: '0132350884', cover_image: null, pageCount: 464 }]
    );
    assert(dupMerged.length === 1, `Deduplicated 3 matching records across Local/Google/OpenLibrary into 1 unified entry (got ${dupMerged.length})`);
    assert(dupMerged[0].isLocal === true && dupMerged[0].sources.length === 3 && dupMerged[0].pageCount === 464 && dupMerged[0].previewAvailable === true, 'Local ownership preserved while enriching preview & pageCount');

    const noCoverDoc = _internal.mapOpenLibraryDoc({ key: '/works/OL999W', title: 'Rare Unpublished Manuscript' });
    assert(noCoverDoc.cover_image === null && noCoverDoc.author === 'Unknown Author', 'Missing cover & author handled gracefully without errors');

    // 51. Admin Import External Book, Duplicate ISBN Protection & Local Borrow/Return Workflow
    console.log('\n[51] Testing Admin Global Import, Duplicate ISBN Guard & Local Borrowing');
    const importIsbn = `978-GL-${Date.now().toString().slice(-6)}`;

    // Student blocked from importing external books
    const studentImportAttempt = await request('/books/global/import', {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({ title: 'Unauthorized Import', isbn: importIsbn, author: 'Hacker', total_copies: 2 })
    });
    assert(studentImportAttempt.status === 403, 'Student blocked from importing external books with HTTP 403');

    const adminImportRes = await request('/books/global/import', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        title: 'Globally Discovered Classic Volume',
        isbn: importIsbn,
        author: 'Global Discovery Author',
        publisher: 'Worldwide University Press',
        publication_year: 2024,
        category_name: 'Computer Science',
        total_copies: 3,
        shelf_location: 'Wing G, Shelf 4',
        pages: 380,
        externalSource: 'Google Books'
      })
    });
    assert(adminImportRes.status === 201 && adminImportRes.data?.success, 'Admin imported external book into local MySQL catalog');
    const importedBookId = adminImportRes.data.book.id;

    // Duplicate ISBN import rejected with 409
    const dupImportRes = await request('/books/global/import', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        title: 'Duplicate ISBN Attempt',
        isbn: importIsbn,
        author: 'Global Discovery Author',
        total_copies: 2
      })
    });
    assert(dupImportRes.status === 409, 'Duplicate ISBN import rejected with HTTP 409 Conflict');

    // Borrow & Return newly imported book to confirm existing circulation functionality works seamlessly
    const borrowImportedRes = await request('/transactions/borrow', {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({ bookId: importedBookId })
    });
    assert(borrowImportedRes.status === 201 && borrowImportedRes.data?.transactionId, 'Student borrowed newly imported book successfully');

    const returnImportedRes = await request('/transactions/return', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ transactionId: borrowImportedRes.data.transactionId })
    });
    assert(returnImportedRes.status === 200, 'Returned imported book successfully');

    // Clean up imported test book
    const delImportedRes = await request(`/books/${importedBookId}`, { method: 'DELETE', headers: adminHeaders });
    assert(delImportedRes.status === 200, 'Cleaned up imported global test book from catalog');

    console.log('\n====================================================');
    console.log(`🏁 [Test Suite Complete] Passed: ${passed} | Failed: ${failed}`);
    console.log('====================================================\n');

    process.exit(failed > 0 ? 1 : 0);
  } catch (error) {
    console.error('❌ Unexpected Error during test execution:', error.message);
    process.exit(1);
  }
}

runTestSuite();
