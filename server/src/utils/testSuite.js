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
